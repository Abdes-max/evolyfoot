import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { defaultFormationId, formationSlots, listFormations } from "@evolyfoot/domain";
import type { MatchLineupAssignment } from "@evolyfoot/domain";
import { createDatabaseClient } from "./client";
import { MatchNotFoundError, ValidationError } from "./errors";
import { MatchService } from "./match-service";
import { PrismaEducatorRepository, PrismaMatchRepository } from "./prisma-repositories";

const testRun = `match-integration-${crypto.randomUUID()}`;
const databaseUrl = process.env.DATABASE_URL;

if (!databaseUrl) {
  throw new Error("DATABASE_URL est obligatoire pour les tests d’intégration.");
}

const database = createDatabaseClient(databaseUrl);
const educatorRepository = new PrismaEducatorRepository(database.prisma);
const matchRepository = new PrismaMatchRepository(database.prisma);
const service = new MatchService(educatorRepository, matchRepository);

async function createEducator(suffix: string) {
  return educatorRepository.create({
    email: `${testRun}-${suffix}@example.test`,
    displayName: `${testRun}-${suffix}`,
    passwordHash: "test-hash",
  });
}

async function createFeed(educatorId: string, url = "https://ligue.example/calendrier.ics"): Promise<string> {
  const feed = await database.prisma.calendarFeed.create({ data: { educatorId, url, name: "Championnat" } });
  return feed.id;
}

async function removeTestEducators(): Promise<void> {
  await database.prisma.educator.deleteMany({ where: { displayName: { startsWith: testRun } } });
}

describe("PostgreSQL match persistence", () => {
  beforeAll(removeTestEducators);
  afterEach(removeTestEducators);
  afterAll(() => database.disconnect());

  it("crée un match programmé, sans composition ni capitaine", async () => {
    const educator = await createEducator("create");
    const match = await service.create(educator.id, { opponent: "US Vallée", dateLabel: "Samedi 12 septembre · 10:30", venue: "home", gameFormat: 8 });

    expect(match.opponent).toBe("US Vallée");
    expect(match.status).toBe("scheduled");
    expect(match.lineup).toEqual([]);
    expect(match.captainPlayerId).toBeNull();
  });

  it("liste les matchs du plus récent au plus ancien", async () => {
    const educator = await createEducator("list");
    await service.create(educator.id, { opponent: "US Vallée", dateLabel: "S1", venue: "home", gameFormat: 8 });
    await service.create(educator.id, { opponent: "AS Rivière", dateLabel: "S2", venue: "away", gameFormat: 8 });

    const matches = await service.list(educator.id);

    expect(matches.map((match) => match.opponent)).toEqual(["AS Rivière", "US Vallée"]);
  });

  it("crée un match avec la formation par défaut du format de jeu", async () => {
    const educator = await createEducator("default-formation");
    const match = await service.create(educator.id, { opponent: "US Vallée", dateLabel: "Samedi", venue: "home", gameFormat: 8 });

    expect(match.formationId).toBe(defaultFormationId(8));
  });

  it("rejette un identifiant de formation qui ne correspond pas au format de jeu", async () => {
    const educator = await createEducator("bad-formation");
    const otherFormatFormationId = listFormations(11)[0]!.id;

    await expect(
      service.create(educator.id, { opponent: "US Vallée", dateLabel: "Samedi", venue: "home", gameFormat: 4, formationId: otherFormatFormationId }),
    ).rejects.toBeInstanceOf(ValidationError);
  });

  it("met à jour la composition et le capitaine", async () => {
    const educator = await createEducator("lineup");
    const match = await service.create(educator.id, { opponent: "US Vallée", dateLabel: "Samedi", venue: "home", gameFormat: 4 });
    const slots = formationSlots(4, match.formationId);
    const lineup = slots.map((slot, index) => ({ slotId: slot.id, playerId: `player-${index}`, playerName: `Joueur ${index}` }));

    const updated = await service.updateLineup(educator.id, match.id, { lineup, captainPlayerId: "player-0" });

    expect(updated.lineup).toEqual(lineup);
    expect(updated.captainPlayerId).toBe("player-0");
  });

  it("rejette un identifiant de poste qui n’existe pas dans la formation du format de jeu", async () => {
    const educator = await createEducator("bad-slot");
    const match = await service.create(educator.id, { opponent: "US Vallée", dateLabel: "Samedi", venue: "home", gameFormat: 4 });

    await expect(
      service.updateLineup(educator.id, match.id, {
        lineup: [{ slotId: "attacker-9", playerId: "player-0", playerName: "Joueur 0" }],
        captainPlayerId: null,
      }),
    ).rejects.toBeInstanceOf(ValidationError);
  });

  it("rejette un capitaine qui ne fait pas partie des titulaires", async () => {
    const educator = await createEducator("bad-captain");
    const match = await service.create(educator.id, { opponent: "US Vallée", dateLabel: "Samedi", venue: "home", gameFormat: 4 });
    const slot = formationSlots(4, match.formationId)[0]!;

    await expect(
      service.updateLineup(educator.id, match.id, {
        lineup: [{ slotId: slot.id, playerId: "player-0", playerName: "Joueur 0" }],
        captainPlayerId: "player-1",
      }),
    ).rejects.toBeInstanceOf(ValidationError);
  });

  it("marque un match joué sans composition, puis enregistre son résultat", async () => {
    const educator = await createEducator("no-lineup");
    const match = await service.create(educator.id, { opponent: "US Vallée", dateLabel: "Samedi", venue: "home", gameFormat: 4 });

    const played = await service.markPlayed(educator.id, match.id);

    expect(played.status).toBe("played");
    expect(played.lineup).toEqual([]);
    const withResult = await service.saveResult(educator.id, match.id, { goalsFor: 2, goalsAgainst: 1, playerStats: [] });
    expect(withResult).toMatchObject({ goalsFor: 2, goalsAgainst: 1 });
  });

  it("marque un match joué une fois la composition complète, avec ou sans capitaine", async () => {
    const educator = await createEducator("played");
    const match = await service.create(educator.id, { opponent: "US Vallée", dateLabel: "Samedi", venue: "home", gameFormat: 4 });
    const slots = formationSlots(4, match.formationId);
    const lineup = slots.map((slot, index) => ({ slotId: slot.id, playerId: `player-${index}`, playerName: `Joueur ${index}` }));
    await service.updateLineup(educator.id, match.id, { lineup, captainPlayerId: "player-0" });

    const played = await service.markPlayed(educator.id, match.id);

    expect(played.status).toBe("played");
  });

  it("change de formation en gardant la composition et le capitaine", async () => {
    const educator = await createEducator("change-formation");
    const match = await service.create(educator.id, { opponent: "US Vallée", dateLabel: "Samedi", venue: "home", gameFormat: 8 });
    const slots = formationSlots(8, match.formationId);
    const lineup: MatchLineupAssignment[] = slots.map((slot, index) => ({ slotId: slot.id, playerId: `player-${index}`, playerName: `Joueur ${index}` }));
    await service.updateLineup(educator.id, match.id, { lineup, captainPlayerId: "player-0" });
    const nextFormationId = listFormations(8)[1]!.id;

    const updated = await service.changeFormation(educator.id, match.id, { formationId: nextFormationId });

    expect(updated.formationId).toBe(nextFormationId);
    expect(updated.lineup.map((assignment) => assignment.playerId).sort()).toEqual(lineup.map((assignment) => assignment.playerId).sort());
    expect(updated.captainPlayerId).toBe("player-0");
  });

  it("rejette un changement vers une formation d'un autre format de jeu", async () => {
    const educator = await createEducator("change-formation-bad");
    const match = await service.create(educator.id, { opponent: "US Vallée", dateLabel: "Samedi", venue: "home", gameFormat: 4 });
    const otherFormatFormationId = listFormations(11)[0]!.id;

    await expect(service.changeFormation(educator.id, match.id, { formationId: otherFormatFormationId })).rejects.toBeInstanceOf(ValidationError);
  });

  it("change de format de jeu, repart d'une formation par défaut et tronque le banc au nouveau plafond", async () => {
    const educator = await createEducator("change-game-format");
    const match = await service.create(educator.id, { opponent: "US Vallée", dateLabel: "Samedi", venue: "home", gameFormat: 11 });
    const slots = formationSlots(11, match.formationId);
    const lineup: MatchLineupAssignment[] = slots.map((slot, index) => ({ slotId: slot.id, playerId: `player-${index}`, playerName: `Joueur ${index}` }));
    // 5 remplaçants autorisés en foot à 11 (voir maxSubstitutes), aucun en foot à 5 -> 3 max :
    // le banc doit être tronqué, pas rejeté.
    const substitutePlayerIds = ["sub-0", "sub-1", "sub-2", "sub-3", "sub-4"];
    await service.updateLineup(educator.id, match.id, { lineup, captainPlayerId: "player-0", substitutePlayerIds });

    const updated = await service.changeFormation(educator.id, match.id, { formationId: defaultFormationId(5), gameFormat: 5 });

    expect(updated.gameFormat).toBe(5);
    expect(updated.formationId).toBe(defaultFormationId(5));
    expect(updated.lineup).toHaveLength(formationSlots(5, defaultFormationId(5)).length);
    expect(updated.substitutePlayerIds).toEqual(["sub-0", "sub-1", "sub-2"]);
  });

  it("rejette un format de jeu invalide lors d'un changement de formation", async () => {
    const educator = await createEducator("change-game-format-invalid");
    const match = await service.create(educator.id, { opponent: "US Vallée", dateLabel: "Samedi", venue: "home", gameFormat: 8 });

    await expect(service.changeFormation(educator.id, match.id, { formationId: "whatever", gameFormat: 3 })).rejects.toBeInstanceOf(ValidationError);
  });

  it("rejette l’accès à un match appartenant à un autre éducateur", async () => {
    const owner = await createEducator("owner");
    const stranger = await createEducator("stranger");
    const match = await service.create(owner.id, { opponent: "US Vallée", dateLabel: "Samedi", venue: "home", gameFormat: 8 });

    await expect(service.get(stranger.id, match.id)).rejects.toBeInstanceOf(MatchNotFoundError);
    await expect(service.updateLineup(stranger.id, match.id, { lineup: [], captainPlayerId: null })).rejects.toBeInstanceOf(MatchNotFoundError);
  });

  it("supprime un match appartenant à l’éducateur", async () => {
    const educator = await createEducator("remove");
    const match = await service.create(educator.id, { opponent: "US Vallée", dateLabel: "Samedi", venue: "home", gameFormat: 8 });

    await service.remove(educator.id, match.id);

    await expect(service.list(educator.id)).resolves.toHaveLength(0);
  });

  it("cascade la suppression d’un éducateur de test vers ses matchs", async () => {
    const educator = await createEducator("cascade");
    await service.create(educator.id, { opponent: "US Vallée", dateLabel: "Samedi", venue: "home", gameFormat: 8 });

    await database.prisma.educator.delete({ where: { id: educator.id } });

    await expect(database.prisma.matchRecord.count({ where: { educatorId: educator.id } })).resolves.toBe(0);
  });

  it("crée un match sans rendez-vous/lieu/description par défaut, tous les trois optionnels à la création", async () => {
    const educator = await createEducator("details-default");
    const match = await service.create(educator.id, { opponent: "US Vallée", dateLabel: "Samedi", venue: "home", gameFormat: 8 });

    expect(match.meetingTime).toBeNull();
    expect(match.location).toBeNull();
    expect(match.description).toBeNull();
  });

  it("accepte rendez-vous/lieu/description à la création", async () => {
    const educator = await createEducator("details-create");
    const match = await service.create(educator.id, {
      opponent: "US Vallée",
      dateLabel: "Samedi",
      venue: "home",
      gameFormat: 8,
      meetingTime: "14:30",
      location: "Stade Marius Requier, Aix-en-Provence",
      description: "Brassage journée 1 (triangulaire)",
    });

    expect(match.meetingTime).toBe("14:30");
    expect(match.location).toBe("Stade Marius Requier, Aix-en-Provence");
    expect(match.description).toBe("Brassage journée 1 (triangulaire)");
  });

  it("modifie rendez-vous/lieu/description indépendamment de la composition, même une fois le match joué", async () => {
    const educator = await createEducator("details-update");
    const match = await service.create(educator.id, { opponent: "US Vallée", dateLabel: "Samedi", venue: "home", gameFormat: 8 });

    const updated = await service.updateDetails(educator.id, match.id, { location: "Stade Marius Requier" });
    expect(updated.location).toBe("Stade Marius Requier");
    expect(updated.meetingTime).toBeNull();

    await database.prisma.matchRecord.update({ where: { id: match.id }, data: { status: "played" } });
    const afterPlayed = await service.updateDetails(educator.id, match.id, { meetingTime: "14:30" });
    expect(afterPlayed.meetingTime).toBe("14:30");
    expect(afterPlayed.location).toBe("Stade Marius Requier");
  });

  it("enregistre le résultat d'un match joué et retire les lignes vides", async () => {
    const educator = await createEducator("result");
    const match = await service.create(educator.id, { opponent: "US Vallée", dateLabel: "Samedi", venue: "home", gameFormat: 8 });
    const result = {
      goalsFor: 2,
      goalsAgainst: 1,
      playerStats: [
        { playerId: "a", playerName: "Yanis", goals: 2, assists: 0 },
        { playerId: "b", playerName: "Lina", goals: 0, assists: 0 },
      ],
    };

    await expect(service.saveResult(educator.id, match.id, result)).rejects.toThrow(/une fois le match joué/);

    await database.prisma.matchRecord.update({
      where: { id: match.id },
      data: {
        status: "played",
        lineup: [
          { slotId: "s1", playerId: "a", playerName: "Yanis" },
          { slotId: "s2", playerId: "b", playerName: "Lina" },
        ],
      },
    });
    const saved = await service.saveResult(educator.id, match.id, result);

    expect(saved).toMatchObject({ goalsFor: 2, goalsAgainst: 1 });
    expect(saved.playerStats.map((stat) => stat.playerName)).toEqual(["Yanis"]);
  });

  it("refuse un buteur qui ne fait pas partie du match et garde le nom du match", async () => {
    const educator = await createEducator("result-known");
    const match = await service.create(educator.id, { opponent: "US Vallée", dateLabel: "Samedi", venue: "home", gameFormat: 8 });
    await database.prisma.matchRecord.update({
      where: { id: match.id },
      data: { status: "played", lineup: [{ slotId: "s1", playerId: "a", playerName: "Yanis" }] },
    });

    await expect(
      service.saveResult(educator.id, match.id, {
        goalsFor: 1,
        goalsAgainst: 0,
        playerStats: [{ playerId: "inconnu", playerName: "Zorro", goals: 1, assists: 0 }],
      }),
    ).rejects.toThrow(/ne fait pas partie de ce match/);

    const saved = await service.saveResult(educator.id, match.id, {
      goalsFor: 1,
      goalsAgainst: 0,
      playerStats: [{ playerId: "a", playerName: "<b>Zorro</b>", goals: 1, assists: 0 }],
    });
    expect(saved.playerStats.map((stat) => stat.playerName)).toEqual(["Yanis"]);
  });

  it("verrouille la composition et la formation d'un match joué", async () => {
    const educator = await createEducator("played-lock");
    const match = await service.create(educator.id, { opponent: "US Vallée", dateLabel: "Samedi", venue: "home", gameFormat: 8 });
    await database.prisma.matchRecord.update({ where: { id: match.id }, data: { status: "played" } });

    await expect(service.updateLineup(educator.id, match.id, { lineup: [], captainPlayerId: null })).rejects.toThrow(/rouvre-le/);
    await expect(service.changeFormation(educator.id, match.id, { formationId: "3-2-2" })).rejects.toThrow(/rouvre-le/);
  });

  it("enregistre le système de l'adversaire et refuse un système du mauvais format", async () => {
    const educator = await createEducator("opponent");
    const match = await service.create(educator.id, { opponent: "US Vallée", dateLabel: "Samedi", venue: "home", gameFormat: 8 });

    const updated = await service.updateDetails(educator.id, match.id, { opponentFormationId: "3-2-2" });

    expect(updated.opponentFormationId).toBe("3-2-2");
    await expect(service.updateDetails(educator.id, match.id, { opponentFormationId: "4-3-3" })).rejects.toThrow(/n’existe pas/);
  });

  it("efface un champ de détail avec une chaîne vide ou null", async () => {
    const educator = await createEducator("details-clear");
    const match = await service.create(educator.id, { opponent: "US Vallée", dateLabel: "Samedi", venue: "home", gameFormat: 8, location: "Stade X" });

    const cleared = await service.updateDetails(educator.id, match.id, { location: "  " });
    expect(cleared.location).toBeNull();
  });

  it("rejette la modification des détails d’un match appartenant à un autre éducateur", async () => {
    const owner = await createEducator("details-owner");
    const stranger = await createEducator("details-stranger");
    const match = await service.create(owner.id, { opponent: "US Vallée", dateLabel: "Samedi", venue: "home", gameFormat: 8 });

    await expect(service.updateDetails(stranger.id, match.id, { location: "Ailleurs" })).rejects.toBeInstanceOf(MatchNotFoundError);
  });

  it("synchronise un flux de calendrier abonné : crée au premier passage, met à jour sans dupliquer ensuite", async () => {
    const educator = await createEducator("feed-sync");
    const event = { title: "FC Horizon - US Vallée", date: new Date("2026-12-06T14:00:00.000Z"), location: "Stade X", uid: "uid-1", endDate: null };

    const feedId = await createFeed(educator.id);
    await service.syncFeed(educator.id, feedId, "FC Horizon", 8, defaultFormationId(8), [event]);
    const [created] = await service.list(educator.id);

    expect(created).toMatchObject({ opponent: "US Vallée", venue: "home", location: "Stade X", fromFeed: true, feedUid: "uid-1", feedId });

    await service.syncFeed(educator.id, feedId, "FC Horizon", 8, defaultFormationId(8), [{ ...event, location: "Stade Y" }]);
    const matches = await service.list(educator.id);

    expect(matches).toHaveLength(1);
    expect(matches[0]).toMatchObject({ location: "Stade Y", fromFeed: true });
  });

  it("ne recrée pas à la synchro suivante un match de flux supprimé par le coach", async () => {
    const educator = await createEducator("feed-remove");
    const event = { title: "FC Horizon - US Vallée", date: new Date("2026-12-06T14:00:00.000Z"), location: "Stade X", uid: "uid-del", endDate: null };
    const other = { ...event, title: "FC Horizon - AS Colline", uid: "uid-keep" };
    const feedId = await createFeed(educator.id);
    await service.syncFeed(educator.id, feedId, "FC Horizon", 8, defaultFormationId(8), [event, other]);
    const removed = (await service.list(educator.id)).find((match) => match.feedUid === "uid-del");

    await service.remove(educator.id, removed!.id);
    await service.syncFeed(educator.id, feedId, "FC Horizon", 8, defaultFormationId(8), [event, other]);

    expect((await service.list(educator.id)).map((match) => match.feedUid)).toEqual(["uid-keep"]);
  });

  it("corrige l'adversaire d'un match importé avec le titre complet de la ligue, sans toucher aux autres", async () => {
    const educator = await createEducator("repair-titles");
    await service.create(educator.id, { opponent: "J3 - CS MONT B LUZY - ET.S. MILLOISE", dateLabel: "S1", venue: "home", gameFormat: 8 });
    await service.create(educator.id, { opponent: "US Vallée", dateLabel: "S2", venue: "home", gameFormat: 8 });

    await expect(service.repairImportedTitles(educator.id, "U11 - ES Milloise")).resolves.toBe(1);
    const matches = await service.list(educator.id);

    expect(matches.map(({ opponent, venue }) => ({ opponent, venue }))).toEqual(
      expect.arrayContaining([
        { opponent: "CS MONT B LUZY", venue: "away" },
        { opponent: "US Vallée", venue: "home" },
      ]),
    );
    await expect(service.repairImportedTitles(educator.id, "U11 - ES Milloise")).resolves.toBe(0);
  });

  it("reprend l'heure de fin d'un événement de flux (DTEND), en heure du club", async () => {
    const educator = await createEducator("feed-end");
    await service.syncFeed(educator.id, await createFeed(educator.id), "FC Horizon", 8, defaultFormationId(8), [
      {
        title: "FC Horizon - US Vallée",
        date: new Date("2026-12-06T14:00:00.000Z"),
        endDate: new Date("2026-12-06T15:30:00.000Z"),
        location: null,
        uid: "uid-end",
      },
    ]);

    const [match] = await service.list(educator.id);
    expect(match!.endTime).toBe("16:30");
  });

  it("enregistre l'heure de fin d'un match, qui doit suivre le coup d'envoi", async () => {
    const educator = await createEducator("end-time");
    // 14:00 UTC le 6 décembre = 15:00 à Paris.
    const date = new Date("2026-12-06T14:00:00.000Z");
    const match = await service.create(educator.id, {
      opponent: "US Vallée",
      dateLabel: "Dimanche 6 décembre",
      date,
      venue: "home",
      gameFormat: 8,
      endTime: "16:30",
    });

    expect(match.endTime).toBe("16:30");
    await expect(
      service.create(educator.id, { opponent: "US Vallée", dateLabel: "Dimanche 6 décembre", date, venue: "home", gameFormat: 8, endTime: "14:30" }),
    ).rejects.toThrow(/suivre le coup d’envoi/);
    await expect(service.updateDetails(educator.id, match.id, { endTime: "17:00" })).resolves.toMatchObject({ endTime: "17:00" });
    // Coup d'envoi déplacé après la fin enregistrée : refusé.
    await expect(service.updateDetails(educator.id, match.id, { date: new Date("2026-12-06T17:00:00.000Z") })).rejects.toThrow(/suivre le coup d’envoi/);
  });

  it("ignore un événement de flux sans UID", async () => {
    const educator = await createEducator("feed-no-uid");

    await service.syncFeed(educator.id, await createFeed(educator.id), "FC Horizon", 8, defaultFormationId(8), [
      { title: "FC Horizon - US Vallée", date: null, endDate: null, location: null, uid: null },
    ]);

    await expect(service.list(educator.id)).resolves.toHaveLength(0);
  });

  it("verrouille la date et le lieu d'un match issu d'un flux, mais pas ses autres champs", async () => {
    const educator = await createEducator("feed-lock");
    await service.syncFeed(educator.id, await createFeed(educator.id), "FC Horizon", 8, defaultFormationId(8), [
      { title: "FC Horizon - US Vallée", date: new Date("2026-12-06T14:00:00.000Z"), location: "Stade X", uid: "uid-lock", endDate: null },
    ]);
    const [match] = await service.list(educator.id);

    await expect(service.updateDetails(educator.id, match!.id, { date: new Date("2026-12-07T14:00:00.000Z") })).rejects.toThrow(/calendrier abonné/);
    await expect(service.updateDetails(educator.id, match!.id, { location: "Ailleurs" })).rejects.toThrow(/calendrier abonné/);

    const updated = await service.updateDetails(educator.id, match!.id, { description: "Brassage journée 1" });
    expect(updated.description).toBe("Brassage journée 1");
  });
});
