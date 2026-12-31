import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { AuthService } from "./auth-service";
import { createDatabaseClient } from "./client";
import { PrismaEducatorRepository, PrismaSessionRepository, PrismaTeamShareCodeRepository, PrismaVisionLinkRepository } from "./prisma-repositories";

const testRun = `team-share-integration-${crypto.randomUUID()}`;
const databaseUrl = process.env.DATABASE_URL;

if (!databaseUrl) {
  throw new Error("DATABASE_URL est obligatoire pour les tests d’intégration.");
}

const database = createDatabaseClient(databaseUrl);
const codes = new PrismaTeamShareCodeRepository(database.prisma);
const links = new PrismaVisionLinkRepository(database.prisma);
const auth = new AuthService(new PrismaEducatorRepository(database.prisma), new PrismaSessionRepository(database.prisma));

async function removeTestEducators(): Promise<void> {
  await database.prisma.educator.deleteMany({ where: { displayName: { startsWith: testRun } } });
}

describe("PostgreSQL team share codes", () => {
  beforeAll(removeTestEducators);
  afterEach(removeTestEducators);
  afterAll(() => database.disconnect());

  it("gives the educator once, never for a replaced or expired code", async () => {
    const { educator } = await auth.register({ email: `${testRun}@example.test`, password: "un-mot-de-passe", displayName: testRun });
    const now = new Date();
    const later = new Date(now.getTime() + 60_000);
    const add = (codeHash: string, expiresAt: Date) => codes.replaceForEducator({ educatorId: educator.id, codeHash: `${testRun}-${codeHash}`, expiresAt });
    const consume = (codeHash: string) => codes.consume(`${testRun}-${codeHash}`, now);

    await add("old", later);
    await add("new", later);
    expect(await consume("old")).toBeNull();
    expect((await Promise.all([consume("new"), consume("new")])).filter(Boolean)).toEqual([educator.id]);
    await add("expired", now);
    expect(await consume("expired")).toBeNull();
  });

  it("keeps only the last Vision key of a team, until the coach removes it", async () => {
    const { educator } = await auth.register({ email: `${testRun}@example.test`, password: "un-mot-de-passe", displayName: testRun });
    expect(await links.findKey(educator.id)).toBeNull();
    await links.save(educator.id, "premiere");
    await links.save(educator.id, "seconde");
    expect(await links.findKey(educator.id)).toBe("seconde");
    await links.remove(educator.id);
    await links.remove(educator.id);
    expect(await links.findKey(educator.id)).toBeNull();
  });
});
