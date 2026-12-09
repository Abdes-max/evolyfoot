import { meetingOffsetMaxMinutes, normalizeTimeOfDay, validateEventTimes } from "@evolyfoot/domain";
import { ValidationError } from "./errors";

// Heures de début et de fin d'un tournoi ou d'un plateau (voir event-time.ts côté domaine).
// Facultatives côté serveur : une version d'appli antérieure ne les envoie pas ; les formulaires de
// création les exigent. `undefined` = champ absent de la requête (laissé tel quel), `null` ou ""
// = heure retirée.
export interface CompetitionTimesInput {
  startTime?: string | null;
  endTime?: string | null;
  // Rendez-vous des joueurs, en minutes avant le début (`null` ou 0 = aucun).
  meetingOffsetMinutes?: number | null;
}

function blankToNull(value: string | null | undefined): string | null | undefined {
  return value === undefined ? undefined : value === null || !value.trim() ? null : value;
}

// Contrôle les heures après modification (celles reçues, sinon celles déjà enregistrées) et rend
// seulement les champs reçus, normalisés ("9:00" → "09:00").
export function readCompetitionTimes(
  input: CompetitionTimesInput,
  existing: { startTime: string | null; endTime: string | null } = { startTime: null, endTime: null },
): { startTime?: string | null; endTime?: string | null; meetingOffsetMinutes?: number | null } {
  const startTime = blankToNull(input.startTime);
  const endTime = blankToNull(input.endTime);
  const errors = validateEventTimes(startTime === undefined ? existing.startTime : startTime, endTime === undefined ? existing.endTime : endTime);
  const message = errors.startTime ?? errors.endTime;
  if (message) {
    throw new ValidationError(message);
  }
  const offset = input.meetingOffsetMinutes;
  if (offset !== undefined && offset !== null && (!Number.isInteger(offset) || offset < 0 || offset > meetingOffsetMaxMinutes)) {
    throw new ValidationError("Rendez-vous invalide.");
  }
  return {
    ...(offset !== undefined ? { meetingOffsetMinutes: offset ? offset : null } : {}),
    ...(startTime !== undefined ? { startTime: startTime && normalizeTimeOfDay(startTime) } : {}),
    ...(endTime !== undefined ? { endTime: endTime && normalizeTimeOfDay(endTime) } : {}),
  };
}
