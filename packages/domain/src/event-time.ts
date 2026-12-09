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
