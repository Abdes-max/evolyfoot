import { TeamShareCodeInvalidError, ValidationError } from "@evolyfoot/database";
import { describe, expect, it } from "vitest";
import { createRedeemTeamShareHandler, createTeamShareCodeHandler } from "./team-share";

const educator = { id: "educator-1", email: "coach@example.test", displayName: "Coach" };
const expiresAt = new Date("2026-12-31T10:10:00.000Z");
const post = (body?: unknown) => new Request("https://evolyfoot.test/api/team/shared", { method: "POST", body: JSON.stringify(body) });
const silent = () => undefined;

describe("team share handlers", () => {
  it("creates a code for the signed-in educator only", async () => {
    const createCode = async (id: string) => ({ code: `CODE-${id}`, expiresAt });
    expect((await createTeamShareCodeHandler(async () => null, { createCode }, silent)(post())).status).toBe(401);
    const response = await createTeamShareCodeHandler(async () => educator, { createCode }, silent)(post());
    expect(response.status).toBe(201);
    expect(await response.json()).toEqual({ code: "CODE-educator-1", expiresAt: expiresAt.toISOString() });
  });

  it("explains why no code can be created", async () => {
    const createCode = async () => {
      throw new ValidationError("Configure d’abord ton équipe.");
    };
    expect((await createTeamShareCodeHandler(async () => educator, { createCode }, silent)(post())).status).toBe(400);
  });

  it("gives the team for a valid code, 410 for a used one and 400 without a code", async () => {
    const team = { id: "educator-1", name: "FC Horizon", ageGroup: "U12", players: [] };
    const redeem = async (code: string) => {
      if (code !== "ABCD-2345") throw new TeamShareCodeInvalidError();
      return team;
    };
    const handler = createRedeemTeamShareHandler({ redeem }, silent);
    const response = await handler(post({ code: "ABCD-2345" }));
    expect(await response.json()).toEqual(team);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect((await handler(post({ code: "AUTRE" }))).status).toBe(410);
    expect((await handler(post({ code: 12 }))).status).toBe(400);
    expect((await handler(post({ code: "A".repeat(21) }))).status).toBe(400);
  });
});
