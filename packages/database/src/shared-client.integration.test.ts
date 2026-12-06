import { afterAll, describe, expect, it } from "vitest";
import { sharedDatabaseClient } from "./client";

const databaseUrl = process.env.DATABASE_URL;

if (!databaseUrl) {
  throw new Error("DATABASE_URL est obligatoire pour les tests d’intégration.");
}

// Le serveur web garde ce client ouvert pour toutes ses requêtes : il doit tenir une rafale d'appels simultanés (une
// page en lance une vingtaine) et rester utilisable après un `disconnect` des appelants.
describe("sharedDatabaseClient sur une vraie base", () => {
  afterAll(async () => {
    await sharedDatabaseClient(databaseUrl).prisma.$disconnect();
  });

  it("répond à 30 requêtes simultanées avec un seul client", async () => {
    const results = await Promise.all(
      Array.from({ length: 30 }, (_, index) => sharedDatabaseClient(databaseUrl).prisma.$queryRawUnsafe<{ value: number }[]>(`SELECT ${index}::int AS value`)),
    );

    expect(results.map((rows) => rows[0]!.value)).toEqual(Array.from({ length: 30 }, (_, index) => index));
  });

  it("reste utilisable après la fermeture demandée par un appelant", async () => {
    const { prisma, disconnect } = sharedDatabaseClient(databaseUrl);
    await disconnect();

    await expect(prisma.educator.count()).resolves.toBeGreaterThanOrEqual(0);
    expect(sharedDatabaseClient(databaseUrl).prisma).toBe(prisma);
  });
});
