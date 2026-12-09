import { eventTimeRangeLabel } from "@evolyfoot/domain";
import type { AttendanceEntry, CompetitionGame, CompetitionLineup } from "@evolyfoot/domain";

// Tournois et plateaux : même API REST côté web (competitions-panel.tsx), seules les clés de la
// réponse JSON changent.
export type CompetitionKind = "tournament" | "plateau";

export interface Competition {
  id: string;
  name: string;
  dateLabel: string;
  date: string | null;
  // Heures de début et de fin ("09:00"), absentes pour une fiche plus ancienne.
  startTime?: string | null;
  endTime?: string | null;
  // Rendez-vous des joueurs, en minutes avant le début (`null` = aucun).
  meetingOffsetMinutes?: number | null;
  location: string | null;
  description: string | null;
  result: string | null;
  // Joueurs concernés (`null` = tout l'effectif), convocation et réponses.
  selectedPlayerIds?: string[] | null;
  convokedAt?: string | null;
  attendance?: AttendanceEntry[];
  // Rencontres saisies : équipe rencontrée, score, buteurs et passeurs.
  games?: CompetitionGame[];
  // Composition de la journée (format, formation, titulaires, capitaine, banc).
  lineup?: CompetitionLineup | null;
  // Date où le coach l'a marqué terminé, `null` ou absent tant qu'il est en cours.
  finishedAt?: string | null;
  // Annulé par le coach (ISO) et la raison communiquée aux joueurs.
  cancelledAt?: string | null;
  cancellationNote?: string | null;
}

export const competitionKinds: Record<CompetitionKind, { endpoint: string; listKey: string; itemKey: string; title: string; singular: string }> = {
  tournament: { endpoint: "/api/tournaments", listKey: "tournaments", itemKey: "tournament", title: "Tournois", singular: "tournoi" },
  plateau: { endpoint: "/api/plateaux", listKey: "plateaux", itemKey: "plateau", title: "Plateaux", singular: "plateau" },
};

export function isCompetitionKind(value: unknown): value is CompetitionKind {
  return value === "tournament" || value === "plateau";
}

// "Samedi 12 septembre", comme frenchDateLabel côté web. La date ne porte que le jour : lue en UTC
// pour ne pas glisser d'un jour selon le fuseau.
export function competitionDateLabel(iso: string): string {
  return new Date(iso)
    .toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" })
    .replace(/^\p{L}/u, (letter) => letter.toUpperCase());
}

// Passé : marqué terminé par le coach, ou date dépassée.
export function isPastCompetition(competition: Pick<Competition, "date" | "finishedAt">, now = new Date()): boolean {
  if (competition.finishedAt) {
    return true;
  }
  return competition.date ? new Date(competition.date).getTime() < now.getTime() : false;
}

// Les plus proches d'abord, sans date à la fin -- même ordre que sortChronologically côté web.
export function sortCompetitions<T extends Pick<Competition, "date">>(items: readonly T[]): T[] {
  return [...items].sort((a, b) => {
    if (!a.date || !b.date) {
      return a.date ? -1 : b.date ? 1 : 0;
    }
    return new Date(a.date).getTime() - new Date(b.date).getTime();
  });
}

// « Samedi 12 septembre · 09:00 – 17:30 » : jour suivi des heures de début et de fin d'un match,
// tournoi ou plateau ; le jour seul pour une fiche sans heures.
export function withTimes(dateLabel: string, startTime?: string | null, endTime?: string | null): string {
  const times = eventTimeRangeLabel(startTime ?? null, endTime ?? null);
  return times ? `${dateLabel} · ${times}` : dateLabel;
}
