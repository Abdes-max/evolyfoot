import { EducatorNotFoundError, TrainingSessionNotFoundError, ValidationError } from "@evolyfoot/database";
import { createSetAttendanceHandler } from "./set-attendance";
import { ageGroups, developmentThemes, type AgeGroup, type AttendanceEntry, type DevelopmentTheme, type SessionRoutine } from "@evolyfoot/domain";
import type { PublicEducator } from "./auth";
import { databaseErrorResponse } from "./api-errors";

export interface TrainingSessionBlockInput {
  id: string;
  activityId: string;
  durationMinutes: number;
}

// Cycle du plan de progression : 4 semaines (aligné sur trainingCycleWeekCount côté base).
const cycleWeekCount = 4;
const seasonWeeks = 36;

export interface TrainingSessionInput {
  title: string;
  ageGroup: AgeGroup;
  playerCount: number;
  theme: DevelopmentTheme;
  intention: string;
  blocks: readonly TrainingSessionBlockInput[];
  weekNumber: number;
  slot: number;
  // ISO, obligatoire -- voir le commentaire sur TrainingSessionInput.meetingAt côté base.
  meetingAt: string;
  attendance?: readonly AttendanceEntry[];
  // Séance préparée depuis la saison guidée : semaine de saison (1 à 36).
  guidedSeason?: boolean;
  // Durée de préparation mesurée par l'écran (indicateur MVP).
  preparationSeconds?: number;
}

export interface PersistedTrainingSession extends Omit<TrainingSessionInput, "meetingAt"> {
  id: string;
  // Rendez-vous (vrai horodatage ISO, saisi via un datepicker+heure) -- `null` seulement pour une
  // séance créée avant que ce champ ne devienne obligatoire (voir TrainingSessionInput.meetingAt
  // ci-dessus). Lieu et description : affichés sur la fiche détail que voit le joueur/tuteur, voir
  // le commentaire dans schema.prisma.
  meetingAt: string | null;
  location: string | null;
  description: string | null;
  // 0 pour une séance préparée depuis la saison guidée (voir guidedSeasonCycle).
  cycleNumber: number;
  // Convocation envoyée (ISO) ; `null` : séance seulement « programmée » côté joueurs.
  convokedAt: string | null;
  // Annulé par le coach (ISO) et la raison communiquée aux joueurs ; `null` s'il est maintenu.
  cancelledAt: string | null;
  cancellationNote: string | null;
  createdAt: string;
}

export interface SeasonSessionInput {
  sessionNumber: number;
  seasonWeek: number;
  slot: number;
  ageGroup: AgeGroup;
  playerCount: number;
  // ISO
  meetingAt: string;
  location: string;
  preparationSeconds?: number;
  // Exercices choisis à la place de ceux du programme (un par situation).
  activityIds?: string[];
  // Durée totale et routine de début de séance, vérifiées par le service.
  durationMinutes?: number;
  routine?: SessionRoutine | null;
}

export interface TrainingSessionGateway {
  save(educatorId: string, input: TrainingSessionInput): Promise<PersistedTrainingSession>;
  prepareFromSeason(educatorId: string, input: SeasonSessionInput): Promise<PersistedTrainingSession>;
  list(educatorId: string, scope?: "cycle" | "season"): Promise<PersistedTrainingSession[]>;
  currentCycle(educatorId: string): Promise<number>;
  startNextCycle(educatorId: string): Promise<number>;
  getById(educatorId: string, id: string): Promise<PersistedTrainingSession | null>;
  setAttendance(educatorId: string, id: string, updates: unknown): Promise<PersistedTrainingSession>;
  updateDetails(
    educatorId: string,
    id: string,
    input: { meetingAt?: string | null; location?: string | null; description?: string | null },
  ): Promise<PersistedTrainingSession>;
}

// Pas de constante partagée côté domaine pour les thèmes (contrairement à `ageGroups`) : on la
// duplique ici, alignée sur `DevelopmentTheme`, pour rejeter une forme invalide avant même
// d'appeler le service métier.

async function readJsonBody(request: Request): Promise<Record<string, unknown> | null> {
  try {
    const body: unknown = await request.json();
    return typeof body === "object" && body !== null ? (body as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

function isBlockShaped(value: unknown): value is TrainingSessionBlockInput {
  if (typeof value !== "object" || value === null) {
    return false;
  }
  const block = value as Record<string, unknown>;
  return typeof block.id === "string" && typeof block.activityId === "string" && typeof block.durationMinutes === "number";
}

function isAttendanceEntryShaped(value: unknown): value is AttendanceEntry {
  if (typeof value !== "object" || value === null) {
    return false;
  }
  const entry = value as Record<string, unknown>;
  return typeof entry.playerId === "string" && typeof entry.playerName === "string" && typeof entry.present === "boolean";
}

function isTrainingSessionInputShaped(value: Record<string, unknown> | null): value is Record<string, unknown> & TrainingSessionInput {
  if (!value) {
    return false;
  }
  return (
    typeof value.title === "string" &&
    typeof value.ageGroup === "string" &&
    ageGroups.includes(value.ageGroup as AgeGroup) &&
    typeof value.playerCount === "number" &&
    typeof value.theme === "string" &&
    developmentThemes.includes(value.theme as DevelopmentTheme) &&
    typeof value.intention === "string" &&
    Array.isArray(value.blocks) &&
    value.blocks.length > 0 &&
    value.blocks.every(isBlockShaped) &&
    typeof value.weekNumber === "number" &&
    Number.isInteger(value.weekNumber) &&
    value.weekNumber >= 1 &&
    value.weekNumber <= (value.guidedSeason === true ? seasonWeeks : cycleWeekCount) &&
    (value.guidedSeason === undefined || typeof value.guidedSeason === "boolean") &&
    (value.preparationSeconds === undefined || typeof value.preparationSeconds === "number") &&
    typeof value.slot === "number" &&
    Number.isInteger(value.slot) &&
    value.slot >= 0 &&
    typeof value.meetingAt === "string" &&
    !Number.isNaN(new Date(value.meetingAt).getTime()) &&
    (value.attendance === undefined || (Array.isArray(value.attendance) && value.attendance.every(isAttendanceEntryShaped)))
  );
}

export function createSaveTrainingSessionHandler(
  resolveEducator: (request: Request) => Promise<PublicEducator | null>,
  trainingSession: Pick<TrainingSessionGateway, "save">,
  log: (error: unknown) => void,
): (request: Request) => Promise<Response> {
  return async (request) => {
    const educator = await resolveEducator(request);
    if (!educator) {
      return Response.json({ error: "Authentification requise." }, { status: 401 });
    }

    const body = await readJsonBody(request);
    if (!isTrainingSessionInputShaped(body)) {
      return Response.json({ error: "La séance est incomplète." }, { status: 400 });
    }

    try {
      const session = await trainingSession.save(educator.id, body);
      return Response.json({ session }, { status: 201 });
    } catch (error) {
      if (error instanceof EducatorNotFoundError) {
        return Response.json({ error: error.message }, { status: 401 });
      }
      const databaseResponse = databaseErrorResponse(error, log);
      if (databaseResponse) {
        return databaseResponse;
      }
      if (error instanceof Error) {
        // La validation métier (durée, activité inconnue, énumération invalide) échoue avec une
        // Error générique.
        return Response.json({ error: error.message }, { status: 400 });
      }
      log(error);
      return Response.json({ error: "Une erreur est survenue." }, { status: 500 });
    }
  };
}

function isSeasonSessionInputShaped(value: Record<string, unknown> | null): value is Record<string, unknown> & SeasonSessionInput {
  return (
    value !== null &&
    typeof value.sessionNumber === "number" &&
    typeof value.seasonWeek === "number" &&
    typeof value.slot === "number" &&
    typeof value.ageGroup === "string" &&
    ageGroups.includes(value.ageGroup as AgeGroup) &&
    typeof value.playerCount === "number" &&
    typeof value.meetingAt === "string" &&
    !Number.isNaN(new Date(value.meetingAt).getTime()) &&
    typeof value.location === "string" &&
    (value.preparationSeconds === undefined || typeof value.preparationSeconds === "number") &&
    (value.durationMinutes === undefined || typeof value.durationMinutes === "number") &&
    (value.routine === undefined || typeof value.routine === "object") &&
    (value.activityIds === undefined || (Array.isArray(value.activityIds) && value.activityIds.every((id) => typeof id === "string")))
  );
}

// Prépare une séance type de la saison guidée : date, heure et lieu obligatoires.
export function createPrepareSeasonSessionHandler(
  resolveEducator: (request: Request) => Promise<PublicEducator | null>,
  trainingSession: Pick<TrainingSessionGateway, "prepareFromSeason">,
  log: (error: unknown) => void,
): (request: Request) => Promise<Response> {
  return async (request) => {
    const educator = await resolveEducator(request);
    if (!educator) {
      return Response.json({ error: "Authentification requise." }, { status: 401 });
    }
    const body = await readJsonBody(request);
    if (!isSeasonSessionInputShaped(body)) {
      return Response.json({ error: "Indique la date, l’heure et le lieu de la séance." }, { status: 400 });
    }
    try {
      return Response.json({ session: await trainingSession.prepareFromSeason(educator.id, body) }, { status: 201 });
    } catch (error) {
      if (error instanceof EducatorNotFoundError) {
        return Response.json({ error: error.message }, { status: 401 });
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
  };
}

export function createListTrainingSessionsHandler(
  resolveEducator: (request: Request) => Promise<PublicEducator | null>,
  trainingSession: Pick<TrainingSessionGateway, "list" | "currentCycle">,
): (request: Request) => Promise<Response> {
  return async (request) => {
    const educator = await resolveEducator(request);
    if (!educator) {
      return Response.json({ error: "Authentification requise." }, { status: 401 });
    }
    const scope = new URL(request.url).searchParams.get("scope") === "season" ? "season" : "cycle";
    const [sessions, cycleNumber] = await Promise.all([trainingSession.list(educator.id, scope), trainingSession.currentCycle(educator.id)]);
    return Response.json({ sessions, cycleNumber });
  };
}

export function createStartNextCycleHandler(
  resolveEducator: (request: Request) => Promise<PublicEducator | null>,
  trainingSession: Pick<TrainingSessionGateway, "startNextCycle">,
  log: (error: unknown) => void,
): (request: Request) => Promise<Response> {
  return async (request) => {
    const educator = await resolveEducator(request);
    if (!educator) {
      return Response.json({ error: "Authentification requise." }, { status: 401 });
    }
    try {
      return Response.json({ cycleNumber: await trainingSession.startNextCycle(educator.id) });
    } catch (error) {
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
  };
}

export function createGetTrainingSessionHandler(
  resolveEducator: (request: Request) => Promise<PublicEducator | null>,
  trainingSession: Pick<TrainingSessionGateway, "getById">,
  log: (error: unknown) => void = console.error,
): (request: Request, id: string) => Promise<Response> {
  return async (request, id) => {
    const educator = await resolveEducator(request);
    if (!educator) {
      return Response.json({ error: "Authentification requise." }, { status: 401 });
    }
    try {
      const session = await trainingSession.getById(educator.id, id);
      if (!session) {
        return Response.json({ error: "Séance introuvable." }, { status: 404 });
      }
      return Response.json({ session });
    } catch (error) {
      return databaseErrorResponse(error, log) ?? (log(error), Response.json({ error: "Une erreur est survenue." }, { status: 500 }));
    }
  };
}

function isNullableString(value: unknown): value is string | null {
  return value === null || typeof value === "string";
}

// Rendez-vous (date + heure), lieu et description -- même principe que
// createUpdateMatchDetailsHandler côté match : un champ absent du corps de la requête est laissé
// intact (`undefined`), une valeur `null` explicite l'efface.
export function createUpdateTrainingSessionDetailsHandler(
  resolveEducator: (request: Request) => Promise<PublicEducator | null>,
  trainingSession: Pick<TrainingSessionGateway, "updateDetails">,
  log: (error: unknown) => void,
): (request: Request, id: string) => Promise<Response> {
  return async (request, id) => {
    const educator = await resolveEducator(request);
    if (!educator) {
      return Response.json({ error: "Authentification requise." }, { status: 401 });
    }
    const body = await readJsonBody(request);
    const meetingAt = body?.meetingAt === undefined ? undefined : isNullableString(body.meetingAt) ? body.meetingAt : null;
    const location = body?.location === undefined ? undefined : isNullableString(body.location) ? body.location : null;
    const description = body?.description === undefined ? undefined : isNullableString(body.description) ? body.description : null;
    try {
      const session = await trainingSession.updateDetails(educator.id, id, { meetingAt, location, description });
      return Response.json({ session });
    } catch (error) {
      if (error instanceof TrainingSessionNotFoundError) {
        return Response.json({ error: error.message }, { status: 404 });
      }
      if (error instanceof EducatorNotFoundError) {
        return Response.json({ error: error.message }, { status: 401 });
      }
      const databaseResponse = databaseErrorResponse(error, log);
      if (databaseResponse) {
        return databaseResponse;
      }
      if (error instanceof Error) {
        return Response.json({ error: error.message }, { status: 400 });
      }
      log(error);
      return Response.json({ error: "Une erreur est survenue." }, { status: 500 });
    }
  };
}

export function createSetTrainingSessionAttendanceHandler(
  resolveEducator: (request: Request) => Promise<PublicEducator | null>,
  gateway: Pick<TrainingSessionGateway, "setAttendance">,
  log: (error: unknown) => void,
): (request: Request, id: string) => Promise<Response> {
  return createSetAttendanceHandler({
    resolveEducator,
    setAttendance: (educatorId, id, updates) => gateway.setAttendance(educatorId, id, updates),
    isNotFound: (error) => error instanceof TrainingSessionNotFoundError,
    key: "session",
    log,
  });
}

export async function createTrainingSessionGateway(): Promise<{
  gateway: TrainingSessionGateway;
  disconnect: () => Promise<void>;
}> {
  const {
    sharedDatabaseClient,
    TrainingSessionService,
    PrismaEducatorRepository,
    PrismaPersonalExerciseRepository,
    PrismaPlayerRepository,
    PrismaTrainingSessionRepository,
  } = await import("@evolyfoot/database");
  const database = sharedDatabaseClient(process.env.DATABASE_URL ?? "");
  const service = new TrainingSessionService(
    new PrismaEducatorRepository(database.prisma),
    new PrismaTrainingSessionRepository(database.prisma),
    new PrismaPersonalExerciseRepository(database.prisma),
    new PrismaPlayerRepository(database.prisma),
  );

  const toSummary = (session: Awaited<ReturnType<typeof service.save>>): PersistedTrainingSession => ({
    id: session.id,
    title: session.title,
    ageGroup: session.ageGroup,
    playerCount: session.playerCount,
    theme: session.theme,
    intention: session.intention,
    blocks: session.blocks,
    weekNumber: session.weekNumber,
    slot: session.slot,
    meetingAt: session.meetingAt ? session.meetingAt.toISOString() : null,
    location: session.location,
    description: session.description,
    cycleNumber: session.cycleNumber,
    ...(session.attendance ? { attendance: session.attendance } : {}),
    convokedAt: session.convokedAt ? session.convokedAt.toISOString() : null,
    cancelledAt: session.cancelledAt ? session.cancelledAt.toISOString() : null,
    cancellationNote: session.cancellationNote ?? null,
    createdAt: session.createdAt.toISOString(),
  });

  return {
    gateway: {
      async save(educatorId, input) {
        return toSummary(await service.save(educatorId, { ...input, meetingAt: new Date(input.meetingAt) }));
      },
      async prepareFromSeason(educatorId, input) {
        return toSummary(await service.prepareFromSeason(educatorId, { ...input, meetingAt: new Date(input.meetingAt) }));
      },
      async list(educatorId, scope = "cycle") {
        return (await (scope === "season" ? service.listSeason(educatorId) : service.list(educatorId))).map(toSummary);
      },
      currentCycle: (educatorId) => service.currentCycle(educatorId),
      startNextCycle: (educatorId) => service.startNextCycle(educatorId),
      async getById(educatorId, id) {
        const session = await service.getById(educatorId, id);
        return session ? toSummary(session) : null;
      },
      async setAttendance(educatorId, id, updates) {
        return toSummary(await service.setAttendance(educatorId, id, updates));
      },
      async updateDetails(educatorId, id, input) {
        return toSummary(
          await service.updateDetails(educatorId, id, {
            ...(input.meetingAt !== undefined ? { meetingAt: input.meetingAt ? new Date(input.meetingAt) : null } : {}),
            ...(input.location !== undefined ? { location: input.location } : {}),
            ...(input.description !== undefined ? { description: input.description } : {}),
          }),
        );
      },
    },
    disconnect: database.disconnect,
  };
}
