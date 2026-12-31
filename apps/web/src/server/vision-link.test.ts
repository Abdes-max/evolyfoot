import { PlayerNotFoundError } from "@evolyfoot/database";
import { describe, expect, it, vi } from "vitest";
import { createRemoveVisionLinkHandler, createVisionLinkHandler, createVisionRatingsHandler, fetchVisionRatings } from "./vision-link";

const educator = { id: "educator-1", email: "coach@example.test", displayName: "Coach" };
const date = "2026-12-12T10:00:00.000+00:00";
const ask = (query = "?playerId=player-1") => new Request(`https://evolyfoot.test/api/player-evaluations/vision${query}`);
const silent = () => undefined;
const answering = (status: number, body: unknown = {}) => vi.fn(async () => Response.json(body, { status }));

describe("notes de Vision", () => {
  it("lit les notes avec la clé, dans l’en-tête et jamais dans l’adresse", async () => {
    const request = answering(200, { notes: { vitesse: { note: 82, date }, acceleration: { note: 90, date } } });
    expect(await fetchVisionRatings("cle-secrete", "player-1", silent, request)).toEqual({
      state: "ready",
      ratings: { vitesse: { score: 82, testedAt: date } },
    });
    const [url, init] = request.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toMatch(/\/api\/partage\/notes\/player-1$/);
    expect(init.headers).toEqual({ authorization: "Bearer cle-secrete" });
  });

  it("distingue un lien coupé, un joueur inconnu et une panne", async () => {
    expect(await fetchVisionRatings("cle", "p", silent, answering(401))).toEqual({ state: "none" });
    expect(await fetchVisionRatings("cle", "p", silent, answering(404))).toEqual({ state: "ready", ratings: {} });
    expect(await fetchVisionRatings("cle", "p", silent, answering(502))).toEqual({ state: "unavailable" });
    const broken = vi.fn(async () => Promise.reject(new TypeError("fetch failed")));
    expect(await fetchVisionRatings("cle", "p", silent, broken)).toEqual({ state: "unavailable" });
  });

  it("n’interroge pas Vision sans lien, ni pour le joueur d’un autre coach", async () => {
    const read = vi.fn();
    const without = createVisionRatingsHandler(async () => educator, { keyForPlayer: async () => null }, silent, read);
    expect(await (await without(ask())).json()).toEqual({ state: "none" });
    const keyForPlayer = async () => Promise.reject(new PlayerNotFoundError());
    expect((await createVisionRatingsHandler(async () => educator, { keyForPlayer }, silent, read)(ask())).status).toBe(404);
    expect((await without(ask(""))).status).toBe(400);
    expect((await createVisionRatingsHandler(async () => null, { keyForPlayer }, silent, read)(ask())).status).toBe(401);
    expect(read).not.toHaveBeenCalled();
  });

  it("dit si l’équipe est liée et coupe le lien, sans jamais rendre la clé", async () => {
    const unlink = vi.fn(async () => undefined);
    expect(await (await createVisionLinkHandler(async () => educator, { isLinked: async () => true }, silent)(ask())).json()).toEqual({ linked: true });
    expect(await (await createRemoveVisionLinkHandler(async () => educator, { unlink }, silent)(ask())).json()).toEqual({ linked: false });
    expect(unlink).toHaveBeenCalledWith("educator-1");
    expect((await createRemoveVisionLinkHandler(async () => null, { unlink }, silent)(ask())).status).toBe(401);
  });
});
