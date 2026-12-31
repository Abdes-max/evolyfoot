import { TeamShareCodeInvalidError, ValidationError, type SharedTeam } from "@evolyfoot/database";
import { databaseErrorResponse } from "./api-errors";
import type { PublicEducator } from "./auth";

export interface TeamShareGateway {
  createCode(educatorId: string): Promise<{ code: string; expiresAt: Date }>;
  redeem(code: string, ratingsKey?: string): Promise<SharedTeam>;
}

function errorResponse(error: unknown, log: (error: unknown) => void): Response {
  if (error instanceof TeamShareCodeInvalidError) {
    return Response.json({ error: error.message }, { status: 410 });
  }
  if (error instanceof ValidationError) {
    return Response.json({ error: error.message }, { status: 400 });
  }
  const databaseResponse = databaseErrorResponse(error, log);
  if (databaseResponse) {
    return databaseResponse;
  }
  log(error);
  return Response.json({ error: "Une erreur est survenue." }, { status: 500 });
}

export function createTeamShareCodeHandler(
  resolveEducator: (request: Request) => Promise<PublicEducator | null>,
  gateway: Pick<TeamShareGateway, "createCode">,
  log: (error: unknown) => void,
): (request: Request) => Promise<Response> {
  return async (request) => {
    const educator = await resolveEducator(request);
    if (!educator) {
      return Response.json({ error: "Authentification requise." }, { status: 401 });
    }
    try {
      const { code, expiresAt } = await gateway.createCode(educator.id);
      return Response.json({ code, expiresAt: expiresAt.toISOString() }, { status: 201 });
    } catch (error) {
      return errorResponse(error, log);
    }
  };
}

// Appelé par le serveur d'EvolyFoot Vision, sans session : le code fait foi.
export function createRedeemTeamShareHandler(
  gateway: Pick<TeamShareGateway, "redeem">,
  log: (error: unknown) => void,
): (request: Request) => Promise<Response> {
  return async (request) => {
    const body: unknown = await request.json().catch(() => null);
    const { code, ratingsKey } = (body ?? {}) as { code?: unknown; ratingsKey?: unknown };
    if (typeof code !== "string" || code.length > 20) {
      return Response.json({ error: "Le code est manquant." }, { status: 400 });
    }
    try {
      return Response.json(await gateway.redeem(code, typeof ratingsKey === "string" && /^[\w-]{32,100}$/.test(ratingsKey) ? ratingsKey : undefined), {
        headers: { "cache-control": "no-store" },
      });
    } catch (error) {
      return errorResponse(error, log);
    }
  };
}

export async function createTeamShareGateway(): Promise<{ gateway: TeamShareGateway; disconnect: () => Promise<void> }> {
  const { sharedDatabaseClient, PrismaPlayerRepository, PrismaTeamRepository, PrismaTeamShareCodeRepository, PrismaVisionLinkRepository, TeamShareService } =
    await import("@evolyfoot/database");
  const database = sharedDatabaseClient(process.env.DATABASE_URL ?? "");
  const gateway = new TeamShareService(
    new PrismaTeamRepository(database.prisma),
    new PrismaPlayerRepository(database.prisma),
    new PrismaTeamShareCodeRepository(database.prisma),
    new PrismaVisionLinkRepository(database.prisma),
  );
  return { gateway, disconnect: database.disconnect };
}
