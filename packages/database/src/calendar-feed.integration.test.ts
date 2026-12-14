import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { defaultFormationId } from "@evolyfoot/domain";
import { CalendarFeedNotFoundError, CalendarFeedService } from "./calendar-feed-service";
import { createDatabaseClient } from "./client";
import { ValidationError } from "./errors";
import { MatchService } from "./match-service";
import { PrismaEducatorRepository, PrismaMatchRepository, PrismaTeamRepository } from "./prisma-repositories";

const testRun = `calendar-feed-integration-${crypto.randomUUID()}`;
const databaseUrl = process.env.DATABASE_URL;

if (!databaseUrl) {
  throw new Error("DATABASE_URL est obligatoire pour les tests d’intégration.");
}

const database = createDatabaseClient(databaseUrl);
const educatorRepository = new PrismaEducatorRepository(database.prisma);
const teamRepository = new PrismaTeamRepository(database.prisma);
const matches = new MatchService(educatorRepository, new PrismaMatchRepository(database.prisma));
const feeds = new CalendarFeedService(database.prisma);
const now = new Date("2026-12-14T12:00:00.000Z");

async function createCoachWithTeam(suffix: string) {
  const educator = await educatorRepository.create({
    email: `${testRun}-${suffix}@example.test`,
    displayName: `${testRun}-${suffix}`,
    passwordHash: "test-hash",
  });
  await teamRepository.upsertForEducator(educator.id, {
    name: "FC Horizon",
    ageGroup: "U11",
    gameFormat: 8,
    playerCount: 12,
    sessionsPerWeek: 1,
    trainingDays: ["Mercredi"],
  });
  return educator;
}

function event(uid: string, date: string) {
  return { title: "FC Horizon - US Vallée", date: new Date(date), endDate: null, location: null, uid };
}

async function removeTestEducators(): Promise<void> {
  await database.prisma.educator.deleteMany({ where: { displayName: { startsWith: testRun } } });
}

describe("PostgreSQL calendriers abonnés", () => {
  beforeAll(removeTestEducators);
  afterEach(removeTestEducators);
  afterAll(() => database.disconnect());

  it("ajoute plusieurs calendriers (webcal accepté), refuse un doublon et expose le premier comme flux historique", async () => {
    const educator = await createCoachWithTeam("add");

    await feeds.add(educator.id, "webcal://media.fff.fr/calendars/2026/eq/1625_FA_6.ics", "U11 Championnat");
    await feeds.add(educator.id, "https://ligue.example/coupe.ics", null);

    const list = await feeds.list(educator.id, now);
    expect(list.map(({ url, name }) => ({ url, name }))).toEqual([
      { url: "http://media.fff.fr/calendars/2026/eq/1625_FA_6.ics", name: "U11 Championnat" },
      { url: "https://ligue.example/coupe.ics", name: "ligue.example" },
    ]);
    await expect(feeds.add(educator.id, "https://ligue.example/coupe.ics", null)).rejects.toBeInstanceOf(ValidationError);
    await expect(feeds.add(educator.id, "ftp://ligue.example/coupe.ics", null)).rejects.toBeInstanceOf(ValidationError);
    expect((await teamRepository.findForEducator(educator.id))?.profile.calendarFeedUrl).toBe("http://media.fff.fr/calendars/2026/eq/1625_FA_6.ics");
  });

  it("supprime un calendrier et ses matchs à venir, garde ses matchs joués et ceux des autres calendriers", async () => {
    const educator = await createCoachWithTeam("remove");
    const championnat = await feeds.add(educator.id, "https://ligue.example/championnat.ics", "Championnat");
    const coupe = await feeds.add(educator.id, "https://ligue.example/coupe.ics", "Coupe");
    await matches.syncFeed(educator.id, championnat.id, "FC Horizon", 8, defaultFormationId(8), [
      event("passe", "2026-11-28T14:00:00.000Z"),
      event("a-venir-1", "2026-12-19T14:00:00.000Z"),
      event("a-venir-2", "2027-01-09T14:00:00.000Z"),
    ]);
    await matches.syncFeed(educator.id, coupe.id, "FC Horizon", 8, defaultFormationId(8), [event("coupe", "2027-01-16T14:00:00.000Z")]);
    const played = (await matches.list(educator.id)).find((match) => match.feedUid === "passe")!;
    await database.prisma.matchRecord.update({ where: { id: played.id }, data: { status: "played", goalsFor: 3, goalsAgainst: 1 } });

    expect((await feeds.list(educator.id, now)).map((feed) => feed.upcomingMatchCount)).toEqual([2, 1]);
    await expect(feeds.remove(educator.id, championnat.id, now)).resolves.toBe(2);

    const left = await matches.list(educator.id);
    expect(left.map((match) => match.feedUid).sort()).toEqual(["coupe", "passe"]);
    expect(left.find((match) => match.feedUid === "passe")).toMatchObject({ fromFeed: false, feedId: null });
    expect(await feeds.list(educator.id, now)).toHaveLength(1);
  });

  it("ne supprime pas le calendrier d'un autre éducateur", async () => {
    const owner = await createCoachWithTeam("owner");
    const stranger = await createCoachWithTeam("stranger");
    const feed = await feeds.add(owner.id, "https://ligue.example/championnat.ics", null);

    await expect(feeds.remove(stranger.id, feed.id, now)).rejects.toBeInstanceOf(CalendarFeedNotFoundError);
    expect(await feeds.list(owner.id, now)).toHaveLength(1);
  });

  it("ancienne API à flux unique : une URL ajoute le calendrier, null les retire tous en gardant les matchs", async () => {
    const educator = await createCoachWithTeam("legacy");
    await teamRepository.updateCalendarFeedUrl(educator.id, "https://ligue.example/championnat.ics");
    const [feed] = await feeds.list(educator.id, now);
    await matches.syncFeed(educator.id, feed!.id, "FC Horizon", 8, defaultFormationId(8), [event("a-venir", "2026-12-19T14:00:00.000Z")]);

    const profile = await teamRepository.updateCalendarFeedUrl(educator.id, null);

    expect(profile.profile.calendarFeedUrl).toBeNull();
    expect(await feeds.list(educator.id, now)).toHaveLength(0);
    expect(await matches.list(educator.id)).toEqual([expect.objectContaining({ feedUid: "a-venir", fromFeed: false, feedId: null })]);
  });
});
