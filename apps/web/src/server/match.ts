import { EducatorNotFoundError, MatchNotFoundError } from "@evolyfoot/database";
import { createSetAttendanceHandler } from "./set-attendance";
import type { AttendanceEntry, MatchLineupAssignment, MatchPlayerStat, MatchResult, MatchStatus, MatchVenue } from "@evolyfoot/domain";
import type { PublicEducator } from "./auth";
import { databaseErrorResponse } from "./api-errors";
import { fetchCalendarFeed } from "./calendar-feed";

export interface MatchSummary {
  id: string;
  opponent: string;
  dateLabel: string;
  // ISO, voir le commentaire sur PersistedMatch.date côté base -- `null` pour un match créé avant
  // l'introduction de ce champ.
  date: string | null;
  // Heure du coup d'envoi, dérivée de `date` (voir matchKickoffTime côté base).
  kickoffTime: string | null;
  // Minutes avant le coup d'envoi (voir matchMeetingTime côté base) -- `meetingTime` ci-dessous
  // est la valeur affichée (calculée depuis `date`/`meetingOffsetMinutes`, ou le texte libre en
  // repli) ; celle-ci est la valeur BRUTE, éditable dans le formulaire "Détails" du coach.
  meetingOffsetMinutes: number | null;
  meetingTime: string | null;
  // Heure de fin ("17:30", heure du club), `null` pour un match plus ancien.
  endTime: string | null;
  location: string | null;
  description: string | null;
  venue: MatchVenue;
  gameFormat: number;
  formationId: string;
  status: MatchStatus;
  // Vient d'un flux de calendrier abonné (voir Team.calendarFeedUrl) : date et lieu ne sont alors
  // plus modifiables (voir MatchService.updateDetails), le reste du match l'est normalement.
  fromFeed: boolean;
  lineup: readonly MatchLineupAssignment[];
  captainPlayerId: string | null;
  substitutePlayerIds: readonly string[];
  attendance?: readonly AttendanceEntry[];
  // Joueurs concernés : `null` = tout l'effectif.
  selectedPlayerIds: readonly string[] | null;
  // Dernier envoi de la convocation (ISO), null tant qu'elle n'est pas partie.
  convokedAt: string | null;
  // Visible des joueurs avant la convocation, et envoi planifié de la convocation (ISO).
  visibleBeforeConvocation: boolean;
  convocationScheduledAt: string | null;
  // Annulé par le coach (ISO) et la raison communiquée aux joueurs ; `null` s'il est maintenu.
  cancelledAt: string | null;
  cancellationNote: string | null;
  opponentFormationId: string | null;
  goalsFor: number | null;
  goalsAgainst: number | null;
  playerStats: readonly MatchPlayerStat[];
}

export interface MatchGateway {
  list(educatorId: string): Promise<MatchSummary[]>;
  get(educatorId: string, matchId: string): Promise<MatchSummary>;
  setAttendance(educatorId: string, matchId: string, updates: unknown): Promise<MatchSummary>;
  create(
    educatorId: string,
    input: {
      opponent: string;
      dateLabel: string;
      date?: string | null;
      venue: MatchVenue;
      gameFormat: number;
      formationId?: string;
      meetingOffsetMinutes?: number | null;
      meetingTime?: string;
      endTime?: string;
      location?: string;
      description?: string;
      selectedPlayerIds?: unknown;
    },
  ): Promise<MatchSummary>;
  updateLineup(
    educatorId: string,
    matchId: string,
    input: {
      lineup: readonly MatchLineupAssignment[];
      captainPlayerId: string | null;
      substitutePlayerIds?: readonly string[];
    },
  ): Promise<MatchSummary>;
  updateDetails(
    educatorId: string,
    matchId: string,
    input: {
      date?: string | null;
      meetingOffsetMinutes?: number | null;
      meetingTime?: string | null;
      endTime?: string | null;
      location?: string | null;
      description?: string | null;
      opponentFormationId?: string | null;
      selectedPlayerIds?: unknown;
      visibleBeforeConvocation?: boolean;
      convocationScheduledAt?: string | null;
    },
  ): Promise<MatchSummary>;
  changeFormation(educatorId: string, matchId: string, input: { formationId: string; gameFormat?: number }): Promise<MatchSummary>;
  markPlayed(educatorId: string, matchId: string, attendance?: readonly AttendanceEntry[]): Promise<MatchSummary>;
  reopen(educatorId: string, matchId: string): Promise<MatchSummary>;
  saveResult(educatorId: string, matchId: string, result: MatchResult): Promise<MatchSummary>;
  remove(educatorId: string, matchId: string): Promise<void>;
}

async function readJsonBody(request: Request): Promise<Record<string, unknown> | null> {
  try {
    const body: unknown = await request.json();
    return typeof body === "object" && body !== null ? (body as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

function isLineupAssignmentShaped(value: unknown): value is MatchLineupAssignment {
  if (typeof value !== "object" || value === null) {
    return false;
  }
  const assignment = value as Record<string, unknown>;
  return typeof assignment.slotId === "string" && typeof assignment.playerId === "string" && typeof assignment.playerName === "string";
}

function isAttendanceEntryShaped(value: unknown): value is AttendanceEntry {
  if (typeof value !== "object" || value === null) {
    return false;
  }
  const entry = value as Record<string, unknown>;
  return typeof entry.playerId === "string" && typeof entry.playerName === "string" && typeof entry.present === "boolean";
}

function errorResponse(error: unknown, log: (error: unknown) => void): Response {
  if (error instanceof EducatorNotFoundError) {
    return Response.json({ error: error.message }, { status: 401 });
  }
  if (error instanceof MatchNotFoundError) {
    return Response.json({ error: error.message }, { status: 404 });
  }
  const databaseResponse = databaseErrorResponse(error, log);
  if (databaseResponse) {
    return databaseResponse;
  }
  if (error instanceof Error) {
    // La validation métier (adversaire vide, poste inconnu, capitaine hors composition...)
    // échoue avec une Error générique -- voir ValidationError dans @evolyfoot/database.
    return Response.json({ error: error.message }, { status: 400 });
  }
  log(error);
  return Response.json({ error: "Une erreur est survenue." }, { status: 500 });
}

export function createListMatchesHandler(
  resolveEducator: (request: Request) => Promise<PublicEducator | null>,
  matches: Pick<MatchGateway, "list">,
  log: (error: unknown) => void,
): (request: Request) => Promise<Response> {
  return async (request) => {
    const educator = await resolveEducator(request);
    if (!educator) {
      return Response.json({ error: "Authentification requise." }, { status: 401 });
    }
    try {
      return Response.json({ matches: await matches.list(educator.id) });
    } catch (error) {
      return errorResponse(error, log);
    }
  };
}

export function createCreateMatchHandler(
  resolveEducator: (request: Request) => Promise<PublicEducator | null>,
  matches: Pick<MatchGateway, "create">,
  log: (error: unknown) => void,
): (request: Request) => Promise<Response> {
  return async (request) => {
    const educator = await resolveEducator(request);
    if (!educator) {
      return Response.json({ error: "Authentification requise." }, { status: 401 });
    }

    const body = await readJsonBody(request);
    const opponent = typeof body?.opponent === "string" ? body.opponent : null;
    const dateLabel = typeof body?.dateLabel === "string" ? body.dateLabel : null;
    const date = typeof body?.date === "string" ? body.date : null;
    const venue = body?.venue === "home" || body?.venue === "away" ? body.venue : null;
    const gameFormat = typeof body?.gameFormat === "number" ? body.gameFormat : null;
    const formationId = typeof body?.formationId === "string" ? body.formationId : undefined;
    const meetingOffsetMinutes = typeof body?.meetingOffsetMinutes === "number" ? body.meetingOffsetMinutes : undefined;
    const meetingTime = typeof body?.meetingTime === "string" ? body.meetingTime : undefined;
    const endTime = typeof body?.endTime === "string" ? body.endTime : undefined;
    const location = typeof body?.location === "string" ? body.location : undefined;
    const description = typeof body?.description === "string" ? body.description : undefined;
    if (opponent === null || dateLabel === null || venue === null || gameFormat === null) {
      return Response.json({ error: "Adversaire, date, lieu et format de jeu sont requis." }, { status: 400 });
    }

    try {
      const match = await matches.create(educator.id, {
        opponent,
        dateLabel,
        date,
        venue,
        gameFormat,
        formationId,
        meetingOffsetMinutes,
        meetingTime,
        endTime,
        location,
        description,
        selectedPlayerIds: body?.selectedPlayerIds,
      });
      return Response.json({ match }, { status: 201 });
    } catch (error) {
      return errorResponse(error, log);
    }
  };
}

export function createGetMatchHandler(
  resolveEducator: (request: Request) => Promise<PublicEducator | null>,
  matches: Pick<MatchGateway, "get">,
  log: (error: unknown) => void,
): (request: Request, matchId: string) => Promise<Response> {
  return async (request, matchId) => {
    const educator = await resolveEducator(request);
    if (!educator) {
      return Response.json({ error: "Authentification requise." }, { status: 401 });
    }
    try {
      return Response.json({ match: await matches.get(educator.id, matchId) });
    } catch (error) {
      return errorResponse(error, log);
    }
  };
}

export function createUpdateLineupHandler(
  resolveEducator: (request: Request) => Promise<PublicEducator | null>,
  matches: Pick<MatchGateway, "updateLineup">,
  log: (error: unknown) => void,
): (request: Request, matchId: string) => Promise<Response> {
  return async (request, matchId) => {
    const educator = await resolveEducator(request);
    if (!educator) {
      return Response.json({ error: "Authentification requise." }, { status: 401 });
    }

    const body = await readJsonBody(request);
    const lineup = Array.isArray(body?.lineup) && body.lineup.every(isLineupAssignmentShaped) ? (body.lineup as MatchLineupAssignment[]) : null;
    const captainPlayerId = body?.captainPlayerId === null || typeof body?.captainPlayerId === "string" ? (body.captainPlayerId as string | null) : undefined;
    // Optionnel côté requête (rétrocompatible avec un client qui n'envoie pas encore ce champ) :
    // absent -> le service garde le banc déjà enregistré, voir MatchService.updateLineup.
    const substitutePlayerIds =
      body?.substitutePlayerIds === undefined
        ? undefined
        : Array.isArray(body.substitutePlayerIds) && body.substitutePlayerIds.every((id) => typeof id === "string")
          ? (body.substitutePlayerIds as string[])
          : null;
    if (lineup === null || captainPlayerId === undefined || substitutePlayerIds === null) {
      return Response.json({ error: "Composition invalide." }, { status: 400 });
    }

    try {
      return Response.json({
        match: await matches.updateLineup(educator.id, matchId, { lineup, captainPlayerId, substitutePlayerIds }),
      });
    } catch (error) {
      return errorResponse(error, log);
    }
  };
}

function isNullableString(value: unknown): value is string | null {
  return value === null || typeof value === "string";
}

function isNullableNumber(value: unknown): value is number | null {
  return value === null || typeof value === "number";
}

// Rendez-vous, lieu et description : modifiables indépendamment de la composition, voir
// MatchService.updateDetails côté base. Chaque champ absent du corps de la requête est laissé
// intact (`undefined`), une valeur `null` explicite l'efface.
export function createUpdateMatchDetailsHandler(
  resolveEducator: (request: Request) => Promise<PublicEducator | null>,
  matches: Pick<MatchGateway, "updateDetails">,
  log: (error: unknown) => void,
): (request: Request, matchId: string) => Promise<Response> {
  return async (request, matchId) => {
    const educator = await resolveEducator(request);
    if (!educator) {
      return Response.json({ error: "Authentification requise." }, { status: 401 });
    }
    const body = await readJsonBody(request);
    const date = body?.date === undefined ? undefined : isNullableString(body.date) ? body.date : null;
    const meetingOffsetMinutes =
      body?.meetingOffsetMinutes === undefined ? undefined : isNullableNumber(body.meetingOffsetMinutes) ? body.meetingOffsetMinutes : null;
    const meetingTime = body?.meetingTime === undefined ? undefined : isNullableString(body.meetingTime) ? body.meetingTime : null;
    const endTime = body?.endTime === undefined ? undefined : isNullableString(body.endTime) ? body.endTime : null;
    const location = body?.location === undefined ? undefined : isNullableString(body.location) ? body.location : null;
    const description = body?.description === undefined ? undefined : isNullableString(body.description) ? body.description : null;
    const opponentFormationId =
      body?.opponentFormationId === undefined ? undefined : isNullableString(body.opponentFormationId) ? body.opponentFormationId : null;
    const visibleBeforeConvocation = typeof body?.visibleBeforeConvocation === "boolean" ? body.visibleBeforeConvocation : undefined;
    const convocationScheduledAt =
      body?.convocationScheduledAt === undefined ? undefined : isNullableString(body.convocationScheduledAt) ? body.convocationScheduledAt : null;
    try {
      return Response.json({
        match: await matches.updateDetails(educator.id, matchId, {
          visibleBeforeConvocation,
          convocationScheduledAt,
          date,
          meetingOffsetMinutes,
          meetingTime,
          endTime,
          location,
          description,
          opponentFormationId,
          selectedPlayerIds: body?.selectedPlayerIds,
        }),
      });
    } catch (error) {
      return errorResponse(error, log);
    }
  };
}

export function createChangeFormationHandler(
  resolveEducator: (request: Request) => Promise<PublicEducator | null>,
  matches: Pick<MatchGateway, "changeFormation">,
  log: (error: unknown) => void,
): (request: Request, matchId: string) => Promise<Response> {
  return async (request, matchId) => {
    const educator = await resolveEducator(request);
    if (!educator) {
      return Response.json({ error: "Authentification requise." }, { status: 401 });
    }

    const body = await readJsonBody(request);
    const formationId = typeof body?.formationId === "string" ? body.formationId : null;
    const gameFormat = typeof body?.gameFormat === "number" ? body.gameFormat : undefined;
    if (formationId === null) {
      return Response.json({ error: "Une formation est requise." }, { status: 400 });
    }

    try {
      return Response.json({ match: await matches.changeFormation(educator.id, matchId, { formationId, gameFormat }) });
    } catch (error) {
      return errorResponse(error, log);
    }
  };
}

export function createMarkPlayedHandler(
  resolveEducator: (request: Request) => Promise<PublicEducator | null>,
  matches: Pick<MatchGateway, "markPlayed">,
  log: (error: unknown) => void,
): (request: Request, matchId: string) => Promise<Response> {
  return async (request, matchId) => {
    const educator = await resolveEducator(request);
    if (!educator) {
      return Response.json({ error: "Authentification requise." }, { status: 401 });
    }

    // La présence est optionnelle -- marquer un match joué sans avoir saisi qui était là ne doit
    // pas échouer, contrairement à un corps mal formé quand une valeur est bien fournie.
    const body = await readJsonBody(request);
    const rawAttendance = body?.attendance;
    if (rawAttendance !== undefined && !(Array.isArray(rawAttendance) && rawAttendance.every(isAttendanceEntryShaped))) {
      return Response.json({ error: "La présence est invalide." }, { status: 400 });
    }
    const attendance = rawAttendance as readonly AttendanceEntry[] | undefined;

    try {
      return Response.json({ match: await matches.markPlayed(educator.id, matchId, attendance) });
    } catch (error) {
      return errorResponse(error, log);
    }
  };
}

// DELETE /played : le match redevient à préparer (marqué joué par erreur, ou à compléter).
export function createReopenMatchHandler(
  resolveEducator: (request: Request) => Promise<PublicEducator | null>,
  matches: Pick<MatchGateway, "reopen">,
  log: (error: unknown) => void,
): (request: Request, matchId: string) => Promise<Response> {
  return async (request, matchId) => {
    const educator = await resolveEducator(request);
    if (!educator) {
      return Response.json({ error: "Authentification requise." }, { status: 401 });
    }
    try {
      return Response.json({ match: await matches.reopen(educator.id, matchId) });
    } catch (error) {
      return errorResponse(error, log);
    }
  };
}

function isPlayerStatShaped(value: unknown): value is MatchPlayerStat {
  const stat = value as Partial<MatchPlayerStat> | null;
  return (
    typeof stat === "object" &&
    stat !== null &&
    typeof stat.playerId === "string" &&
    typeof stat.playerName === "string" &&
    typeof stat.goals === "number" &&
    typeof stat.assists === "number"
  );
}

export function createSaveMatchResultHandler(
  resolveEducator: (request: Request) => Promise<PublicEducator | null>,
  matches: Pick<MatchGateway, "saveResult">,
  log: (error: unknown) => void,
): (request: Request, matchId: string) => Promise<Response> {
  return async (request, matchId) => {
    const educator = await resolveEducator(request);
    if (!educator) {
      return Response.json({ error: "Authentification requise." }, { status: 401 });
    }

    const body = await readJsonBody(request);
    const { goalsFor, goalsAgainst, playerStats } = body ?? {};
    if (typeof goalsFor !== "number" || typeof goalsAgainst !== "number" || !Array.isArray(playerStats) || !playerStats.every(isPlayerStatShaped)) {
      return Response.json({ error: "Le résultat est invalide." }, { status: 400 });
    }

    try {
      return Response.json({ match: await matches.saveResult(educator.id, matchId, { goalsFor, goalsAgainst, playerStats }) });
    } catch (error) {
      return errorResponse(error, log);
    }
  };
}

export function createRemoveMatchHandler(
  resolveEducator: (request: Request) => Promise<PublicEducator | null>,
  matches: Pick<MatchGateway, "remove">,
  log: (error: unknown) => void,
): (request: Request, matchId: string) => Promise<Response> {
  return async (request, matchId) => {
    const educator = await resolveEducator(request);
    if (!educator) {
      return Response.json({ error: "Authentification requise." }, { status: 401 });
    }
    try {
      await matches.remove(educator.id, matchId);
      return Response.json({ status: "ok" });
    } catch (error) {
      return errorResponse(error, log);
    }
  };
}

export function createSetMatchAttendanceHandler(
  resolveEducator: (request: Request) => Promise<PublicEducator | null>,
  gateway: Pick<MatchGateway, "setAttendance">,
  log: (error: unknown) => void,
): (request: Request, id: string) => Promise<Response> {
  return createSetAttendanceHandler({
    resolveEducator,
    setAttendance: (educatorId, id, updates) => gateway.setAttendance(educatorId, id, updates),
    isNotFound: (error) => error instanceof MatchNotFoundError,
    key: "match",
    log,
  });
}

const calendarSyncIntervalMs = 15 * 60 * 1000;
// Dernière resynchronisation par éducateur (voir syncCalendarFeed), partagée par toutes les routes du processus.
const recentCalendarSyncs: Map<string, number> = ((
  globalThis as typeof globalThis & { __evolyfootCalendarSyncs?: Map<string, number> }
).__evolyfootCalendarSyncs ??= new Map());

export async function createMatchGateway(): Promise<{ gateway: MatchGateway; disconnect: () => Promise<void> }> {
  const {
    sharedDatabaseClient,
    MatchService,
    PrismaEducatorRepository,
    PrismaMatchRepository,
    PrismaPlayerRepository,
    PrismaTeamRepository,
    matchKickoffTime,
    matchMeetingTime,
  } = await import("@evolyfoot/database");
  const { defaultFormationId } = await import("@evolyfoot/domain");
  const database = sharedDatabaseClient(process.env.DATABASE_URL ?? "");
  const service = new MatchService(
    new PrismaEducatorRepository(database.prisma),
    new PrismaMatchRepository(database.prisma),
    new PrismaPlayerRepository(database.prisma),
  );
  const teamRepository = new PrismaTeamRepository(database.prisma);

  // Best-effort : resynchronise le flux de calendrier abonné de l'équipe (voir
  // Team.calendarFeedUrl) avant de lister -- l'écran Matchs doit toujours s'afficher, flux
  // disponible ou non.
  async function syncCalendarFeed(educatorId: string): Promise<void> {
    try {
      const team = await teamRepository.findForEducator(educatorId);
      if (!team) {
        return;
      }
      // Au plus une fois toutes les 15 minutes par éducateur et par lien de flux : l'écran Matchs n'attend plus le
      // site de la ligue à chaque ouverture. Changer de lien (ou d'équipe) resynchronise tout de suite.
      const syncKey = `${educatorId}|${team.profile.name}|${team.profile.calendarFeedUrl ?? ""}`;
      const lastSync = recentCalendarSyncs.get(syncKey);
      if (lastSync !== undefined && Date.now() - lastSync < calendarSyncIntervalMs) {
        return;
      }
      recentCalendarSyncs.set(syncKey, Date.now());
      await service.repairImportedTitles(educatorId, team.profile.name);
      if (!team.profile.calendarFeedUrl) {
        return;
      }
      const events = await fetchCalendarFeed(educatorId, team.profile.calendarFeedUrl);
      if (events.length > 0) {
        await service.syncFeed(educatorId, team.profile.name, team.profile.gameFormat, defaultFormationId(team.profile.gameFormat), events);
      }
    } catch {
      // Flux indisponible ou équipe introuvable : la liste se fait sans synchronisation.
    }
  }

  function toSummary(match: Awaited<ReturnType<typeof service.get>>): MatchSummary {
    return {
      id: match.id,
      opponent: match.opponent,
      dateLabel: match.dateLabel,
      date: match.date ? match.date.toISOString() : null,
      kickoffTime: matchKickoffTime(match.date),
      meetingOffsetMinutes: match.meetingOffsetMinutes,
      meetingTime: matchMeetingTime(match.date, match.meetingOffsetMinutes, match.meetingTime),
      endTime: match.endTime,
      location: match.location,
      description: match.description,
      venue: match.venue,
      gameFormat: match.gameFormat,
      formationId: match.formationId,
      status: match.status,
      fromFeed: match.fromFeed,
      lineup: match.lineup,
      captainPlayerId: match.captainPlayerId,
      substitutePlayerIds: match.substitutePlayerIds,
      ...(match.attendance ? { attendance: match.attendance } : {}),
      selectedPlayerIds: match.selectedPlayerIds,
      convokedAt: match.convokedAt ? match.convokedAt.toISOString() : null,
      visibleBeforeConvocation: match.visibleBeforeConvocation,
      convocationScheduledAt: match.convocationScheduledAt ? match.convocationScheduledAt.toISOString() : null,
      cancelledAt: match.cancelledAt ? match.cancelledAt.toISOString() : null,
      cancellationNote: match.cancellationNote ?? null,
      opponentFormationId: match.opponentFormationId,
      goalsFor: match.goalsFor,
      goalsAgainst: match.goalsAgainst,
      playerStats: match.playerStats,
    };
  }

  return {
    gateway: {
      async list(educatorId) {
        await syncCalendarFeed(educatorId);
        const matches = await service.list(educatorId);
        return matches.map(toSummary);
      },
      async get(educatorId, matchId) {
        return toSummary(await service.get(educatorId, matchId));
      },
      async setAttendance(educatorId, matchId, updates) {
        return toSummary(await service.setAttendance(educatorId, matchId, updates));
      },
      async create(educatorId, input) {
        return toSummary(await service.create(educatorId, { ...input, date: input.date ? new Date(input.date) : null }));
      },
      async updateLineup(educatorId, matchId, input) {
        return toSummary(await service.updateLineup(educatorId, matchId, input));
      },
      async updateDetails(educatorId, matchId, input) {
        const { date, convocationScheduledAt, ...rest } = input;
        return toSummary(
          await service.updateDetails(educatorId, matchId, {
            ...rest,
            ...(date !== undefined ? { date: date ? new Date(date) : null } : {}),
            ...(convocationScheduledAt !== undefined ? { convocationScheduledAt: convocationScheduledAt ? new Date(convocationScheduledAt) : null } : {}),
          }),
        );
      },
      async changeFormation(educatorId, matchId, input) {
        return toSummary(await service.changeFormation(educatorId, matchId, input));
      },
      async saveResult(educatorId, matchId, result) {
        return toSummary(await service.saveResult(educatorId, matchId, result));
      },
      async markPlayed(educatorId, matchId, attendance) {
        return toSummary(await service.markPlayed(educatorId, matchId, attendance));
      },
      async reopen(educatorId, matchId) {
        return toSummary(await service.reopen(educatorId, matchId));
      },
      remove(educatorId, matchId) {
        return service.remove(educatorId, matchId);
      },
    },
    disconnect: database.disconnect,
  };
}
