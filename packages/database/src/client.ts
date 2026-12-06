import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "./generated/prisma/client";

export function createDatabaseClient(databaseUrl: string): {
  readonly prisma: PrismaClient;
  disconnect(): Promise<void>;
} {
  if (!databaseUrl.trim()) {
    throw new Error("DATABASE_URL est obligatoire.");
  }

  const adapter = new PrismaPg({ connectionString: databaseUrl });
  const prisma = new PrismaClient({ adapter });

  return {
    prisma,
    disconnect: () => prisma.$disconnect(),
  };
}

type DatabaseClient = ReturnType<typeof createDatabaseClient>;

const sharedClients = globalThis as typeof globalThis & { __evolyfootDatabaseClients?: Map<string, DatabaseClient> };

// Client unique par processus (et par URL), pour le serveur web : recréer un PrismaClient et son pool de connexions à
// chaque requête, puis le fermer, coûtait 100 ms à plus d'une seconde par appel quand une page en lance une vingtaine.
// Rangé sur globalThis : les routes Next.js peuvent embarquer chacune leur copie de ce module. `disconnect` ne ferme rien,
// pour que les appelants existants (`finally { await disconnect() }`) restent inchangés.
export function sharedDatabaseClient(databaseUrl: string): DatabaseClient {
  const clients = (sharedClients.__evolyfootDatabaseClients ??= new Map());
  let client = clients.get(databaseUrl);
  if (!client) {
    const created = createDatabaseClient(databaseUrl);
    client = { prisma: created.prisma, disconnect: async () => undefined };
    clients.set(databaseUrl, client);
  }
  return client;
}
