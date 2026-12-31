import { EducatorNotFoundError, PlayerEvaluationNotFoundError, PlayerNotFoundError, ValidationError } from "@evolyfoot/database";
import { isVisionTests, playerEvaluationAspects } from "@evolyfoot/domain";
import type { PlayerEvaluationScores, VisionTests } from "@evolyfoot/domain";
import type { PublicEducator } from "./auth";
import { databaseErrorResponse } from "./api-errors";
import { evaluationForClient, scoresFromClient } from "./evaluation-scale";

export interface PlayerEvaluationSummary {
  id: string;
  playerId: string;
  scores: PlayerEvaluationScores;
  source: "coach" | "player";
  visionTests: VisionTests;
  createdAt: string;
}

export interface PlayerEvaluationGateway {
  list(educatorId: string): Promise<PlayerEvaluationSummary[]>;
  listByPlayer(educatorId: string, playerId: string): Promise<PlayerEvaluationSummary[]>;
  add(educatorId: string, playerId: string, scores: PlayerEvaluationScores, visionTests?: VisionTests): Promise<PlayerEvaluationSummary>;
  update(
    educatorId: string,
    evaluationId: string,
    input: { scores?: PlayerEvaluationScores; visionTests?: VisionTests; date?: string },
  ): Promise<PlayerEvaluationSummary>;
  remove(educatorId: string, evaluationId: string): Promise<void>;
}

async function readJsonBody(request: Request): Promise<Record<string, unknown> | null> {
  try {
    const body: unknown = await request.json();
    return typeof body === "object" && body !== null ? (body as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

function isScoresShaped(value: unknown): value is PlayerEvaluationScores {
  if (typeof value !== "object" || value === null) {
    return false;
  }
  const record = value as Record<string, unknown>;
  // Une application pas encore mise à jour n'envoie pas l'agilité.
  return playerEvaluationAspects.every((aspect) => typeof record[aspect] === "number" || (aspect === "agilite" && record[aspect] === undefined));
}

function visionTestsOf(body: Record<string, unknown> | null): VisionTests | undefined {
  return isVisionTests(body?.visionTests) ? body.visionTests : undefined;
}

function errorResponse(error: unknown, log: (error: unknown) => void): Response {
  if (error instanceof EducatorNotFoundError) {
    return Response.json({ error: error.message }, { status: 401 });
  }
  if (error instanceof PlayerNotFoundError || error instanceof PlayerEvaluationNotFoundError) {
    return Response.json({ error: error.message }, { status: 404 });
  }
  const databaseResponse = databaseErrorResponse(error, log);
  if (databaseResponse) {
    return databaseResponse;
  }
  if (error instanceof ValidationError || error instanceof Error) {
    return Response.json({ error: error.message }, { status: 400 });
  }
  log(error);
  return Response.json({ error: "Une erreur est survenue." }, { status: 500 });
}

export function createListPlayerEvaluationsHandler(
  resolveEducator: (request: Request) => Promise<PublicEducator | null>,
  evaluations: Pick<PlayerEvaluationGateway, "list" | "listByPlayer">,
  log: (error: unknown) => void,
): (request: Request) => Promise<Response> {
  return async (request) => {
    const educator = await resolveEducator(request);
    if (!educator) {
      return Response.json({ error: "Authentification requise." }, { status: 401 });
    }
    const playerId = new URL(request.url).searchParams.get("playerId");
    try {
      const list = playerId ? await evaluations.listByPlayer(educator.id, playerId) : await evaluations.list(educator.id);
      return Response.json({ evaluations: list.map((evaluation) => evaluationForClient(request, evaluation)) });
    } catch (error) {
      return errorResponse(error, log);
    }
  };
}

export function createAddPlayerEvaluationHandler(
  resolveEducator: (request: Request) => Promise<PublicEducator | null>,
  evaluations: Pick<PlayerEvaluationGateway, "add">,
  log: (error: unknown) => void,
): (request: Request) => Promise<Response> {
  return async (request) => {
    const educator = await resolveEducator(request);
    if (!educator) {
      return Response.json({ error: "Authentification requise." }, { status: 401 });
    }

    const body = await readJsonBody(request);
    const playerId = typeof body?.playerId === "string" ? body.playerId : null;
    if (!playerId || !isScoresShaped(body?.scores)) {
      return Response.json({ error: "L’évaluation est incomplète." }, { status: 400 });
    }

    try {
      const evaluation = await evaluations.add(educator.id, playerId, scoresFromClient(request, body.scores), visionTestsOf(body));
      return Response.json({ evaluation: evaluationForClient(request, evaluation) }, { status: 201 });
    } catch (error) {
      return errorResponse(error, log);
    }
  };
}

export function createUpdatePlayerEvaluationHandler(
  resolveEducator: (request: Request) => Promise<PublicEducator | null>,
  evaluations: Pick<PlayerEvaluationGateway, "update">,
  log: (error: unknown) => void,
): (request: Request, evaluationId: string) => Promise<Response> {
  return async (request, evaluationId) => {
    const educator = await resolveEducator(request);
    if (!educator) {
      return Response.json({ error: "Authentification requise." }, { status: 401 });
    }

    const body = await readJsonBody(request);
    const scores = body?.scores === undefined ? undefined : isScoresShaped(body.scores) ? body.scores : null;
    const date = body?.date === undefined ? undefined : typeof body.date === "string" ? body.date : null;
    if (scores === null || date === null || (scores === undefined && date === undefined)) {
      return Response.json({ error: "Rien à modifier." }, { status: 400 });
    }

    try {
      const evaluation = await evaluations.update(educator.id, evaluationId, {
        scores: scores && scoresFromClient(request, scores),
        visionTests: visionTestsOf(body),
        date,
      });
      return Response.json({ evaluation: evaluationForClient(request, evaluation) });
    } catch (error) {
      return errorResponse(error, log);
    }
  };
}

export function createRemovePlayerEvaluationHandler(
  resolveEducator: (request: Request) => Promise<PublicEducator | null>,
  evaluations: Pick<PlayerEvaluationGateway, "remove">,
  log: (error: unknown) => void,
): (request: Request, evaluationId: string) => Promise<Response> {
  return async (request, evaluationId) => {
    const educator = await resolveEducator(request);
    if (!educator) {
      return Response.json({ error: "Authentification requise." }, { status: 401 });
    }
    try {
      await evaluations.remove(educator.id, evaluationId);
      return Response.json({ status: "ok" });
    } catch (error) {
      return errorResponse(error, log);
    }
  };
}

export async function createPlayerEvaluationGateway(): Promise<{
  gateway: PlayerEvaluationGateway;
  disconnect: () => Promise<void>;
}> {
  const { sharedDatabaseClient, PlayerEvaluationService, PrismaEducatorRepository, PrismaPlayerEvaluationRepository, PrismaPlayerRepository } =
    await import("@evolyfoot/database");
  const { notificationServiceFor } = await import("./notifications");
  const database = sharedDatabaseClient(process.env.DATABASE_URL ?? "");
  const service = new PlayerEvaluationService(
    new PrismaEducatorRepository(database.prisma),
    new PrismaPlayerRepository(database.prisma),
    new PrismaPlayerEvaluationRepository(database.prisma),
  );

  function toSummary(evaluation: Awaited<ReturnType<typeof service.add>>): PlayerEvaluationSummary {
    return {
      id: evaluation.id,
      playerId: evaluation.playerId,
      scores: evaluation.scores,
      source: evaluation.source,
      visionTests: evaluation.visionTests,
      createdAt: evaluation.createdAt.toISOString(),
    };
  }

  return {
    gateway: {
      async list(educatorId) {
        return (await service.list(educatorId)).map(toSummary);
      },
      async listByPlayer(educatorId, playerId) {
        return (await service.listByPlayer(educatorId, playerId)).map(toSummary);
      },
      async add(educatorId, playerId, scores, visionTests) {
        const evaluation = toSummary(await service.add(educatorId, playerId, scores, visionTests));
        await notificationServiceFor(database)
          .then((notifications) => notifications.onEvaluation(playerId))
          .catch(console.error);
        return evaluation;
      },
      async update(educatorId, evaluationId, input) {
        return toSummary(
          await service.update(educatorId, evaluationId, {
            scores: input.scores,
            visionTests: input.visionTests,
            date: input.date === undefined ? undefined : new Date(input.date),
          }),
        );
      },
      remove(educatorId, evaluationId) {
        return service.remove(educatorId, evaluationId);
      },
    },
    disconnect: database.disconnect,
  };
}
