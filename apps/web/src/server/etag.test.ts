import { describe, expect, it } from "vitest";
import { withEtag } from "./etag";

const get = (headers: Record<string, string> = {}) => new Request("https://evolyfoot.com/api/team", { headers });

describe("withEtag", () => {
  it("ajoute une empreinte et garde le contenu", async () => {
    const response = await withEtag(get(), Response.json({ name: "FC Horizon" }));

    expect(response.status).toBe(200);
    expect(response.headers.get("ETag")).toMatch(/^W\/".+"$/);
    expect(response.headers.get("Cache-Control")).toBe("private, no-cache");
    await expect(response.json()).resolves.toEqual({ name: "FC Horizon" });
  });

  it("répond 304 sans contenu si la copie du navigateur est à jour, 200 si le contenu a changé", async () => {
    const etag = (await withEtag(get(), Response.json({ name: "FC Horizon" }))).headers.get("ETag")!;

    const unchanged = await withEtag(get({ "If-None-Match": etag }), Response.json({ name: "FC Horizon" }));
    expect(unchanged.status).toBe(304);
    expect(await unchanged.text()).toBe("");

    const changed = await withEtag(get({ "If-None-Match": etag }), Response.json({ name: "US Vallée" }));
    expect(changed.status).toBe(200);
    await expect(changed.json()).resolves.toEqual({ name: "US Vallée" });
  });

  it("laisse passer les erreurs et les écritures telles quelles", async () => {
    const unauthorized = Response.json({ error: "Connecte-toi." }, { status: 401 });
    expect(await withEtag(get(), unauthorized)).toBe(unauthorized);

    const created = Response.json({ ok: true });
    expect(await withEtag(new Request("https://evolyfoot.com/api/team", { method: "PUT" }), created)).toBe(created);
  });
});
