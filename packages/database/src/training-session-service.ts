import {
  ageGroups,
  canValidateSession,
  developmentThemes,
  findTrainingActivity,
  guidedSeasonCycle,
  isPersonalActivityId,
  personalExerciseToActivity,
  programBandOf,
  programBandOfSession,
  isSessionDuration,
  isSessionRoutine,
  programSessionPlan,
  seasonSessionBlocks,
  sessionDurationError,
  seasonWeekCount,
} from "@evolyfoot/domain";
import type { AgeGroup, AttendanceEntry, DevelopmentTheme, SessionRoutine, TrainingBlock, TrainingSession } from "@evolyfoot/domain";
import { EducatorNotFoundError, TrainingSessionNotFoundError, ValidationError } from "./errors";
import { correctAttendance } from "./attendance-correction";
import type { EducatorRepository, PersistedTrainingSession, PersonalExerciseRepository, PlayerRepository, TrainingSessionRepository } from "./repositories";

// Cycle du plan de progression : 4 semaines (voir buildDevelopmentPlan côté domaine).
export const trainingCycleWeekCount = 4;

// Champ libre facultatif (lieu, description) : une chaîne vide, absente ou déjà nulle devient
// `null` -- même principe que MatchService.normalizeOptionalText, dupliqué ici plutôt que partagé
// entre services (voir la duplication assumée de `developmentThemes` ci-dessous).
function normalizeOptionalText(value: string | null | undefined): string | null {
  if (!value) {
    return null;
  }
  const trimmed = value.trim();
  return trimmed ? trimmed : null;
}

export interface TrainingSessionInput {
  title: string;
  ageGroup: AgeGroup;
  playerCount: number;
  theme: DevelopmentTheme;
  intention: string;
  blocks: ReadonlyArray<{ id: string; activityId: string; durationMinutes: number }>;
  weekNumber: number;
  slot: number;
  // Rendez-vous (date + heure) -- obligatoire : une séance se génère désormais avec une vraie
  // date dès le départ, plutôt que de la laisser vide jusqu'à un passage ultérieur par le
  // formulaire "Détails" (voir updateDetails ci-dessous, toujours disponible pour la corriger).
  meetingAt: Date;
  attendance?: ReadonlyArray<AttendanceEntry>;
  // Séance de la saison guidée : semaine de saison (1 à 36) et cycle réservé (guidedSeasonCycle).
  guidedSeason?: boolean;
  // Durée de préparation mesurée par l'écran, ignorée si elle n'est pas plausible.
  preparationSeconds?: number;
}

function plausibleSeconds(seconds: number | undefined): number | undefined {
  return seconds !== undefined && Number.isInteger(seconds) && seconds >= 0 && seconds <= 86_400 ? seconds : undefined;
}

// Pas de constante partagée côté domaine pour les thèmes (contrairement à `ageGroups`) : on la
// duplique ici, alignée sur `DevelopmentTheme` et sur les mappers Prisma, pour rejeter une valeur
// invalide en 400 avant qu'elle n'atteigne la conversion vers l'enum Postgres.

export class TrainingSessionService {
  constructor(
    private readonly educatorRepository: EducatorRepository,
    private readonly trainingSessionRepository: TrainingSessionRepository,
    private readonly personalExerciseRepository?: PersonalExerciseRepository,
    // Effectif, pour valider les présences (voir setAttendance).
    private readonly playerRepository?: Pick<PlayerRepository, "listByEducator">,
  ) {}

  // Le cycle en cours : c'est lui que lisent le plan, les séances et le calendrier.
  async list(educatorId: string): Promise<PersistedTrainingSession[]> {
    const [cycle, sessions] = await Promise.all([
      this.trainingSessionRepository.currentCycle(educatorId),
      this.trainingSessionRepository.listByEducator(educatorId),
    ]);
    return sessions.filter((session) => session.cycleNumber === cycle);
  }

  // Toutes les séances, cycles précédents compris, pour la vue saison.
  async listSeason(educatorId: string): Promise<PersistedTrainingSession[]> {
    return this.trainingSessionRepository.listByEducator(educatorId);
  }

  async currentCycle(educatorId: string): Promise<number> {
    return this.trainingSessionRepository.currentCycle(educatorId);
  }

  async startNextCycle(educatorId: string): Promise<number> {
    if ((await this.list(educatorId)).length === 0) {
      throw new ValidationError("Prépare au moins une séance avant de passer au cycle suivant.");
    }
    return this.trainingSessionRepository.advanceCycle(educatorId);
  }

  async getById(educatorId: string, id: string): Promise<PersistedTrainingSession | null> {
    return this.trainingSessionRepository.findById(id, educatorId);
  }

  async save(educatorId: string, input: TrainingSessionInput): Promise<PersistedTrainingSession> {
    if (!ageGroups.includes(input.ageGroup)) {
      throw new ValidationError("Choisis une catégorie U10 à U13.");
    }
    if (!developmentThemes.includes(input.theme)) {
      throw new ValidationError("Le thème de la séance est invalide.");
    }
    const weekCount = input.guidedSeason ? seasonWeekCount : trainingCycleWeekCount;
    if (!Number.isInteger(input.weekNumber) || input.weekNumber < 1 || input.weekNumber > weekCount) {
      throw new ValidationError(
        input.guidedSeason ? "La semaine de la saison doit être comprise entre 1 et 36." : "La semaine du cycle doit être comprise entre 1 et 4.",
      );
    }
    if (!Number.isInteger(input.slot) || input.slot < 0) {
      throw new ValidationError("Le créneau de la séance est invalide.");
    }
    if (!(input.meetingAt instanceof Date) || Number.isNaN(input.meetingAt.getTime())) {
      throw new ValidationError("Indique la date et l’heure de la séance.");
    }

    // Reconstruit la séance complète (activités résolues depuis le catalogue du domaine, pas
    // fournies par le client) pour réutiliser canValidateSession telle quelle plutôt que de
    // dupliquer la règle de durée ici.
    // Un exercice personnel n'est accepté que s'il appartient à cet éducateur.
    const usesPersonalExercise = input.blocks.some((block) => isPersonalActivityId(block.activityId));
    const personalActivities = usesPersonalExercise
      ? ((await this.personalExerciseRepository?.listByEducator(educatorId)) ?? []).map(personalExerciseToActivity)
      : [];
    const blocks: TrainingBlock[] = input.blocks.map((block) => {
      const activity = findTrainingActivity(block.activityId) ?? personalActivities.find((candidate) => candidate.id === block.activityId);
      if (!activity) {
        throw new ValidationError(`Activité inconnue : ${block.activityId}.`);
      }
      return { id: block.id, activity, durationMinutes: block.durationMinutes };
    });

    const session: TrainingSession = {
      id: "pending",
      title: input.title,
      ageGroup: input.ageGroup,
      playerCount: input.playerCount,
      theme: input.theme,
      intention: input.intention,
      blocks,
    };

    if (!canValidateSession(session)) {
      throw new ValidationError(sessionDurationError);
    }

    if (!(await this.educatorRepository.existsById(educatorId))) {
      throw new EducatorNotFoundError();
    }

    return this.trainingSessionRepository.create(educatorId, {
      title: input.title,
      ageGroup: input.ageGroup,
      playerCount: input.playerCount,
      theme: input.theme,
      intention: input.intention,
      blocks: input.blocks.map((block) => ({
        id: block.id,
        activityId: block.activityId,
        durationMinutes: block.durationMinutes,
      })),
      cycleNumber: input.guidedSeason ? guidedSeasonCycle : await this.trainingSessionRepository.currentCycle(educatorId),
      weekNumber: input.weekNumber,
      slot: input.slot,
      meetingAt: input.meetingAt,
      ...(input.attendance ? { attendance: input.attendance } : {}),
      preparationSeconds: plausibleSeconds(input.preparationSeconds),
    });
  }

  // Séance type de la saison guidée, préparée pour un créneau (semaine de saison + rang) avec son
  // rendez-vous et son lieu, tous deux obligatoires. Préparer à nouveau le même créneau remplace
  // la séance (même upsert que `save`).
  async prepareFromSeason(
    educatorId: string,
    input: {
      sessionNumber: number;
      seasonWeek: number;
      slot: number;
      ageGroup: AgeGroup;
      playerCount: number;
      meetingAt: Date;
      location: string;
      preparationSeconds?: number;
      // Exercices choisis par le coach à la place de ceux du programme, un par situation (même ordre, mêmes durées).
      activityIds?: readonly string[];
      // Durée totale et routine de début de séance ; absentes : la séance type telle quelle.
      durationMinutes?: number;
      routine?: SessionRoutine | null;
    },
  ): Promise<PersistedTrainingSession> {
    const plan = programSessionPlan(input.sessionNumber);
    if (!plan) {
      throw new ValidationError("Séance de la saison inconnue.");
    }
    if (!Number.isInteger(input.seasonWeek) || input.seasonWeek < 1 || input.seasonWeek > seasonWeekCount) {
      throw new ValidationError("La semaine de la saison doit être comprise entre 1 et 36.");
    }
    if (!Number.isInteger(input.slot) || input.slot < 0 || input.slot > 3) {
      throw new ValidationError("Le créneau de la séance est invalide.");
    }
    if (!ageGroups.includes(input.ageGroup)) {
      throw new ValidationError("Choisis une catégorie U10 à U13.");
    }
    if (programBandOfSession(input.sessionNumber) !== programBandOf(input.ageGroup)) {
      throw new ValidationError("Cette séance type ne correspond pas à la catégorie de l’équipe.");
    }
    if (!(input.meetingAt instanceof Date) || Number.isNaN(input.meetingAt.getTime())) {
      throw new ValidationError("Indique la date et l’heure de la séance.");
    }
    const location = normalizeOptionalText(input.location);
    if (!location) {
      throw new ValidationError("Indique le lieu de la séance.");
    }
    if (input.activityIds !== undefined) {
      if (input.activityIds.length !== plan.blocks.length) {
        throw new ValidationError("Les exercices choisis ne correspondent pas aux situations de la séance.");
      }
      if (input.activityIds.some((id) => typeof id !== "string" || !findTrainingActivity(id))) {
        throw new ValidationError("Un exercice choisi est inconnu.");
      }
    }
    if (input.durationMinutes !== undefined && !isSessionDuration(input.durationMinutes)) {
      throw new ValidationError(sessionDurationError);
    }
    if (input.routine !== undefined && input.routine !== null && !isSessionRoutine(input.routine)) {
      throw new ValidationError("La routine choisie est invalide.");
    }
    const blocks = seasonSessionBlocks({
      sessionNumber: input.sessionNumber,
      week: input.seasonWeek,
      slot: input.slot,
      activityIds: input.activityIds,
      durationMinutes: input.durationMinutes,
      routine: input.routine,
    });
    if (!(await this.educatorRepository.existsById(educatorId))) {
      throw new EducatorNotFoundError();
    }
    return this.trainingSessionRepository.create(educatorId, {
      title: plan.title,
      ageGroup: input.ageGroup,
      playerCount: input.playerCount,
      theme: plan.theme,
      intention: plan.intention,
      blocks: blocks.map(({ activityId, durationMinutes }, index) => ({
        id: `saison-${input.seasonWeek}-${input.slot}-${index + 1}`,
        activityId,
        durationMinutes,
      })),
      cycleNumber: guidedSeasonCycle,
      weekNumber: input.seasonWeek,
      slot: input.slot,
      meetingAt: input.meetingAt,
      location,
      preparationSeconds: plausibleSeconds(input.preparationSeconds),
    });
  }

  // Présences validées ou corrigées par l’éducateur une fois la séance passée (présent, en retard,
  // absent) : une séance est terminée quand son rendez-vous est passé.
  async setAttendance(educatorId: string, sessionId: string, updates: unknown, now: Date = new Date()): Promise<PersistedTrainingSession> {
    const existing = await this.trainingSessionRepository.findById(sessionId, educatorId);
    if (!existing) {
      throw new TrainingSessionNotFoundError();
    }
    if (existing.cancelledAt) {
      throw new ValidationError("Cette séance est annulée : rétablis-la d’abord.");
    }
    if (!existing.meetingAt || existing.meetingAt > now) {
      throw new ValidationError("Les présences se valident une fois la séance passée.");
    }
    const attendance = await correctAttendance({
      playerRepository: this.playerRepository,
      educatorId,
      selectedPlayerIds: undefined,
      existing: existing.attendance,
      updates,
    });
    return this.trainingSessionRepository.update(sessionId, educatorId, { attendance });
  }

  // Rendez-vous (date + heure), lieu précis et description -- modifiables indépendamment du
  // contenu pédagogique de la séance, même principe que MatchService.updateDetails.
  async updateDetails(
    educatorId: string,
    sessionId: string,
    input: { meetingAt?: Date | null; location?: string | null; description?: string | null },
  ): Promise<PersistedTrainingSession> {
    const existing = await this.trainingSessionRepository.findById(sessionId, educatorId);
    if (!existing) {
      throw new TrainingSessionNotFoundError();
    }
    return this.trainingSessionRepository.update(sessionId, educatorId, {
      ...(input.meetingAt !== undefined ? { meetingAt: input.meetingAt } : {}),
      ...(input.location !== undefined ? { location: normalizeOptionalText(input.location) } : {}),
      ...(input.description !== undefined ? { description: normalizeOptionalText(input.description) } : {}),
    });
  }
}
