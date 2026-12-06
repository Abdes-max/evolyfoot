import { afterEach, describe, expect, it, vi } from "vitest";
import { forgetSharedGets, sessionReuseMs, sharedGet } from "./shared-get";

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

describe("sharedGet et la session", () => {
  afterEach(() => {
    forgetSharedGets();
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("réutilise quelques secondes une session ouverte, puis redemande au serveur", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    const fetchMock = vi.fn(async () => Response.json({ educator: { id: "e-1" }, role: "coach" }));
    vi.stubGlobal("fetch", fetchMock);

    await sharedGet("/api/auth/session");
    const reused = await sharedGet("/api/auth/session");
    expect(fetchMock).toHaveBeenCalledTimes(1);
    await expect(reused.json()).resolves.toMatchObject({ role: "coach" });

    vi.setSystemTime(Date.now() + sessionReuseMs + 1);
    await sharedGet("/api/auth/session");
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("ne réutilise jamais une réponse « non connecté »", async () => {
    const fetchMock = vi.fn(async () => Response.json({ educator: null, role: null }));
    vi.stubGlobal("fetch", fetchMock);

    await sharedGet("/api/auth/session");
    await sharedGet("/api/auth/session");

    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("oublie la session sur demande (connexion, inscription, déconnexion)", async () => {
    const fetchMock = vi.fn(async () => Response.json({ educator: { id: "e-1" }, role: "coach" }));
    vi.stubGlobal("fetch", fetchMock);

    await sharedGet("/api/auth/session");
    forgetSharedGets();
    await sharedGet("/api/auth/session");

    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("ne garde que la session, pas les autres adresses", async () => {
    const fetchMock = vi.fn(async () => Response.json({ role: "coach" }));
    vi.stubGlobal("fetch", fetchMock);

    await sharedGet("/api/team");
    await sharedGet("/api/team");

    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});
