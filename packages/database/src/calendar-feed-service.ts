import { normalizeCalendarFeedUrl, validateCalendarFeedUrl } from "@evolyfoot/domain";
import { Prisma } from "./generated/prisma/client";
import type { PrismaClient } from "./generated/prisma/client";
import { TeamNotFoundError, ValidationError } from "./errors";

export const maxCalendarFeeds = 10;

// Calendrier abonné (voir CalendarFeed dans schema.prisma), tel qu'affiché au coach.
export interface CalendarFeedSummary {
  id: string;
  url: string;
  name: string;
  createdAt: Date;
  lastSyncedAt: Date | null;
  lastEventCount: number | null;
  lastError: string | null;
  // Matchs de ce calendrier encore à jouer : ce que supprimer le calendrier supprimerait.
  upcomingMatchCount: number;
}

export class CalendarFeedNotFoundError extends Error {
  constructor() {
    super("Calendrier introuvable.");
    this.name = "CalendarFeedNotFoundError";
  }
}

// Nom par défaut d'un calendrier sans X-WR-CALNAME : le nom de domaine du lien.
export function calendarFeedDefaultName(url: string): string {
  try {
    return new URL(url).hostname || "Calendrier";
  } catch {
    return "Calendrier";
  }
}

// Un match commencé depuis moins de 24 h reste « à venir » : celui du jour n'est pas encore saisi.
function upcomingSince(now: Date): Date {
  return new Date(now.getTime() - 24 * 60 * 60 * 1000);
}

// Match « à venir » d'un calendrier : pas encore joué, sans résultat, daté d'aujourd'hui ou plus tard
// (ou sans date). C'est ce que retirer le calendrier supprime ; le reste est gardé pour les stats.
function upcomingWhere(feedId: string, now: Date): Prisma.MatchRecordWhereInput {
  return {
    feedId,
    status: "scheduled",
    goalsFor: null,
    OR: [{ date: null }, { date: { gte: upcomingSince(now) } }],
  };
}

export class CalendarFeedService {
  constructor(private readonly prisma: PrismaClient) {}

  async list(educatorId: string, now: Date = new Date()): Promise<CalendarFeedSummary[]> {
    const feeds = await this.prisma.calendarFeed.findMany({ where: { educatorId }, orderBy: { createdAt: "asc" } });
    return Promise.all(
      feeds.map(async (feed) => ({
        id: feed.id,
        url: feed.url,
        name: feed.name,
        createdAt: feed.createdAt,
        lastSyncedAt: feed.lastSyncedAt,
        lastEventCount: feed.lastEventCount,
        lastError: feed.lastError,
        upcomingMatchCount: await this.prisma.matchRecord.count({ where: { educatorId, ...upcomingWhere(feed.id, now) } }),
      })),
    );
  }

  // Lien normalisé (webcal → http) et validé, prêt à être téléchargé avant l'ajout.
  normalizeUrl(url: string): string {
    const normalized = normalizeCalendarFeedUrl(url.trim());
    const problem = validateCalendarFeedUrl(normalized);
    if (problem) {
      throw new ValidationError(problem);
    }
    return normalized;
  }

  async add(educatorId: string, url: string, name: string | null): Promise<{ id: string }> {
    const normalized = this.normalizeUrl(url);
    const team = await this.prisma.team.findUnique({ where: { educatorId }, select: { id: true } });
    if (!team) {
      throw new TeamNotFoundError();
    }
    if ((await this.prisma.calendarFeed.count({ where: { educatorId } })) >= maxCalendarFeeds) {
      throw new ValidationError(`${maxCalendarFeeds} calendriers au plus : retires-en un avant d’en ajouter un autre.`);
    }
    try {
      return await this.prisma.calendarFeed.create({
        data: { educatorId, url: normalized, name: name?.trim().slice(0, 120) || calendarFeedDefaultName(normalized) },
        select: { id: true },
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
        throw new ValidationError("Ce calendrier est déjà ajouté.");
      }
      throw error;
    }
  }

  async listForSync(educatorId: string): Promise<{ id: string; url: string }[]> {
    return this.prisma.calendarFeed.findMany({ where: { educatorId }, orderBy: { createdAt: "asc" }, select: { id: true, url: true } });
  }

  // Résultat de la dernière synchronisation : nombre d'événements lus, ou l'erreur rencontrée.
  async recordSync(feedId: string, result: { eventCount: number; error: string | null; name?: string | null }, now: Date = new Date()): Promise<void> {
    await this.prisma.calendarFeed.updateMany({
      where: { id: feedId },
      data: {
        lastSyncedAt: now,
        lastEventCount: result.error ? null : result.eventCount,
        lastError: result.error,
        ...(result.name ? { name: result.name.slice(0, 120) } : {}),
      },
    });
  }

  // Retire le calendrier et supprime ses matchs à venir ; les matchs joués (ou avec un résultat)
  // sont gardés et redeviennent des matchs ordinaires, modifiables. Renvoie le nombre de matchs supprimés.
  async remove(educatorId: string, feedId: string, now: Date = new Date()): Promise<number> {
    const feed = await this.prisma.calendarFeed.findFirst({ where: { id: feedId, educatorId }, select: { id: true } });
    if (!feed) {
      throw new CalendarFeedNotFoundError();
    }
    const [removed] = await this.prisma.$transaction([
      this.prisma.matchRecord.deleteMany({ where: { educatorId, ...upcomingWhere(feed.id, now) } }),
      this.prisma.matchRecord.updateMany({ where: { educatorId, feedId: feed.id }, data: { fromFeed: false } }),
      this.prisma.calendarFeed.delete({ where: { id: feed.id } }),
    ]);
    return removed.count;
  }
}
