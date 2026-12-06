"use client";

import {
  nextEvent,
  nextEventKindLabels,
  buildDevelopmentPlan,
  buildPrioritizedSeason,
  currentCycleWeek,
  diagnosticCriteria,
  firstFreeCycleSlot,
  formationSlots,
  guidedSeasonCycle,
  nextSeasonSlot,
  seasonCycleAsPlan,
  seasonCycleAt,
  seasonCycles,
  seasonWeekAt,
  summarizeDiagnostic,
  suggestAdjustmentFromObservation,
  trainingCycleWeekCount,
  type DevelopmentTheme,
  type DiagnosticScores,
  type GameFormat,
  type MatchLineupAssignment,
  type ObservationReport,
  type SavedTrainingSession,
  type AgeGroup,
} from "@evolyfoot/domain";
import Link from "next/link";
import { useEffect, useState } from "react";
import { PinIcon } from "../icons";
import { TeamCrest } from "../team-crest";
import { TodayDate } from "../today-date";
import { WeeklyCalendar } from "../weekly-calendar";
import { sharedGet } from "../shared-get";

interface UpcomingMatch {
  id: string;
  opponent: string;
  dateLabel: string;
  date: string | null;
  venue: "home" | "away";
  location?: string | null;
  gameFormat: number;
  formationId: string;
  status: "scheduled" | "played";
  lineup: readonly MatchLineupAssignment[];
  captainPlayerId: string | null;
}

interface UpcomingCompetition {
  kind: "tournament" | "plateau";
  id: string;
  name: string;
  dateLabel: string;
  date: string | null;
  location: string | null;
  finishedAt?: string | null;
  cancelledAt?: string | null;
}

const competitionPaths = { tournament: "/match/tournois", plateau: "/match/plateaux" } as const;

interface SeasonProgram {
  priorities: string[];
  startDate: string;
}

interface DashboardData {
  displayName: string;
  hasTeam: boolean;
  teamName: string | null;
  teamLogo: string | null;
  sessionsPerWeek: number;
  ageGroup?: AgeGroup;
  matches: readonly UpcomingMatch[];
  competitions: readonly UpcomingCompetition[];
  seasonProgram: SeasonProgram | null;
  seasonPreparedCount: number;
  // Toutes les séances (cycles et saison guidée) : prochaine séance datée et séances préparées de la saison.
  allSessions: readonly SavedTrainingSession[];
  trainingDayCount: number;
  scores: DiagnosticScores | null;
  sessions: readonly SavedTrainingSession[];
  observations: readonly ObservationReport[];
}

const levelByScore: Readonly<Record<number, { tone: string; label: string }>> = {
  0: { tone: "priority", label: "À renforcer" },
  50: { tone: "developing", label: "En progrès" },
  100: { tone: "strong", label: "Acquis" },
};

function sessionDuration(session: SavedTrainingSession): number {
  return session.blocks.reduce((total, block) => total + block.durationMinutes, 0);
}

function meetingLabel(iso: string): string {
  return new Date(iso).toLocaleString("fr-FR", { weekday: "long", day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" });
}

export function DashboardView() {
  const [data, setData] = useState<DashboardData | null>(null);
  const [now] = useState(() => Date.now());

  useEffect(() => {
    let cancelled = false;

    (async () => {
      try {
        const sessionResponse = await sharedGet("/api/auth/session");
        const sessionBody = await sessionResponse.json().catch(() => ({ educator: null }));
        if (cancelled || !sessionBody.educator) {
          return;
        }

        const [
          teamResponse,
          diagnosticResponse,
          sessionsResponse,
          observationsResponse,
          matchesResponse,
          seasonResponse,
          seasonSessionsResponse,
          tournamentsResponse,
          plateauxResponse,
        ] = await Promise.all([
          sharedGet("/api/team"),
          fetch("/api/diagnostic"),
          fetch("/api/sessions"),
          fetch("/api/observations"),
          fetch("/api/matches"),
          sharedGet("/api/season-program"),
          sharedGet("/api/sessions?scope=season"),
          fetch("/api/tournaments"),
          fetch("/api/plateaux"),
        ]);
        const teamBody = await teamResponse.json().catch(() => ({ profile: null }));
        const diagnosticBody = await diagnosticResponse.json().catch(() => ({ scores: null }));
        const sessionsBody = await sessionsResponse.json().catch(() => ({ sessions: [] }));
        const observationsBody = await observationsResponse.json().catch(() => ({ observations: [] }));
        const matchesBody = await matchesResponse.json().catch(() => ({ matches: [] }));
        const seasonBody = await seasonResponse.json().catch(() => ({ program: null }));
        const seasonSessionsBody = await seasonSessionsResponse.json().catch(() => ({ sessions: [] }));
        const tournamentsBody = await tournamentsResponse.json().catch(() => ({ tournaments: [] }));
        const plateauxBody = await plateauxResponse.json().catch(() => ({ plateaux: [] }));
        if (cancelled) {
          return;
        }

        setData({
          displayName: sessionBody.educator.displayName,
          hasTeam: Boolean(teamBody.profile),
          teamName: teamBody.profile?.name ?? null,
          teamLogo: teamBody.profile?.logo ?? null,
          sessionsPerWeek: teamBody.profile?.sessionsPerWeek ?? 2,
          ageGroup: teamBody.profile?.ageGroup,
          matches: matchesBody.matches ?? [],
          competitions: [
            ...((tournamentsBody.tournaments ?? []) as Omit<UpcomingCompetition, "kind">[]).map((item) => ({ ...item, kind: "tournament" as const })),
            ...((plateauxBody.plateaux ?? []) as Omit<UpcomingCompetition, "kind">[]).map((item) => ({ ...item, kind: "plateau" as const })),
          ],
          seasonProgram: seasonBody.program ?? null,
          seasonPreparedCount: ((seasonSessionsBody.sessions ?? []) as Array<{ cycleNumber: number }>).filter(
            (session) => session.cycleNumber === guidedSeasonCycle,
          ).length,
          allSessions: seasonSessionsBody.sessions ?? [],
          trainingDayCount: teamBody.profile?.trainingDays?.length ?? 0,
          scores: diagnosticBody.scores ?? null,
          sessions: sessionsBody.sessions ?? [],
          observations: observationsBody.observations ?? [],
        });
      } catch {
        // Le tableau de bord reste sur son état de chargement.
      }
    })();

    return () => {
      cancelled = true;
    };
  }, []);

  const firstName = data?.displayName.split(" ")[0];
  const slotsPerWeek = Math.max(data?.trainingDayCount ?? 1, 1);
  const sessions = data?.sessions ?? [];
  // Avec une saison guidée, le cycle affiché est celui de la saison (4 semaines de ses séances) ;
  // sans saison, le cycle court construit depuis le diagnostic.
  const seasonProgram = data?.seasonProgram ?? null;
  const seasonPlanWeeks = seasonProgram
    ? buildPrioritizedSeason({
        priorities: seasonProgram.priorities as DevelopmentTheme[],
        sessionsPerWeek: data?.sessionsPerWeek ?? 2,
        ageGroup: data?.ageGroup,
      })
    : [];
  const currentSeasonWeek = seasonProgram ? seasonWeekAt(new Date(`${seasonProgram.startDate}T00:00:00`), new Date(now)) : 0;
  const seasonCycle = seasonProgram ? seasonCycleAt(seasonCycles(seasonPlanWeeks), currentSeasonWeek) : null;
  const preparedSeasonSlots = (data?.allSessions ?? []).filter((session) => session.cycleNumber === guidedSeasonCycle);
  const activeWeek = seasonCycle
    ? (seasonCycle.weeks.find((cycleWeek) => cycleWeek.seasonWeek === currentSeasonWeek)?.weekInCycle ?? 1)
    : currentCycleWeek(sessions, slotsPerWeek);
  const plan = seasonCycle ? seasonCycleAsPlan(seasonCycle) : data?.scores ? buildDevelopmentPlan(summarizeDiagnostic(data.scores)) : null;
  const week = plan?.weeks[activeWeek - 1];
  const totalSlots = seasonCycle
    ? Math.max(
        seasonCycle.weeks.reduce((sum, cycleWeek) => sum + cycleWeek.slots.length, 0),
        1,
      )
    : slotsPerWeek * trainingCycleWeekCount;
  const doneSlots = seasonCycle
    ? preparedSeasonSlots.filter((session) => seasonCycle.weeks.some((cycleWeek) => cycleWeek.seasonWeek === session.weekNumber)).length
    : Math.min(sessions.length, totalSlots);
  const progress = Math.min(100, Math.round((doneSlots / totalSlots) * 100));

  const upcoming = [...(data?.allSessions ?? sessions)]
    .filter((session) => session.meetingAt && new Date(session.meetingAt).getTime() >= now)
    .sort((a, b) => new Date(a.meetingAt!).getTime() - new Date(b.meetingAt!).getTime())[0];
  const nextGuided = seasonProgram ? nextSeasonSlot(seasonPlanWeeks, preparedSeasonSlots, currentSeasonWeek) : null;
  const freeSlot = seasonProgram ? null : firstFreeCycleSlot(sessions, slotsPerWeek);
  const freeHref = nextGuided
    ? `/saison/seance/${nextGuided.slot.sessionNumber}?semaine=${nextGuided.week}&creneau=${nextGuided.index}`
    : freeSlot
      ? `/session?week=${freeSlot.weekNumber}&slot=${freeSlot.slot}`
      : null;

  const latestObservation = data?.observations[0];
  const signals = latestObservation
    ? diagnosticCriteria
        .map((criterion) => ({
          criterion,
          score: latestObservation.ratings.find((rating) => rating.criterion === criterion.id)?.score ?? 0,
        }))
        .sort((a, b) => a.score - b.score)
        .slice(0, 3)
    : [];
  const suggestion = latestObservation && week ? suggestAdjustmentFromObservation(latestObservation, week) : null;

  // Prochain match, tournoi ou plateau : le plus proche à venir (un match sans date en dernier).
  const next = nextEvent(
    [
      ...(data?.matches ?? []).map((match) => ({ kind: "match" as const, id: match.id, date: match.date, open: match.status === "scheduled", match })),
      ...(data?.competitions ?? []).map((competition) => ({
        kind: competition.kind,
        id: competition.id,
        date: competition.date,
        open: !competition.finishedAt && !competition.cancelledAt,
        competition,
      })),
    ],
    new Date(now),
  );
  const nextMatch = next && "match" in next ? next.match : null;
  const nextCompetition = next && "competition" in next ? next.competition : null;

  const season = seasonProgram;
  const seasonWeeks = seasonPlanWeeks;
  const seasonWeek = currentSeasonWeek;
  const seasonSlots = seasonWeeks.reduce((sum, seasonWeekItem) => sum + seasonWeekItem.slots.length, 0);

  return (
    <section className="content">
      <header className="topbar">
        <div>
          <TodayDate />
          <h1>{firstName ? `Bonjour ${firstName},` : "Bonjour,"}</h1>
          <p>Voici l&apos;essentiel pour faire progresser ton équipe cette semaine.</p>
        </div>
        {data?.teamName ? (
          <span className="topbar-crest">
            <TeamCrest logo={data.teamLogo} name={data.teamName} size={56} />
          </span>
        ) : null}
      </header>

      {data && (
        <>
          <section className="hero-grid home-hero">
            <Link
              aria-label={upcoming ? `Ouvrir la séance : ${upcoming.title}` : "Préparer ma prochaine séance"}
              className="session-card home-primary card-link"
              href={upcoming ? `/session/${upcoming.id}` : (freeHref ?? "/seances")}
              id="session"
            >
              <div className="card-top">
                <span className="eyebrow">PROCHAINE SÉANCE</span>
                {upcoming?.meetingAt && <span className="date-chip">{meetingLabel(upcoming.meetingAt)}</span>}
              </div>
              <h2>{upcoming ? upcoming.title : freeHref ? "Ta prochaine séance t’attend" : "Toutes tes séances sont prêtes"}</h2>
              {upcoming ? (
                <div className="session-meta">
                  <span>{sessionDuration(upcoming)} min</span>
                  <span>{upcoming.playerCount} joueurs</span>
                  <span>{upcoming.theme}</span>
                </div>
              ) : (
                <p>
                  {nextGuided
                    ? `Semaine ${nextGuided.week} de ta saison : une séance prête en un geste.`
                    : freeSlot
                      ? "Une séance prête en un geste, à partir de ton plan."
                      : "Retrouve-les semaine par semaine."}
                </p>
              )}
              <span aria-hidden="true" className="primary-button">
                {upcoming ? "Ouvrir la séance" : freeHref ? "Préparer ma séance" : "Voir mes séances"} <span>→</span>
              </span>
            </Link>

            <article className="home-match">
              <div className="card-top">
                <span className="eyebrow">MATCH / COMPÉTITION</span>
                {(nextCompetition ?? nextMatch) && <span className="date-chip">{(nextCompetition ?? nextMatch)!.dateLabel}</span>}
              </div>
              {nextCompetition ? (
                <>
                  <span className="home-event-kind">{nextEventKindLabels[nextCompetition.kind]}</span>
                  <h2>{nextCompetition.name}</h2>
                  {nextCompetition.location && (
                    <p className="home-match-place">
                      <PinIcon /> {nextCompetition.location}
                    </p>
                  )}
                  <Link className="small-primary" href={`${competitionPaths[nextCompetition.kind]}/${nextCompetition.id}`}>
                    Préparer le {nextEventKindLabels[nextCompetition.kind].toLowerCase()}
                  </Link>
                </>
              ) : nextMatch ? (
                <>
                  <div className="home-versus">
                    <strong>{nextMatch.venue === "home" ? (data.teamName ?? "Mon équipe") : nextMatch.opponent}</strong>
                    <span aria-hidden="true">VS</span>
                    <strong>{nextMatch.venue === "home" ? nextMatch.opponent : (data.teamName ?? "Mon équipe")}</strong>
                  </div>
                  {nextMatch.location && (
                    <p className="home-match-place">
                      <PinIcon /> {nextMatch.location}
                    </p>
                  )}
                  <Link className="small-primary" href={`/match/${nextMatch.id}`}>
                    Préparer le match
                  </Link>
                </>
              ) : (
                <>
                  <h2>Rien de prévu</h2>
                  <Link className="small-primary" href="/match">
                    Ajouter un match, un tournoi ou un plateau
                  </Link>
                </>
              )}
            </article>
          </section>

          <section className="home-trio">
            {plan && week ? (
              <Link aria-label="Voir le plan de progression" className="focus-card card-link" href="/plan">
                <div className="card-top">
                  <span className="eyebrow light">
                    {seasonCycle ? `CYCLE ${seasonCycle.number}/${seasonCycle.count} DE LA SAISON` : "PRIORITÉ DU CYCLE"} · SEMAINE {activeWeek}/
                    {trainingCycleWeekCount}
                  </span>
                  <span className="trend">{week.phase}</span>
                </div>
                <h2>{week.theme}</h2>
                <p>{week.intention}</p>
                <div className="progress-row">
                  <div className="progress-track">
                    <span style={{ width: `${progress}%` }} />
                  </div>
                  <strong>{progress}%</strong>
                </div>
                {season && (
                  <p className="focus-season">
                    Saison : semaine {Math.min(seasonWeek, seasonWeeks.length)} sur {seasonWeeks.length} · {data.seasonPreparedCount} séance
                    {data.seasonPreparedCount > 1 ? "s" : ""} préparée{data.seasonPreparedCount > 1 ? "s" : ""} sur {seasonSlots}
                  </p>
                )}
                <div className="focus-footer">
                  <span>
                    {doneSlots}/{totalSlots} séances préparées
                  </span>
                  <span aria-hidden="true" className="card-cta">
                    Voir le plan →
                  </span>
                </div>
              </Link>
            ) : (
              <Link className="focus-card card-link" href={data.hasTeam ? "/diagnostic" : "/onboarding"}>
                <div className="card-top">
                  <span className="eyebrow light">POUR COMMENCER</span>
                </div>
                <h2>{data.hasTeam ? "Fais ton diagnostic" : "Crée ton équipe"}</h2>
                <p>
                  {data.hasTeam
                    ? "Il choisit les priorités de ton cycle de quatre semaines."
                    : "Catégorie, format de jeu et jours d’entraînement : ton plan part de là."}
                </p>
              </Link>
            )}

            {/* Calendrier de la semaine : la composition du prochain match est sur la page Mon équipe. */}
            <WeeklyCalendar />

            {/* Avec une saison et un cycle en cours, l'avancement de la saison est dans la carte du cycle (une carte
                presque vide en moins) ; sinon cette carte invite à lancer la saison. */}
            {!(season && plan && week) && (
              <Link aria-label="Voir ma saison" className="home-card card-link" href="/saison">
                <span className="eyebrow">MA SAISON</span>
                {season ? (
                  <>
                    <h2>
                      Semaine {Math.min(seasonWeek, seasonWeeks.length)} sur {seasonWeeks.length}
                    </h2>
                    <p>Priorités : {season.priorities.join(" · ")}</p>
                    <p className="home-card-figure">
                      {data.seasonPreparedCount} séance{data.seasonPreparedCount > 1 ? "s" : ""} préparée{data.seasonPreparedCount > 1 ? "s" : ""} sur{" "}
                      {seasonSlots}
                    </p>
                  </>
                ) : (
                  <>
                    <h2>Lance ta saison guidée</h2>
                    <p>Choisis tes priorités : la saison se construit semaine par semaine.</p>
                  </>
                )}
              </Link>
            )}
          </section>

          <section className="section-head">
            <div>
              <span className="eyebrow">SIGNAL TERRAIN</span>
              <h2>Ce qui mérite ton attention</h2>
            </div>
            <Link className="text-button" href="/observations">
              Toutes les observations →
            </Link>
          </section>
          {latestObservation ? (
            <section className="priority-grid">
              {signals.map(({ criterion, score }) => (
                <article className="priority-card" key={criterion.id}>
                  <div className={`score ${levelByScore[score]?.tone ?? "developing"}`}>
                    <strong>{score}</strong>
                    <span>/100</span>
                  </div>
                  <div>
                    <h3>{criterion.label}</h3>
                    <p>
                      {levelByScore[score]?.label} · {latestObservation.title}
                    </p>
                  </div>
                </article>
              ))}
            </section>
          ) : (
            <p className="dashboard-empty">
              Aucune observation pour l’instant. <Link href="/observation">Note ce que tu as vu</Link> après ta prochaine séance ou ton prochain match.
            </p>
          )}

          <section className="bottom-grid" id="team">
            <article className="insight-card">
              <div>
                <span className="eyebrow">AJUSTEMENT DE SÉANCE</span>
                {suggestion && latestObservation ? (
                  <>
                    <h3>{suggestion.title}</h3>
                    <p>{suggestion.reason}</p>
                    <div className="actions">
                      <Link className="small-primary" href={`/observations/${latestObservation.id}`}>
                        Voir l’observation
                      </Link>
                    </div>
                  </>
                ) : (
                  <>
                    <h3>Tes ajustements apparaîtront ici.</h3>
                    <p>Ils s’appuient sur ta dernière observation et sur la semaine en cours de ton cycle.</p>
                  </>
                )}
              </div>
            </article>
          </section>
        </>
      )}
    </section>
  );
}
