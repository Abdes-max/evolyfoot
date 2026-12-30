import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { AuthService } from "./auth-service";
import { createDatabaseClient } from "./client";
import { EducatorNotFoundError, ValidationError } from "./errors";
import type { ConvocationReplyNotice } from "./notification-service";
import { PlayerInviteService } from "./player-invite-service";
import { TutorService } from "./tutor-service";
import { PlayerRsvpService } from "./player-rsvp-service";
import {
  PrismaEducatorRepository,
  PrismaMatchRepository,
  PrismaPlayerInviteRepository,
  PrismaPlayerRepository,
  PrismaSessionRepository,
  PrismaTeamRepository,
  PrismaTrainingSessionRepository,
} from "./prisma-repositories";

const testRun = `player-rsvp-${crypto.randomUUID()}`;
const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) {
  throw new Error("DATABASE_URL est obligatoire pour les tests d’intégration.");
}

const database = createDatabaseClient(databaseUrl);
const educatorRepository = new PrismaEducatorRepository(database.prisma);
const sessionRepository = new PrismaSessionRepository(database.prisma);
const playerRepository = new PrismaPlayerRepository(database.prisma);
const playerInviteRepository = new PrismaPlayerInviteRepository(database.prisma);
const teamRepository = new PrismaTeamRepository(database.prisma);
const matchRepository = new PrismaMatchRepository(database.prisma);
const trainingSessionRepository = new PrismaTrainingSessionRepository(database.prisma);

const authService = new AuthService(educatorRepository, sessionRepository);
const inviteService = new PlayerInviteService(educatorRepository, playerRepository, playerInviteRepository, teamRepository, authService, educatorRepository);
const tutorService = new TutorService(educatorRepository, playerRepository, educatorRepository);

// L'éducateur accepte les demandes de suivi faites par le lien d'invitation.
async function acceptRequests(coachId: string, playerId: string): Promise<void> {
  for (const request of (await tutorService.list(coachId, playerId)).requests) {
    await tutorService.answer(coachId, playerId, request.id, true);
  }
}
const rsvpService = new PlayerRsvpService(educatorRepository, playerRepository, matchRepository, trainingSessionRepository);

async function createCoach(suffix: string) {
  return educatorRepository.create({
    email: `${testRun}-${suffix}@example.test`,
    displayName: `${testRun}-${suffix}`,
    passwordHash: "coach-password-hash",
  });
}

async function createTutorAccount(suffix: string) {
  const coach = await createCoach(suffix);
  const player = await playerRepository.create(coach.id, `${testRun}-${suffix}-player`);
  const { token } = await inviteService.create(coach.id, player.id);
  const session = await inviteService.consume(token, {
    email: `${testRun}-${suffix}-tutor@example.test`,
    password: "tutor-password",
    displayName: "Tuteur",
  });
  await acceptRequests(coach.id, player.id);
  const account = await authService.getPlayerAccountForSession(session.sessionToken);
  return { coach, player, tutorAccountId: account!.id };
}

async function removeTestEducators(): Promise<void> {
  await database.prisma.educator.deleteMany({ where: { displayName: { startsWith: testRun } } });
}

describe("PlayerRsvpService", () => {
  beforeAll(removeTestEducators);
  afterEach(removeTestEducators);
  afterAll(() => database.disconnect());

  it("records the tutor's own RSVP without touching other players' entries", async () => {
    const { coach, player, tutorAccountId } = await createTutorAccount("rsvp");
    const other = await playerRepository.create(coach.id, "Autre joueur");
    const match = await matchRepository.create(coach.id, {
      opponent: "US Vallée",
      dateLabel: "Samedi",
      venue: "home",
      gameFormat: 8,
      formationId: "3-3-1",
    });
    await matchRepository.update(match.id, coach.id, {
      attendance: [{ playerId: other.id, playerName: "Autre joueur", present: true }],
      convokedAt: new Date(),
    });

    await rsvpService.respondToMatch(tutorAccountId, match.id, "injured");

    const reloaded = await matchRepository.findById(match.id, coach.id);
    expect(reloaded!.attendance).toHaveLength(2);
    const mine = reloaded!.attendance!.find((entry) => entry.playerId === player.id);
    expect(mine).toMatchObject({ playerName: `${testRun}-rsvp-player`, status: "injured", present: false });
    const theirs = reloaded!.attendance!.find((entry) => entry.playerId === other.id);
    expect(theirs).toMatchObject({ present: true });
  });

  it("tells the coach about the reply, and keeps the reply when that fails", async () => {
    const { coach, player, tutorAccountId } = await createTutorAccount("notice");
    const match = await matchRepository.create(coach.id, { opponent: "US Vallée", dateLabel: "Samedi", venue: "home", gameFormat: 8, formationId: "3-3-1" });
    await matchRepository.update(match.id, coach.id, { convokedAt: new Date() });
    const notices: ConvocationReplyNotice[] = [];
    const errors: unknown[] = [];
    const service = new PlayerRsvpService(
      educatorRepository,
      playerRepository,
      matchRepository,
      trainingSessionRepository,
      undefined,
      async (notice) => {
        notices.push(notice);
        throw new Error("push indisponible");
      },
      (error) => errors.push(error),
    );

    await service.respondToMatch(tutorAccountId, match.id, "sick", "Fièvre");

    expect(notices).toEqual([
      expect.objectContaining({ educatorId: coach.id, previous: undefined, event: "Match contre US Vallée, Samedi", link: `/match/${match.id}` }),
    ]);
    expect(notices[0]!.reply).toMatchObject({ playerId: player.id, status: "sick", comment: "Fièvre" });
    expect(errors).toHaveLength(1);
    expect((await matchRepository.findById(match.id, coach.id))!.attendance).toHaveLength(1);
  });

  it("responding twice replaces the previous answer rather than duplicating it", async () => {
    const { coach, tutorAccountId } = await createTutorAccount("twice");
    const match = await matchRepository.create(coach.id, {
      opponent: "US Vallée",
      dateLabel: "Samedi",
      venue: "home",
      gameFormat: 8,
      formationId: "3-3-1",
    });
    // Pas de réponse avant l'envoi de la convocation.
    await expect(rsvpService.respondToMatch(tutorAccountId, match.id, "late")).rejects.toThrow(/pas encore envoyée/);
    await matchRepository.update(match.id, coach.id, { convokedAt: new Date() });

    await rsvpService.respondToMatch(tutorAccountId, match.id, "late");
    await rsvpService.respondToMatch(tutorAccountId, match.id, "present");

    const reloaded = await matchRepository.findById(match.id, coach.id);
    expect(reloaded!.attendance).toHaveLength(1);
    expect(reloaded!.attendance![0]!.status).toBe("present");
  });

  it("rejects a coach account (only player accounts can RSVP)", async () => {
    const coach = await createCoach("coach-only");
    await expect(rsvpService.respondToMatch(coach.id, "any-match", "present")).rejects.toBeInstanceOf(EducatorNotFoundError);
  });

  it("rejects RSVPing to an already-played match", async () => {
    const { coach, tutorAccountId } = await createTutorAccount("played");
    const match = await matchRepository.create(coach.id, {
      opponent: "US Vallée",
      dateLabel: "Samedi",
      venue: "home",
      gameFormat: 8,
      formationId: "3-3-1",
    });
    await matchRepository.update(match.id, coach.id, { status: "played" });

    await expect(rsvpService.respondToMatch(tutorAccountId, match.id, "present")).rejects.toBeInstanceOf(ValidationError);
  });

  it("records the tutor's own RSVP to a training session, with a comment carried for a non-present status", async () => {
    const { coach, player, tutorAccountId } = await createTutorAccount("session-rsvp");
    const other = await playerRepository.create(coach.id, "Autre joueur séance");
    const session = await trainingSessionRepository.create(coach.id, {
      title: "Séance test",
      ageGroup: "U11",
      playerCount: 12,
      theme: "Conserver le ballon",
      intention: "Test",
      blocks: [],
      cycleNumber: 1,
      weekNumber: 1,
      slot: 0,
      meetingAt: new Date("2026-09-15T18:00:00.000Z"),
      attendance: [{ playerId: other.id, playerName: "Autre joueur séance", present: true }],
    });

    await trainingSessionRepository.update(session.id, coach.id, { convokedAt: new Date() });
    await rsvpService.respondToTrainingSession(tutorAccountId, session.id, "sick", "Fièvre depuis hier soir");

    const reloaded = await trainingSessionRepository.findById(session.id, coach.id);
    expect(reloaded!.attendance).toHaveLength(2);
    const mine = reloaded!.attendance!.find((entry) => entry.playerId === player.id);
    expect(mine).toMatchObject({ playerName: `${testRun}-session-rsvp-player`, status: "sick", present: false, comment: "Fièvre depuis hier soir" });
    const theirs = reloaded!.attendance!.find((entry) => entry.playerId === other.id);
    expect(theirs).toMatchObject({ present: true });
  });

  it("responding to a training session twice replaces the previous answer", async () => {
    const { coach, tutorAccountId } = await createTutorAccount("session-twice");
    const session = await trainingSessionRepository.create(coach.id, {
      title: "Séance test",
      ageGroup: "U11",
      playerCount: 12,
      theme: "Conserver le ballon",
      intention: "Test",
      blocks: [],
      cycleNumber: 1,
      weekNumber: 1,
      slot: 0,
      meetingAt: new Date("2026-09-15T18:00:00.000Z"),
    });

    await trainingSessionRepository.update(session.id, coach.id, { convokedAt: new Date() });
    await rsvpService.respondToTrainingSession(tutorAccountId, session.id, "late");
    await rsvpService.respondToTrainingSession(tutorAccountId, session.id, "present");

    const reloaded = await trainingSessionRepository.findById(session.id, coach.id);
    expect(reloaded!.attendance).toHaveLength(1);
    expect(reloaded!.attendance![0]!.status).toBe("present");
    expect(reloaded!.attendance![0]!.comment ?? null).toBeNull();
  });

  it("rejects a coach account for a training session RSVP too", async () => {
    const coach = await createCoach("session-coach-only");
    await expect(rsvpService.respondToTrainingSession(coach.id, "any-session", "present")).rejects.toBeInstanceOf(EducatorNotFoundError);
  });
});
