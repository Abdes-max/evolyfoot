import { afterEach, describe, expect, it, vi } from "vitest";
import { sharedGet } from "./shared-get";

describe("sharedGet", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("n'envoie qu'une requête pour des lectures simultanées, chacune lit sa copie", async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ name: "FC Horizon" })));
    vi.stubGlobal("fetch", fetchMock);

    const [first, second] = await Promise.all([sharedGet("/api/team"), sharedGet("/api/team")]);

    expect(fetchMock).toHaveBeenCalledTimes(1);
    await expect(first.json()).resolves.toEqual({ name: "FC Horizon" });
    await expect(second.json()).resolves.toEqual({ name: "FC Horizon" });
  });

  it("repart vers le serveur une fois la réponse reçue, et après une erreur réseau", async () => {
    const fetchMock = vi
      .fn()
      .mockRejectedValueOnce(new TypeError("réseau"))
      .mockImplementation(async () => new Response("{}"));
    vi.stubGlobal("fetch", fetchMock);

    await expect(sharedGet("/api/team")).rejects.toThrow("réseau");
    await sharedGet("/api/team");
    await sharedGet("/api/team");

    expect(fetchMock).toHaveBeenCalledTimes(3);
  });
});
