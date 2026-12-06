import { describe, expect, it } from "vitest";
import { createDatabaseClient, sharedDatabaseClient } from "./client";

describe("createDatabaseClient", () => {
  it("rejects a blank database URL before constructing an adapter", () => {
    expect(() => createDatabaseClient("   ")).toThrow("DATABASE_URL est obligatoire.");
  });
});

describe("sharedDatabaseClient", () => {
  it("rend le même client pour la même URL, et sa fermeture le laisse ouvert", async () => {
    const url = "postgresql://user:pass@localhost:5432/partage";
    const first = sharedDatabaseClient(url);
    await first.disconnect();
    expect(sharedDatabaseClient(url)).toBe(first);
    expect(sharedDatabaseClient(`${url}-autre`)).not.toBe(first);
  });

  it("refuse une URL vide, comme createDatabaseClient", () => {
    expect(() => sharedDatabaseClient(" ")).toThrow("DATABASE_URL est obligatoire.");
  });
});
