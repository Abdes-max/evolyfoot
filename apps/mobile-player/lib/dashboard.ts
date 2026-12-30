import { eventTimeRangeLabel } from "@evolyfoot/domain";
import type { AttendanceStatus, PlayerCompetitionGame, PlayerEvaluationScores, PlayerSeasonTotals } from "@evolyfoot/domain";
import { useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import { apiFetch } from "./api";
import { useAuth } from "./auth-context";
import { syncReminders } from "./push";

export interface Evaluation {
  id: string;
  scores: PlayerEvaluationScores;
  source?: "coach" | "player";
  createdAt: string;
}

export interface UpcomingMatch {
  id: string;
  opponent: string;
  dateLabel: string;
  date: string | null;
  kickoffTime: string | null;
  // Heure de fin ("16:00"), absente pour un match plus ancien.
  endTime?: string | null;
  meetingTime: string | null;
  location: string | null;
  // Domicile ou extérieur ; absent d'une réponse d'un serveur plus ancien.
  venue?: "home" | "away";
  convoked: boolean;
  // Match annulé par le coach, et la raison donnée.
  cancelled?: boolean;
  cancellationNote?: string | null;
  myStatus: AttendanceStatus | null;
}

export interface TrainingSession {
  id: string;
  title: string;
  dateLabel: string;
  date: string | null;
  meetingTime: string | null;
  location: string | null;
  myStatus: AttendanceStatus | null;
  // Présence posée par défaut à la convocation, pas encore confirmée.
  myStatusByDefault?: boolean;
  // Convocation envoyée : avant, la séance est seulement « programmée », sans réponse possible.
  convoked?: boolean;
  // Entraînement annulé par le coach, et la raison donnée.
  cancelled?: boolean;
  cancellationNote?: string | null;
}

// Tournoi ou plateau : réponse possible une fois la convocation envoyée, comme une séance.
export interface Competition {
  id: string;
  type: "plateau" | "tournoi";
  name: string;
  dateLabel: string;
  date: string | null;
  // Heures de début et de fin ("09:00"), absentes pour une fiche plus ancienne.
  startTime?: string | null;
  endTime?: string | null;
  // Heure du rendez-vous des joueurs ("08:00"), `null` sans rendez-vous.
  meetingTime?: string | null;
  location?: string | null;
  convoked?: boolean;
  // Annulé par le coach, et la raison donnée.
  cancelled?: boolean;
  cancellationNote?: string | null;
  myStatus?: AttendanceStatus | null;
}

export interface Dashboard {
  player: {
    id: string;
    name: string;
    photo: string | null;
    position: string | null;
    jerseyNumber: string | null;
    preferredFoot: string | null;
  };
  season: PlayerSeasonTotals;
  // Matchs, tournois et plateaux : adversaire, score, buts et passes du joueur.
  games?: PlayerCompetitionGame[];
  // Jours d'entraînement de l'équipe (Lundi, Mardi…), pour le calendrier de la semaine.
  team: { name: string; ageGroup: string; trainingDays?: string[]; logo?: string | null } | null;
  evaluations: Evaluation[];
  trainingAttendance: { rate: number; total: number };
  matchAttendance: { rate: number; total: number };
  upcomingMatches: UpcomingMatch[];
  pastMatches?: UpcomingMatch[];
  trainingSessions: TrainingSession[];
  competitions?: Competition[];
}

export interface AgendaEvent {
  key: string;
  kind: "match" | "training" | "tournament" | "plateau";
  id: string;
  title: string;
  dateLabel: string;
  time: string | null;
  location: string | null;
  date: string | null;
  myStatus: AttendanceStatus | null;
  // Match : domicile ou extérieur.
  venue?: "home" | "away";
  // Un joueur hors de la composition n'a pas à répondre pour ce match ; une séance pas encore
  // convoquée est seulement « programmée ».
  canRespond: boolean;
  byDefault: boolean;
  // Entraînement annulé : plus de réponse possible, la raison est affichée.
  cancelled?: boolean;
  cancellationNote?: string | null;
}

// « RDV 14:30 · 15:00 – 16:30 » : rendez-vous, puis coup d'envoi et fin du match.
function matchTime(match: UpcomingMatch): string | null {
  return withMeeting(match.meetingTime, eventTimeRangeLabel(match.kickoffTime, match.endTime ?? null));
}

function withMeeting(meetingTime: string | null, range: string | null): string | null {
  if (meetingTime && range) return `RDV ${meetingTime} · ${range}`;
  return meetingTime ? `RDV ${meetingTime}` : range;
}

// Matchs et séances à venir, du plus proche au plus lointain. Un événement sans date réelle ferme
// la liste plutôt que de disparaître.
export function buildAgenda(dashboard: Dashboard, now: number, scope: "upcoming" | "past" = "upcoming"): AgendaEvent[] {
  const events: AgendaEvent[] = [
    ...[...dashboard.upcomingMatches, ...(dashboard.pastMatches ?? [])].map((match) => ({
      key: `match-${match.id}`,
      kind: "match" as const,
      id: match.id,
      title: `Match contre ${match.opponent}`,
      dateLabel: match.dateLabel,
      time: matchTime(match),
      venue: match.venue,
      location: match.location,
      date: match.date,
      myStatus: match.myStatus,
      canRespond: match.convoked && !match.cancelled,
      byDefault: false,
      cancelled: match.cancelled === true,
      cancellationNote: match.cancellationNote ?? null,
    })),
    ...dashboard.trainingSessions.map((session) => ({
      key: `training-${session.id}`,
      kind: "training" as const,
      id: session.id,
      title: session.title,
      dateLabel: session.dateLabel,
      time: session.meetingTime,
      location: session.location,
      date: session.date,
      myStatus: session.myStatus,
      canRespond: session.convoked !== false && !session.cancelled,
      byDefault: session.myStatusByDefault === true,
      cancelled: session.cancelled === true,
      cancellationNote: session.cancellationNote ?? null,
    })),
    ...(dashboard.competitions ?? []).map((competition) => ({
      key: `competition-${competition.id}`,
      kind: competition.type === "plateau" ? ("plateau" as const) : ("tournament" as const),
      id: competition.id,
      title: competition.name,
      dateLabel: competition.dateLabel,
      time: withMeeting(competition.meetingTime ?? null, eventTimeRangeLabel(competition.startTime ?? null, competition.endTime ?? null)),
      location: competition.location ?? null,
      date: competition.date,
      myStatus: competition.myStatus ?? null,
      canRespond: competition.convoked === true && !competition.cancelled,
      byDefault: false,
      cancelled: competition.cancelled === true,
      cancellationNote: competition.cancellationNote ?? null,
    })),
  ];
  if (scope === "past") {
    return events
      .filter((event) => event.date && new Date(event.date).getTime() < now)
      .sort((a, b) => new Date(b.date!).getTime() - new Date(a.date!).getTime());
  }
  return events
    .filter((event) => !event.date || new Date(event.date).getTime() >= now)
    .sort((a, b) => (a.date ? new Date(a.date).getTime() : Infinity) - (b.date ? new Date(b.date).getTime() : Infinity));
}

// Le rappel dit toujours de quel type d'événement il s'agit, sans dévoiler le contenu d'un entraînement.
function reminderTitle(event: AgendaEvent): string {
  if (event.kind === "training") return "Entraînement";
  if (event.kind === "match") return event.title;
  return `${event.kind === "plateau" ? "Plateau" : "Tournoi"} « ${event.title} »`;
}

// Fin de la semaine en cours (dimanche soir) : « Ma carte » n’affiche que ce qui tombe d’ici là.
export function endOfCurrentWeek(now: number): number {
  const end = new Date(now);
  end.setHours(23, 59, 59, 999);
  end.setDate(end.getDate() + ((7 - end.getDay()) % 7));
  return end.getTime();
}

// Convocations à venir encore sans réponse : pastille de l’onglet Calendrier.
export function pendingResponses(dashboard: Dashboard, now: number): number {
  return buildAgenda(dashboard, now).filter((event) => event.canRespond && event.myStatus === null).length;
}

export function useDashboard() {
  const { sessionToken } = useAuth();
  const [dashboard, setDashboard] = useState<Dashboard | null>(null);
  // "waiting" : aucune demande de suivi encore acceptée par l'éducateur.
  const [status, setStatus] = useState<"loading" | "ready" | "waiting" | "error">("loading");

  const reload = useCallback(async () => {
    const response = await apiFetch("/api/joueur", { sessionToken }).catch(() => null);
    const body = await response?.json().catch(() => null);
    if (response?.ok && body?.dashboard) {
      const loaded = body.dashboard as Dashboard;
      setDashboard(loaded);
      void syncReminders(
        loaded.player.id,
        buildAgenda(loaded, Date.now()).map((event) => ({ ...event, title: reminderTitle(event), answered: event.myStatus !== null })),
      );
      setStatus("ready");
    } else if (response?.ok && body?.waiting) {
      setDashboard(null);
      setStatus("waiting");
    } else {
      setStatus("error");
    }
  }, [sessionToken]);

  // Relu à chaque retour sur l'écran : l'éducateur a peut-être publié une évaluation ou un match.
  useFocusEffect(
    useCallback(() => {
      reload();
    }, [reload]),
  );

  return { dashboard, status, reload };
}
