// Heures de début et de fin d'un match, d'un tournoi ou d'un plateau, saisies en heure du club
// ("14:30", sans fuseau) : un horaire se pense toujours à l'heure locale du terrain, et une simple
// chaîne évite tout glissement de fuseau entre navigateur, applis et serveur. Le jour reste porté
// par le champ `date` de chaque événement.

const timeOfDayPattern = /^([01]\d|2[0-3]):[0-5]\d$/;

// "9:05" ou "09:05" → "09:05" ; `null` si la valeur n'est pas une heure valide.
export function normalizeTimeOfDay(value: string): string | null {
  const trimmed = value.trim();
  const padded = /^\d:\d\d$/.test(trimmed) ? `0${trimmed}` : trimmed;
  return timeOfDayPattern.test(padded) ? padded : null;
}

export interface EventTimeErrors {
  startTime?: string;
  endTime?: string;
}

// Contrôle commun aux trois événements. `required` : exigées à la création depuis les applis et le
// site ; une fiche plus ancienne (ou créée par une version d'appli antérieure) peut ne pas en avoir.
export function validateEventTimes(startTime: string | null, endTime: string | null, required = false): EventTimeErrors {
  const errors: EventTimeErrors = {};
  if (startTime === null) {
    if (required) errors.startTime = "Indique l’heure de début.";
  } else if (normalizeTimeOfDay(startTime) === null) {
    errors.startTime = "Heure de début invalide.";
  }
  if (endTime === null) {
    if (required) errors.endTime = "Indique l’heure de fin.";
  } else if (normalizeTimeOfDay(endTime) === null) {
    errors.endTime = "Heure de fin invalide.";
  }
  if (!errors.startTime && !errors.endTime && startTime !== null && endTime !== null && normalizeTimeOfDay(endTime)! <= normalizeTimeOfDay(startTime)!) {
    errors.endTime = "L’heure de fin doit suivre l’heure de début.";
  }
  return errors;
}

// "14:00 – 17:30", "dès 14:00" ou "jusqu’à 17:30" ; `null` sans aucune heure.
export function eventTimeRangeLabel(startTime: string | null, endTime: string | null): string | null {
  if (startTime && endTime) return `${startTime} – ${endTime}`;
  if (startTime) return `dès ${startTime}`;
  if (endTime) return `jusqu’à ${endTime}`;
  return null;
}

// Rendez-vous avant le début (match, tournoi ou plateau) : choix proposés aux coachs, en minutes.
export const meetingOffsetChoices = [15, 30, 45, 60, 90, 120] as const;
export const meetingOffsetMaxMinutes = 240;

// 15 → "15 min", 60 → "1 h", 90 → "1 h 30".
export function meetingOffsetLabel(minutes: number): string {
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  if (hours === 0) return `${rest} min`;
  return rest === 0 ? `${hours} h` : `${hours} h ${String(rest).padStart(2, "0")}`;
}

// Heure du rendez-vous : `minutes` avant `time` ("09:00", 60 → "08:00") ; `null` sans heure de
// début, sans rendez-vous, ou si le rendez-vous tomberait la veille.
export function timeBefore(time: string | null, minutes: number | null): string | null {
  const normalized = time ? normalizeTimeOfDay(time) : null;
  if (!normalized || minutes === null || minutes <= 0) return null;
  const [hours, mins] = normalized.split(":").map(Number) as [number, number];
  const total = hours * 60 + mins - minutes;
  if (total < 0) return null;
  return `${String(Math.floor(total / 60)).padStart(2, "0")}:${String(total % 60).padStart(2, "0")}`;
}
