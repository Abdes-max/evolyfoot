import { PlayerNotFoundError } from "@evolyfoot/database";
import { visionRatings, type VisionRatingsAnswer } from "@evolyfoot/domain";
import { databaseErrorResponse } from "./api-errors";
import type { PublicEducator } from "./auth";

export interface VisionLinkGateway {
  isLinked(educatorId: string): Promise<boolean>;
  keyForPlayer(educatorId: string, playerId: string): Promise<string | null>;
  unlink(educatorId: string): Promise<void>;
}

type ResolveEducator = (request: Request) => Promise<PublicEducator | null>;
type Log = (error: unknown) => void;

const TIMEOUT_MS = 6000;
const visionUrl = () => process.env.VISION_URL ?? "https://vision.evolyfoot.com";

// Notes calculées par Vision pour un joueur. Une panne de Vision n'empêche jamais de noter à la main.
export async function fetchVisionRatings(key: string, playerId: string, log: Log, request: typeof fetch = fetch): Promise<VisionRatingsAnswer> {
  try {
    const response = await request(`${visionUrl()}/api/partage/notes/${encodeURIComponent(playerId)}`, {
      headers: { authorization: `Bearer ${key}` },
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (response.status === 401) {
      // Équipe supprimée dans Vision, ou envoyée de nouveau depuis un autre compte.
      return { state: "none" };
    }
    if (response.status === 404) {
      // Joueur ajouté dans EvolyFoot après l'envoi de l'équipe.
      return { state: "ready", ratings: {} };
    }
    if (!response.ok) {
      throw new Error(`EvolyFoot Vision a répondu ${response.status}.`);
    }
    const body = (await response.json()) as { notes?: Record<string, unknown> };
    return { state: "ready", ratings: visionRatings(body.notes ?? {}) };
  } catch (error) {
    log(error);
    return { state: "unavailable" };
  }
}

function withEducator(resolveEducator: ResolveEducator, log: Log, answer: (educatorId: string, request: Request) => Promise<Response>) {
  return async (request: Request): Promise<Response> => {
    const educator = await resolveEducator(request);
    if (!educator) {
      return Response.json({ error: "Authentification requise." }, { status: 401 });
    }
    try {
      return await answer(educator.id, request);
    } catch (error) {
      if (error instanceof PlayerNotFoundError) {
        return Response.json({ error: error.message }, { status: 404 });
      }
      const databaseResponse = databaseErrorResponse(error, log);
      if (databaseResponse) {
        return databaseResponse;
      }
      log(error);
      return Response.json({ error: "Une erreur est survenue." }, { status: 500 });
    }
  };
}

export function createVisionRatingsHandler(
  resolveEducator: ResolveEducator,
  gateway: Pick<VisionLinkGateway, "keyForPlayer">,
  log: Log,
  read: typeof fetchVisionRatings = fetchVisionRatings,
) {
  return withEducator(resolveEducator, log, async (educatorId, request) => {
    const playerId = new URL(request.url).searchParams.get("playerId");
    if (!playerId) {
      return Response.json({ error: "Le joueur est manquant." }, { status: 400 });
    }
    const key = await gateway.keyForPlayer(educatorId, playerId);
    const answer: VisionRatingsAnswer = key ? await read(key, playerId, log) : { state: "none" };
    return Response.json(answer);
  });
}

export function createVisionLinkHandler(resolveEducator: ResolveEducator, gateway: Pick<VisionLinkGateway, "isLinked">, log: Log) {
  return withEducator(resolveEducator, log, async (educatorId) => Response.json({ linked: await gateway.isLinked(educatorId) }));
}

export function createRemoveVisionLinkHandler(resolveEducator: ResolveEducator, gateway: Pick<VisionLinkGateway, "unlink">, log: Log) {
  return withEducator(resolveEducator, log, async (educatorId) => {
    await gateway.unlink(educatorId);
    return Response.json({ linked: false });
  });
}

export async function createVisionLinkGateway(): Promise<{ gateway: VisionLinkGateway; disconnect: () => Promise<void> }> {
  const { sharedDatabaseClient, PrismaPlayerRepository, PrismaVisionLinkRepository, VisionLinkService } = await import("@evolyfoot/database");
  const database = sharedDatabaseClient(process.env.DATABASE_URL ?? "");
  const gateway = new VisionLinkService(new PrismaPlayerRepository(database.prisma), new PrismaVisionLinkRepository(database.prisma));
  return { gateway, disconnect: database.disconnect };
}
