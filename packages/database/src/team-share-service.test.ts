import { describe, expect, it } from "vitest";
import { ValidationError } from "./errors";
import type { PersistedPlayer, PersistedTeamProfile, TeamShareCodeRepository } from "./repositories";
import { TeamShareCodeInvalidError, TeamShareService } from "./team-share-service";

const player = {
  id: "player-1",
  firstName: "Kylian",
  lastName: "Dupont",
  position: "Attaquant",
  jerseyNumber: "10",
  preferredFoot: "Gauche",
  photo: "data:image/png;base64,x",
  birthDate: "2015-03-02",
  phone: "0600000000",
  email: "parent@example.test",
} as unknown as PersistedPlayer;

function setup(team: unknown = { profile: { name: "FC Horizon", ageGroup: "U12" } }) {
  let time = new Date("2026-12-31T10:00:00Z").getTime();
  let stored: { educatorId: string; codeHash: string; expiresAt: Date } | null = null;
  const links: string[][] = [];
  const codes: TeamShareCodeRepository = {
    replaceForEducator: async (input) => {
      stored = input;
    },
    consume: async (codeHash, now) => {
      const found = stored?.codeHash === codeHash && stored.expiresAt > now ? stored.educatorId : null;
      if (found) stored = null;
      return found;
    },
  };
  const service = new TeamShareService(
    { findForEducator: async () => team as PersistedTeamProfile | null },
    { listByEducator: async () => [player] },
    codes,
    { save: async (educatorId, key) => void links.push([educatorId, key]) },
    () => new Date(time),
  );
  return { service, wait: (minutes: number) => (time += minutes * 60_000), stored: () => stored, links };
}

describe("TeamShareService", () => {
  it("échange le code une seule fois, avec les seules données utiles à Vision", async () => {
    const { service, stored } = setup();
    const { code } = await service.createCode("educator-1");
    expect(code).toMatch(/^[A-Z2-9]{4}-[A-Z2-9]{4}$/);
    expect(JSON.stringify(stored())).not.toContain(code.replace("-", ""));

    expect(await service.redeem(` ${code.toLowerCase().replace("-", " ")} `)).toEqual({
      id: "educator-1",
      name: "FC Horizon",
      ageGroup: "U12",
      players: [{ id: "player-1", firstName: "Kylian", lastName: "Dupont", position: "Attaquant", jerseyNumber: "10", preferredFoot: "Gauche" }],
    });
    await expect(service.redeem(code)).rejects.toBeInstanceOf(TeamShareCodeInvalidError);
  });

  it("refuse un code expiré, inconnu ou remplacé", async () => {
    const { service, wait } = setup();
    const first = await service.createCode("educator-1");
    const second = await service.createCode("educator-1");
    await expect(service.redeem(first.code)).rejects.toBeInstanceOf(TeamShareCodeInvalidError);
    await expect(service.redeem("")).rejects.toBeInstanceOf(TeamShareCodeInvalidError);
    wait(10);
    await expect(service.redeem(second.code)).rejects.toBeInstanceOf(TeamShareCodeInvalidError);
  });

  it("garde la clé des notes de Vision, seulement si le code est bon", async () => {
    const { service, links } = setup();
    await expect(service.redeem("FAUX-CODE", "cle")).rejects.toBeInstanceOf(TeamShareCodeInvalidError);
    await service.redeem((await service.createCode("educator-1")).code, "cle");
    expect(links).toEqual([["educator-1", "cle"]]);
  });

  it("demande une équipe configurée", async () => {
    await expect(setup(null).service.createCode("educator-1")).rejects.toBeInstanceOf(ValidationError);
  });
});
