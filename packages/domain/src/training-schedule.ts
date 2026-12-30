import { isSessionDuration, isSessionRoutine, routineFocusLabels, sessionDurationError, type SessionRoutine } from "./session-routine";
import { sortTrainingDays, type TrainingDay } from "./team";

// Créneau récurrent d'un jour d'entraînement, défini à la création de la saison : chaque séance
// préparée ce jour-là reprend cette heure et ce lieu par défaut (ex. lundi 12:00 à Aix, mercredi
// 16:00 à Marseille).
export interface TrainingSlotSchedule {
  readonly day: TrainingDay;
  readonly time: string;
  readonly location: string;
  // Durée des séances de ce jour ; absente : celle de la séance type (75 minutes).
  readonly durationMinutes?: number;
  // Motricité ou coordination en début de séance ; `null` : aucune.
  readonly routine?: SessionRoutine | null;
}

const days: readonly TrainingDay[] = ["Lundi", "Mardi", "Mercredi", "Jeudi", "Vendredi"];
const timePattern = /^([01]\d|2[0-3]):[0-5]\d$/;
export const defaultTrainingTime = "18:00";

// Créneaux reçus d'un formulaire : un par jour au plus, heure au format HH:MM, lieu facultatif
// (128 caractères au plus). `undefined` = champ absent.
export function parseTrainingSchedule(value: unknown): TrainingSlotSchedule[] | undefined {
  if (value === undefined) return undefined;
  if (!Array.isArray(value)) throw new Error("Créneaux invalides.");
  const seen = new Set<TrainingDay>();
  return value.map((entry) => {
    const day = (entry as { day?: unknown })?.day;
    const time = (entry as { time?: unknown })?.time;
    const location = (entry as { location?: unknown })?.location;
    if (typeof day !== "string" || !days.includes(day as TrainingDay) || seen.has(day as TrainingDay)) {
      throw new Error("Jour d’entraînement invalide.");
    }
    if (typeof time !== "string" || !timePattern.test(time)) {
      throw new Error(`Heure invalide pour le ${day.toLowerCase()} (format 18:00).`);
    }
    if (location !== undefined && location !== null && (typeof location !== "string" || location.length > 128)) {
      throw new Error(`Lieu invalide pour le ${day.toLowerCase()}.`);
    }
    const { durationMinutes, routine } = entry as { durationMinutes?: unknown; routine?: unknown };
    if (durationMinutes !== undefined && !isSessionDuration(durationMinutes)) {
      throw new Error(sessionDurationError);
    }
    if (routine !== undefined && routine !== null && !isSessionRoutine(routine)) {
      throw new Error(`Routine invalide pour le ${day.toLowerCase()}.`);
    }
    seen.add(day as TrainingDay);
    return {
      day: day as TrainingDay,
      time,
      location: typeof location === "string" ? location.trim() : "",
      ...(durationMinutes !== undefined ? { durationMinutes } : {}),
      ...(routine !== undefined ? { routine: routine === null ? null : { focus: routine.focus, minutes: routine.minutes } } : {}),
    };
  });
}

// Heure et lieu du créneau `slot` (index dans les jours d'entraînement triés, comme seasonSlotDate).
export function scheduleForSlot(
  schedule: readonly TrainingSlotSchedule[] | null | undefined,
  trainingDays: readonly TrainingDay[],
  slot: number,
): { time: string; location: string } {
  const sorted = sortTrainingDays(trainingDays);
  const day = sorted[slot] ?? sorted[sorted.length - 1];
  const entry = schedule?.find((candidate) => candidate.day === day);
  return { time: entry?.time ?? defaultTrainingTime, location: entry?.location ?? "" };
}

// Une version de l'appli qui ne connaît pas encore la durée et la routine ne les envoie pas : on garde le réglage en place.
export function keepScheduleSettings(next: readonly TrainingSlotSchedule[], previous: readonly TrainingSlotSchedule[]): TrainingSlotSchedule[] {
  return next.map((entry) => {
    const before = previous.find((candidate) => candidate.day === entry.day);
    const durationMinutes = entry.durationMinutes ?? before?.durationMinutes;
    const routine = entry.routine !== undefined ? entry.routine : before?.routine;
    return { ...entry, ...(durationMinutes !== undefined ? { durationMinutes } : {}), ...(routine !== undefined ? { routine } : {}) };
  });
}

// Réglage d'un créneau en une ligne : « 90 min · Coordination 10 min ».
export function scheduleSettingsLabel(entry: TrainingSlotSchedule): string {
  return [
    entry.durationMinutes ? `${entry.durationMinutes} min` : null,
    entry.routine
      ? `${entry.routine.focus === "both" ? "Motricité et coordination" : routineFocusLabels[entry.routine.focus]} ${entry.routine.minutes} min`
      : null,
  ]
    .filter(Boolean)
    .join(" · ");
}
