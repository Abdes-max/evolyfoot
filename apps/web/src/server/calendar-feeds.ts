import { CalendarFeedNotFoundError, EducatorNotFoundError, TeamNotFoundError, ValidationError } from "@evolyfoot/database";
import type { PublicEducator } from "./auth";
import { databaseErrorResponse } from "./api-errors";
import { readCalendarFeed } from "./calendar-feed";

// Calendrier abonné tel que renvoyé aux applis (dates en ISO).
export interface CalendarFeedView {
  id: string;
  url: string;
  name: string;
  createdAt: string;
  lastSyncedAt: string | null;
  lastEventCount: number | null;
  lastError: string | null;
  upcomingMatchCount: number;
}

export interface CalendarFeedGateway {
  list(educatorId: string): Promise<CalendarFeedView[]>;
  // Lit le calendrier avant de l'ajouter : un lien qui ne renvoie aucun match est refusé avec la raison.
  add(educatorId: string, url: string): Promise<CalendarFeedView[]>;
  // Renvoie le nombre de matchs à venir supprimés avec le calendrier.
  remove(educatorId: string, feedId: string): Promise<number>;
}

async function readJsonBody(request: Request): Promise<Record<string, unknown> | null> {
  try {
    const body: unknown = await request.json();
    return typeof body === "object" && body !== null ? (body as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

// GET : calendriers abonnés ; POST `{ url }` : en ajoute un ; DELETE (avec l'id) : le retire avec ses matchs à venir.
export function createCalendarFeedHandlers(
  resolveEducator: (request: Request) => Promise<PublicEducator | null>,
  feeds: CalendarFeedGateway,
  log: (error: unknown) => void,
) {
  async function guard(request: Request, run: (educator: PublicEducator) => Promise<Response>): Promise<Response> {
    const educator = await resolveEducator(request);
    if (!educator) {
      return Response.json({ error: "Authentification requise." }, { status: 401 });
    }
    try {
      return await run(educator);
    } catch (error) {
      if (error instanceof ValidationError) return Response.json({ error: error.message }, { status: 400 });
      if (error instanceof CalendarFeedNotFoundError) return Response.json({ error: error.message }, { status: 404 });
      if (error instanceof TeamNotFoundError) return Response.json({ error: "Crée d’abord ton équipe." }, { status: 404 });
      if (error instanceof EducatorNotFoundError) return Response.json({ error: error.message }, { status: 401 });
      const databaseResponse = databaseErrorResponse(error, log);
      if (databaseResponse) {
        return databaseResponse;
      }
      log(error);
      return Response.json({ error: "Une erreur est survenue." }, { status: 500 });
    }
  }

  return {
    list: (request: Request) => guard(request, async (educator) => Response.json({ feeds: await feeds.list(educator.id) })),
    add: (request: Request) =>
      guard(request, async (educator) => {
        const url = (await readJsonBody(request))?.url;
        if (typeof url !== "string" || !url.trim()) {
          return Response.json({ error: "Colle le lien du calendrier." }, { status: 400 });
        }
        return Response.json({ feeds: await feeds.add(educator.id, url) }, { status: 201 });
      }),
    remove: (request: Request, feedId: string) =>
      guard(request, async (educator) => Response.json({ removedMatches: await feeds.remove(educator.id, feedId) })),
  };
}

export async function createCalendarFeedGateway(): Promise<{
  gateway: CalendarFeedGateway;
  // Resynchronise tous les calendriers de l'équipe (best-effort, voir l'écran Matchs).
  syncAll: (educatorId: string) => Promise<void>;
}> {
  const {
    sharedDatabaseClient,
    CalendarFeedService,
    MatchService,
    PrismaEducatorRepository,
    PrismaMatchRepository,
    PrismaPlayerRepository,
    PrismaTeamRepository,
  } = await import("@evolyfoot/database");
  const { defaultFormationId } = await import("@evolyfoot/domain");
  const database = sharedDatabaseClient(process.env.DATABASE_URL ?? "");
  const service = new CalendarFeedService(database.prisma);
  const matches = new MatchService(
    new PrismaEducatorRepository(database.prisma),
    new PrismaMatchRepository(database.prisma),
    new PrismaPlayerRepository(database.prisma),
  );
  const teams = new PrismaTeamRepository(database.prisma);

  async function list(educatorId: string): Promise<CalendarFeedView[]> {
    return (await service.list(educatorId)).map((feed) => ({
      ...feed,
      createdAt: feed.createdAt.toISOString(),
      lastSyncedAt: feed.lastSyncedAt?.toISOString() ?? null,
    }));
  }

  async function sync(educatorId: string, feed: { id: string; url: string }): Promise<void> {
    const team = await teams.findForEducator(educatorId);
    if (!team) {
      throw new TeamNotFoundError();
    }
    const result = await readCalendarFeed(educatorId, feed.url);
    if (result.events.length > 0) {
      await matches.syncFeed(educatorId, feed.id, team.profile.name, team.profile.gameFormat, defaultFormationId(team.profile.gameFormat), result.events);
    }
    await service.recordSync(feed.id, { eventCount: result.events.length, error: result.error });
  }

  return {
    gateway: {
      list,
      async add(educatorId, url) {
        const normalized = service.normalizeUrl(url);
        const result = await readCalendarFeed(educatorId, normalized);
        if (result.error) {
          throw new ValidationError(result.error);
        }
        if (result.events.length === 0) {
          throw new ValidationError("Ce calendrier ne contient aucun match.");
        }
        const feed = await service.add(educatorId, normalized, result.name);
        const team = await teams.findForEducator(educatorId);
        if (team) {
          await matches.syncFeed(educatorId, feed.id, team.profile.name, team.profile.gameFormat, defaultFormationId(team.profile.gameFormat), result.events);
        }
        await service.recordSync(feed.id, { eventCount: result.events.length, error: null });
        return list(educatorId);
      },
      remove: (educatorId, feedId) => service.remove(educatorId, feedId),
    },
    async syncAll(educatorId) {
      for (const feed of await service.listForSync(educatorId)) {
        try {
          await sync(educatorId, feed);
        } catch {
          // Un calendrier en échec n'empêche pas les autres de se synchroniser.
        }
      }
    },
  };
}
