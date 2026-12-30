"use client";

import {
  addSubstitute,
  assignPlayerToSlot,
  attendanceStatusLabels,
  canFinalizeMatchPlan,
  clearSlot,
  concernedPlayers,
  defaultFormationId,
  formationSlots,
  gameFormats,
  listFormations,
  maxSubstitutes,
  removeSubstitute,
} from "@evolyfoot/domain";
import type {
  AttendanceEntry,
  GameFormat,
  MatchLineupAssignment,
  MatchPlan,
  MatchPlayerStat,
  MatchStatus,
  MatchVenue,
  PlayerSelection,
} from "@evolyfoot/domain";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import { CancelEventPanel, CancelledBanner } from "../../cancel-event-panel";
import { CollapsibleSection } from "../../collapsible-section";
import { ConvocationActions } from "../../convocation-actions";
import { MatchConvocationPlanning } from "./match-convocation-planning";
import { selectionSummary } from "../../selection-summary";
import { parseDatetimeInputValue, toDatetimeInputValue, withTimes } from "../../date-format";
import { firstName, initials, MatchPitch } from "../match-pitch";
import { PlayerPicker } from "../player-picker";
import { ConcernedPlayersPicker } from "../../concerned-players-picker";
import { PlaceInput } from "../../place-input";
import { MatchAnalysis } from "./match-analysis";
import { MatchResultForm } from "./match-result-form";
import { sharedGet } from "../../shared-get";

interface MatchRecord {
  id: string;
  opponent: string;
  dateLabel: string;
  date: string | null;
  kickoffTime: string | null;
  // Heure de fin ("16:00"), `null` pour un match plus ancien.
  endTime?: string | null;
  meetingOffsetMinutes: number | null;
  meetingTime: string | null;
  location: string | null;
  description: string | null;
  venue: MatchVenue;
  gameFormat: number;
  formationId: string;
  status: MatchStatus;
  // Vient d'un flux de calendrier abonné (voir CalendarFeed) : date et lieu ne sont alors
  // plus modifiables, le reste du match l'est normalement.
  fromFeed?: boolean;
  lineup: MatchLineupAssignment[];
  captainPlayerId: string | null;
  substitutePlayerIds: string[];
  attendance?: AttendanceEntry[];
  // Joueurs concernés : `null` = tout l'effectif.
  selectedPlayerIds?: string[] | null;
  opponentFormationId?: string | null;
  goalsFor?: number | null;
  goalsAgainst?: number | null;
  playerStats?: MatchPlayerStat[];
  convokedAt?: string | null;
  // Visible des joueurs avant la convocation, et envoi planifié (ISO).
  visibleBeforeConvocation?: boolean;
  convocationScheduledAt?: string | null;
  // Annulé par le coach (ISO) et la raison communiquée aux joueurs.
  cancelledAt?: string | null;
  cancellationNote?: string | null;
}

interface RosterPlayer {
  id: string;
  name: string;
  photo?: string | null;
  position?: string | null;
  jerseyNumber?: string | null;
}

const venueLabel: Record<MatchVenue, string> = { home: "Domicile", away: "Extérieur" };

async function readErrorMessage(response: Response): Promise<string> {
  const body = await response.json().catch(() => ({}));
  return typeof body.error === "string" ? body.error : "Une erreur est survenue.";
}

export function MatchPrepView({ matchId }: { matchId: string }) {
  const router = useRouter();
  const [authenticated, setAuthenticated] = useState<boolean | undefined>(undefined);
  const [match, setMatch] = useState<MatchRecord | null>(null);
  const [roster, setRoster] = useState<RosterPlayer[]>([]);
  const [loadError, setLoadError] = useState("");
  // Place du banc en cours de choix (fenêtre « Choisir un joueur »).
  const [pickingBenchIndex, setPickingBenchIndex] = useState<number | null>(null);
  const [saveError, setSaveError] = useState("");
  const [finalizing, setFinalizing] = useState(false);
  // Même principe que session-builder.tsx : un ensemble d'absents plutôt qu'une carte complète
  // pré-remplie pour tout l'effectif, pour ne pas avoir à la recopier depuis `roster` via un
  // useEffect à chaque chargement.
  const [absentPlayerIds, setAbsentPlayerIds] = useState<ReadonlySet<string>>(new Set());
  // Lieu et description -- affichés sur la page de détail du joueur/tuteur
  // (/joueur/matches/:id). Champs texte libres, initialisés au chargement du match (voir
  // l'effet ci-dessous) puis enregistrés indépendamment de la composition.
  // Date et heure du match -- modifiable tant qu'il n'est pas joué (voir `readOnly` plus bas),
  // même principe que `meetingAt` sur les séances : un match mal daté à la création doit pouvoir
  // être corrigé sans passer par la suppression/recréation.
  const [date, setDate] = useState("");
  const [endTime, setEndTime] = useState("");
  // Rendez-vous exprimé en minutes avant le coup d'envoi (voir matchMeetingTime côté base) --
  // chaîne vide tant que non renseigné, plutôt qu'un `meetingTime` en texte libre.
  const [meetingOffsetMinutes, setMeetingOffsetMinutes] = useState("");
  const [location, setLocation] = useState("");
  const [description, setDescription] = useState("");
  const [savingDetails, setSavingDetails] = useState(false);
  const [selection, setSelection] = useState<PlayerSelection>(null);
  const [savingSelection, setSavingSelection] = useState(false);
  const [selectionFeedback, setSelectionFeedback] = useState<string | null>(null);
  const [detailsFeedback, setDetailsFeedback] = useState("");

  useEffect(() => {
    let cancelled = false;

    (async () => {
      try {
        const sessionResponse = await sharedGet("/api/auth/session");
        const sessionBody = await sessionResponse.json().catch(() => ({ educator: null }));
        if (cancelled) {
          return;
        }
        const isAuthenticated = Boolean(sessionBody.educator);
        setAuthenticated(isAuthenticated);
        if (!isAuthenticated) {
          return;
        }

        const [matchResponse, rosterResponse] = await Promise.all([fetch(`/api/matches/${matchId}`), fetch("/api/roster")]);
        if (!matchResponse.ok) {
          setLoadError(await readErrorMessage(matchResponse));
          return;
        }
        const matchBody = await matchResponse.json();
        const rosterBody = await rosterResponse.json().catch(() => ({ players: [] }));
        if (cancelled) {
          return;
        }
        setMatch(matchBody.match);
        setRoster(rosterBody.players ?? []);
        setDate(toDatetimeInputValue(matchBody.match?.date ?? null));
        setEndTime(matchBody.match?.endTime ?? "");
        setMeetingOffsetMinutes(typeof matchBody.match?.meetingOffsetMinutes === "number" ? String(matchBody.match.meetingOffsetMinutes) : "");
        setLocation(matchBody.match?.location ?? "");
        setDescription(matchBody.match?.description ?? "");
        setSelection(matchBody.match?.selectedPlayerIds ?? null);
        // Pré-coche les absents déjà connus -- notamment un joueur/tuteur qui a répondu à sa
        // convocation avant même que le coach n'ouvre cette page (voir player-rsvp-service.ts) :
        // sans ce pré-remplissage, valider écraserait sa réponse par "présent" par défaut.
        const knownAbsentees: string[] = (matchBody.match?.attendance ?? [])
          .filter((entry: AttendanceEntry) => !entry.present)
          .map((entry: AttendanceEntry) => entry.playerId);
        setAbsentPlayerIds(new Set(knownAbsentees));
      } catch {
        if (!cancelled) {
          setLoadError("Une erreur est survenue.");
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [matchId]);

  async function persistLineup(plan: MatchPlan) {
    if (!match) {
      return;
    }
    setSaveError("");
    // Optimiste : la composition affichée change tout de suite, avant la confirmation serveur --
    // cohérent avec le reste de l'application (roster-view.tsx fait de même sur l'ajout d'un
    // joueur), l'échec reste rare et se rattrape par une nouvelle tentative.
    setMatch({
      ...match,
      lineup: [...plan.lineup],
      captainPlayerId: plan.captainPlayerId,
      substitutePlayerIds: [...plan.substitutePlayerIds],
    });
    try {
      const response = await fetch(`/api/matches/${matchId}`, {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          lineup: plan.lineup,
          captainPlayerId: plan.captainPlayerId,
          substitutePlayerIds: plan.substitutePlayerIds,
        }),
      });
      if (!response.ok) {
        setSaveError(await readErrorMessage(response));
        return;
      }
      const body = await response.json();
      setMatch(body.match);
    } catch {
      setSaveError("Une erreur est survenue.");
    }
  }

  function assignSlot(slotId: string, playerId: string) {
    if (!match) {
      return;
    }
    if (!playerId) {
      persistLineup(clearSlot(toPlan(match), slotId));
      return;
    }
    const player = roster.find((candidate) => candidate.id === playerId);
    if (!player) {
      return;
    }
    persistLineup(assignPlayerToSlot(toPlan(match), slotId, player));
  }

  function addSubstitutePlayer(playerId: string) {
    if (!match || !playerId) {
      return;
    }
    const player = roster.find((candidate) => candidate.id === playerId);
    if (!player) {
      return;
    }
    const cap = maxSubstitutes(match.gameFormat as GameFormat);
    if (match.substitutePlayerIds.length >= cap) {
      setSaveError(`Le banc est complet (${cap} remplaçants maximum en foot à ${match.gameFormat}).`);
      return;
    }
    persistLineup(addSubstitute(toPlan(match), player));
  }

  function removeSubstitutePlayer(playerId: string) {
    if (!match) {
      return;
    }
    persistLineup(removeSubstitute(toPlan(match), playerId));
  }

  function setCaptainPlayer(playerId: string) {
    if (!match) {
      return;
    }
    persistLineup({ ...toPlan(match), captainPlayerId: playerId || null });
  }

  // Une seule opération domaine par appel (jamais retirer PUIS ajouter dans le même clic) : les
  // deux s'appuieraient sur `match` via `toPlan()`, qui n'a pas encore vu le premier `setMatch`
  // optimiste de persistLineup au moment du second appel synchrone -- le second écraserait le
  // premier. Une pastille de banc déjà occupée n'offre donc que "retirer" dans son sélecteur
  // (voir le rendu plus bas), jamais un remplacement direct par un autre joueur.
  function setBenchSlot(index: number, playerId: string) {
    if (!playerId) {
      const current = match?.substitutePlayerIds[index];
      if (current) {
        removeSubstitutePlayer(current);
      }
      return;
    }
    addSubstitutePlayer(playerId);
  }

  async function changeFormation(formationId: string, gameFormat?: GameFormat) {
    if (!match || (formationId === match.formationId && gameFormat === undefined)) {
      return;
    }
    setSaveError("");
    try {
      const response = await fetch(`/api/matches/${matchId}/formation`, {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ formationId, ...(gameFormat !== undefined ? { gameFormat } : {}) }),
      });
      if (!response.ok) {
        setSaveError(await readErrorMessage(response));
        return;
      }
      const body = await response.json();
      setMatch(body.match);
    } catch {
      setSaveError("Une erreur est survenue.");
    }
  }

  // Changer de format de jeu change aussi les formations disponibles : repart de la première
  // formation du nouveau format plutôt que de garder un formationId qui n'existerait plus dedans
  // (même repli que defaultFormationId côté domaine).
  function changeGameFormat(newGameFormat: GameFormat) {
    if (!match || newGameFormat === match.gameFormat) {
      return;
    }
    changeFormation(defaultFormationId(newGameFormat), newGameFormat);
  }

  async function saveDetails(event: FormEvent) {
    event.preventDefault();
    setSavingDetails(true);
    setSaveError("");
    try {
      const parsedOffset = meetingOffsetMinutes.trim() ? Number(meetingOffsetMinutes) : null;
      const parsedDate = parseDatetimeInputValue(date);
      const response = await fetch(`/api/matches/${matchId}/details`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          date: parsedDate ? parsedDate.toISOString() : null,
          // Match issu du flux : l'heure de fin vient du calendrier, non modifiable.
          ...(match?.fromFeed ? {} : { endTime: endTime || null }),
          meetingOffsetMinutes: Number.isInteger(parsedOffset) ? parsedOffset : null,
          location,
          description,
        }),
      });
      if (!response.ok) {
        setSaveError(await readErrorMessage(response));
        return;
      }
      const body = await response.json();
      setMatch(body.match);
      setDate(toDatetimeInputValue(body.match?.date ?? null));
      setEndTime(body.match?.endTime ?? "");
      setDetailsFeedback("Infos enregistrées.");
    } catch {
      setSaveError("Une erreur est survenue.");
    } finally {
      setSavingDetails(false);
    }
  }

  // Joueurs concernés : seuls eux entrent dans la composition, la présence et la convocation (voir
  // ConcernedPlayersPicker). Un joueur déjà placé reste affiché même s'il a été décoché depuis.
  function teamRoster(current: MatchRecord): RosterPlayer[] {
    const placed = new Set([...current.lineup.map((assignment) => assignment.playerId), ...current.substitutePlayerIds]);
    const concerned = new Set(concernedPlayers(roster, current.selectedPlayerIds ?? null).map((player) => player.id));
    return roster.filter((player) => concerned.has(player.id) || placed.has(player.id));
  }

  async function saveSelection() {
    setSavingSelection(true);
    setSelectionFeedback(null);
    try {
      const response = await fetch(`/api/matches/${matchId}/details`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ selectedPlayerIds: selection }),
      });
      if (!response.ok) {
        setSelectionFeedback(await readErrorMessage(response));
        return;
      }
      const body = await response.json();
      setMatch(body.match);
      setSelection(body.match?.selectedPlayerIds ?? null);
      setSelectionFeedback("Joueurs concernés enregistrés.");
    } catch {
      setSelectionFeedback("Une erreur est survenue.");
    } finally {
      setSavingSelection(false);
    }
  }

  // Relit le match après l'envoi d'une convocation : date d'envoi et réponses.
  async function refreshMatch() {
    const response = await fetch(`/api/matches/${matchId}`).catch(() => null);
    const body = response?.ok ? await response.json().catch(() => null) : null;
    if (body?.match)
      setMatch((current) =>
        current
          ? { ...current, convokedAt: body.match.convokedAt, convocationScheduledAt: body.match.convocationScheduledAt, attendance: body.match.attendance }
          : body.match,
      );
  }

  // Lieu seul, comme dans l'app Coach : les autres détails restent inchangés.
  function toggleAttendance(playerId: string) {
    setAbsentPlayerIds((current) => {
      const next = new Set(current);
      if (next.has(playerId)) {
        next.delete(playerId);
      } else {
        next.add(playerId);
      }
      return next;
    });
  }

  async function finalize() {
    setFinalizing(true);
    setSaveError("");
    try {
      const attendance: AttendanceEntry[] = (match ? teamRoster(match) : roster).map((player) => {
        const present = !absentPlayerIds.has(player.id);
        // Le motif détaillé (malade, blessé…) éventuellement déjà donné par le joueur/tuteur est
        // conservé tant que la case à cocher du coach correspond toujours à ce qu'il avait
        // répondu -- décochée/cochée différemment, elle exprime une correction du coach, qui n'a
        // que présent/absent à disposition ici.
        const known = match?.attendance?.find((entry) => entry.playerId === player.id);
        if (known && known.present === present) {
          return known;
        }
        return { playerId: player.id, playerName: player.name, present };
      });
      const response = await fetch(`/api/matches/${matchId}/played`, {
        method: "POST",
        ...(attendance.length > 0 ? { headers: { "content-type": "application/json" }, body: JSON.stringify({ attendance }) } : {}),
      });
      if (!response.ok) {
        setSaveError(await readErrorMessage(response));
        return;
      }
      router.push(`/observation?type=match&matchId=${matchId}`);
    } catch {
      setSaveError("Une erreur est survenue.");
    } finally {
      setFinalizing(false);
    }
  }

  async function reopen() {
    if (!window.confirm("Rouvrir ce match ? Il redevient à préparer ; le score saisi est gardé.")) return;
    setFinalizing(true);
    setSaveError("");
    try {
      const response = await fetch(`/api/matches/${matchId}/played`, { method: "DELETE" });
      if (!response.ok) {
        setSaveError(await readErrorMessage(response));
        return;
      }
      setMatch((await response.json()).match);
    } catch {
      setSaveError("Une erreur est survenue.");
    } finally {
      setFinalizing(false);
    }
  }

  async function removeMatch() {
    const note = match?.fromFeed ? " Il ne reviendra pas à la prochaine synchronisation du calendrier." : "";
    if (!window.confirm(`Supprimer ce match ? Composition, présences et score seront perdus.${note}`)) return;
    setFinalizing(true);
    setSaveError("");
    try {
      const response = await fetch(`/api/matches/${matchId}`, { method: "DELETE" });
      if (!response.ok) {
        setSaveError(await readErrorMessage(response));
        return;
      }
      router.push("/match");
    } catch {
      setSaveError("Une erreur est survenue.");
    } finally {
      setFinalizing(false);
    }
  }

  if (authenticated === false) {
    return (
      <main className="match-shell">
        <section className="match-auth-required" role="status">
          <p>
            Connecte-toi pour préparer ce match.{" "}
            <Link className="inline-cta" href="/connexion">
              Se connecter →
            </Link>
          </p>
        </section>
      </main>
    );
  }

  if (loadError) {
    return (
      <main className="match-shell">
        <section className="match-content">
          <p className="field-error" role="alert">
            {loadError}
          </p>
          <Link className="back-link" href="/match">
            Retour aux matchs
          </Link>
        </section>
      </main>
    );
  }

  if (!match) {
    return <main className="match-shell" />;
  }

  const gameFormat = match.gameFormat as GameFormat;
  const formations = listFormations(gameFormat);
  const slots = formationSlots(gameFormat, match.formationId);
  const readOnly = match.status === "played";
  // Match annulé : plus de convocation, de composition ni de « joué » tant qu'il n'est pas rétabli.
  const cancelled = Boolean(match.cancelledAt);
  const locked = readOnly || cancelled;
  const assignedPlayerIds = new Set(match.lineup.map((assignment) => assignment.playerId));
  const concernedRoster = teamRoster(match);
  const selectionChanged = JSON.stringify(selection) !== JSON.stringify(match.selectedPlayerIds ?? null);
  const canFinalize = canFinalizeMatchPlan(toPlan(match));
  // Joueurs de la feuille de match, titulaires puis remplaçants : ceux à qui attribuer buts et passes (à défaut, les joueurs concernés).
  const sheetPlayers = [
    ...match.lineup.map((assignment) => ({ id: assignment.playerId, name: assignment.playerName })),
    ...match.substitutePlayerIds.flatMap((playerId) => {
      const player = roster.find((candidate) => candidate.id === playerId);
      return player ? [{ id: player.id, name: player.name }] : [];
    }),
  ];
  // Autant de pastilles que le maximum autorisé pour ce format de jeu (voir maxSubstitutes),
  // vides tant qu'aucun remplaçant n'y est affecté -- même langage visuel que le terrain (pastille
  // vide/pleine), voir setBenchSlot ci-dessus. S'il y a déjà plus de remplaçants enregistrés que ce
  // maximum (composition faite avant l'introduction du plafond), une pastille de plus par joueur en
  // trop plutôt que d'en perdre l'affichage.
  const benchSlots: Array<string | null> = Array.from(
    { length: Math.max(maxSubstitutes(gameFormat), match.substitutePlayerIds.length) },
    (_, index) => match.substitutePlayerIds[index] ?? null,
  );

  return (
    <main className="match-shell">
      <header className="page-header match-header">
        <div>
          <span className="eyebrow light">{cancelled ? "MATCH" : match.status === "played" ? "MATCH JOUÉ" : "PRÉPARATION DU MATCH"}</span>
          <h1 title={match.opponent}>
            {match.opponent} {match.fromFeed && <span className="match-status match-status-feed">Calendrier</span>}
          </h1>
          <p title={`${withTimes(match.dateLabel, match.kickoffTime, match.endTime)} · ${venueLabel[match.venue]} · Foot à ${match.gameFormat}`}>
            {withTimes(match.dateLabel, match.kickoffTime, match.endTime)} · {venueLabel[match.venue]} · Foot à {match.gameFormat}
          </p>
        </div>
      </header>

      {/* Même ordre que la fiche match de l'app Coach : lieu, joueurs concernés, convocation, résultat,
          composition (facultative, repliée), analyse, puis « Marquer comme joué ». */}
      <section className="match-content event-sheet">
        {cancelled && <CancelledBanner note={match.cancellationNote} />}
        <div className="event-card">
          <h2>Infos pratiques</h2>
          {match.fromFeed && <p className="match-slot-hint">Date, heure de fin et lieu viennent du calendrier abonné.</p>}
          <form className="match-details-form" onSubmit={saveDetails}>
            <label>
              <span>Date et heure du match</span>
              <input
                disabled={locked || match.fromFeed}
                onChange={(event) => {
                  setDate(event.target.value);
                  setDetailsFeedback("");
                }}
                type="datetime-local"
                value={date}
              />
            </label>
            <label>
              <span>Heure de fin</span>
              <input
                disabled={locked || match.fromFeed}
                onChange={(event) => {
                  setEndTime(event.target.value);
                  setDetailsFeedback("");
                }}
                type="time"
                value={endTime}
              />
            </label>
            <label>
              <span>Rendez-vous, minutes avant le match</span>
              <input
                disabled={locked}
                min={0}
                onChange={(event) => {
                  setMeetingOffsetMinutes(event.target.value);
                  setDetailsFeedback("");
                }}
                placeholder="Ex. 30"
                type="number"
                value={meetingOffsetMinutes}
              />
              {match.meetingTime && <span className="match-slot-hint">Rendez-vous calculé : {match.meetingTime}</span>}
            </label>
            <div className="match-details-field">
              <span>Lieu</span>
              {cancelled || match.fromFeed ? (
                <p className="event-readonly">{location || "Lieu non renseigné"}</p>
              ) : (
                <PlaceInput
                  onChange={(value) => {
                    setLocation(value);
                    setDetailsFeedback("");
                  }}
                  value={location}
                />
              )}
            </div>
            <label>
              <span>Description</span>
              <textarea
                disabled={locked}
                onChange={(event) => {
                  setDescription(event.target.value);
                  setDetailsFeedback("");
                }}
                value={description}
              />
            </label>
            {!cancelled && (
              <button className="match-details-save" disabled={savingDetails} type="submit">
                {savingDetails ? "Enregistrement…" : "Enregistrer"}
              </button>
            )}
            {detailsFeedback && (
              <p className="match-convocation-feedback" role="status">
                {detailsFeedback}
              </p>
            )}
          </form>
        </div>

        {!locked && (
          <CollapsibleSection summary={selectionSummary(selection, roster.length)} title="Joueurs concernés">
            <ConcernedPlayersPicker
              hint="Seuls les joueurs cochés voient le match, reçoivent la convocation et entrent dans la composition."
              onChange={(value) => {
                setSelection(value);
                setSelectionFeedback(null);
              }}
              roster={roster}
              value={selection}
            />
            {selectionChanged && (
              <button className="match-details-save" disabled={savingSelection || selection?.length === 0} onClick={saveSelection} type="button">
                {savingSelection ? "Enregistrement…" : "Enregistrer les joueurs concernés"}
              </button>
            )}
            {selectionFeedback && <p className="match-convocation-feedback">{selectionFeedback}</p>}
          </CollapsibleSection>
        )}

        <div className="event-card">
          <h2>{cancelled ? "Annulation" : "Convocation"}</h2>
          {/* Annulé : ni convocation, ni présents / absents. */}
          {!cancelled && (
            <ConvocationActions
              attendance={match.attendance}
              canSend={!locked}
              convokeUrl={`/api/matches/${matchId}/convoke`}
              convokedAt={match.convokedAt ?? null}
              meetingAt={match.date}
              onAttendanceSaved={(body) => {
                const saved = body.match as { attendance?: MatchRecord["attendance"] } | undefined;
                setMatch((current) => (current && saved ? { ...current, attendance: saved.attendance } : current));
              }}
              onSent={refreshMatch}
              roster={roster}
              scheduledText={
                match.visibleBeforeConvocation
                  ? "Les joueurs concernés voient le match sans pouvoir répondre tant que la convocation n’est pas envoyée."
                  : "Les joueurs ne voient pas encore le match : il apparaîtra à l’envoi de la convocation."
              }
              selectedPlayerIds={match.selectedPlayerIds}
              validateUrl={readOnly ? `/api/matches/${matchId}/attendance` : undefined}
            />
          )}
          {!cancelled && !locked && !match.convokedAt && (
            <MatchConvocationPlanning
              matchId={matchId}
              onChange={(state) => setMatch((current) => (current ? { ...current, ...state } : current))}
              value={{ visibleBeforeConvocation: match.visibleBeforeConvocation === true, convocationScheduledAt: match.convocationScheduledAt ?? null }}
            />
          )}
        </div>

        {readOnly && (
          <CollapsibleSection
            summary={match.goalsFor != null && match.goalsAgainst != null ? `${match.goalsFor} - ${match.goalsAgainst}` : "Pas encore saisi"}
            title="Résultat du match"
          >
            <MatchResultForm
              goalsAgainst={match.goalsAgainst ?? null}
              goalsFor={match.goalsFor ?? null}
              matchId={matchId}
              playerStats={match.playerStats ?? []}
              players={
                sheetPlayers.length > 0
                  ? sheetPlayers
                  : concernedPlayers(roster, match.selectedPlayerIds ?? null).map((player) => ({ id: player.id, name: player.name }))
              }
            />
          </CollapsibleSection>
        )}

        {/* Rien à préparer pour un match annulé. */}
        {!cancelled && (
          <CollapsibleSection
            summary={match.lineup.length > 0 ? `${match.lineup.length} titulaires · ${match.substitutePlayerIds.length} remplaçants` : "Facultative"}
            title="Composition"
          >
            {!locked && (
              <div className="competition-lineup-selects">
                <label className="match-game-format-picker">
                  <span>Format de jeu</span>
                  <select onChange={(event) => changeGameFormat(Number(event.target.value) as GameFormat)} value={gameFormat}>
                    {gameFormats.map((format) => (
                      <option key={format} value={format}>
                        Foot à {format}
                      </option>
                    ))}
                  </select>
                </label>
                {formations.length > 1 && (
                  <label className="match-game-format-picker">
                    <span>Formation</span>
                    <select onChange={(event) => changeFormation(event.target.value)} value={match.formationId}>
                      {formations.map((formation) => (
                        <option key={formation.id} value={formation.id}>
                          {formation.label}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
              </div>
            )}
            <div className="competition-lineup">
              <MatchPitch
                captainPlayerId={match.captainPlayerId}
                lineup={match.lineup}
                onLineupMove={locked ? undefined : (lineup) => persistLineup({ ...toPlan(match), lineup })}
                onSlotAssign={locked ? undefined : assignSlot}
                onCaptainChange={locked ? undefined : (playerId) => setCaptainPlayer(playerId ?? "")}
                onSlotClear={locked ? undefined : (slotId) => assignSlot(slotId, "")}
                roster={concernedRoster}
                slots={slots}
                substitutePlayerIds={match.substitutePlayerIds}
              />
            </div>
            {!locked && <p className="match-slot-hint">Touche un poste sur le terrain pour y placer un joueur, le changer ou le retirer.</p>}

            <section aria-labelledby="match-bench-title" className="match-bench">
              <h2 id="match-bench-title">Remplaçants {locked ? "" : `(max. ${maxSubstitutes(gameFormat)})`}</h2>
              <div aria-label="Remplaçants" className="match-bench-tokens" role="group">
                {benchSlots.map((playerId, index) => {
                  const player = playerId ? roster.find((candidate) => candidate.id === playerId) : null;
                  const label = player ? `Remplaçant : ${player.name}` : "Remplaçant : aucun joueur, toucher pour affecter";

                  return (
                    <div aria-label={label} className={`match-pitch-token ${player ? "filled" : "empty"}`} key={index}>
                      {!locked && <button aria-label={label} className="match-pitch-token-hit" onClick={() => setPickingBenchIndex(index)} type="button" />}
                      <span aria-hidden="true">{player ? initials(player.name) : "+"}</span>
                      <span aria-hidden="true" className="match-pitch-token-name">
                        {player ? firstName(player.name) : "Libre"}
                      </span>
                    </div>
                  );
                })}
              </div>
              {pickingBenchIndex !== null && (
                <PlayerPicker
                  currentPlayerId={benchSlots[pickingBenchIndex] ?? null}
                  onClear={() => {
                    setBenchSlot(pickingBenchIndex, "");
                    setPickingBenchIndex(null);
                  }}
                  onClose={() => setPickingBenchIndex(null)}
                  onPick={(playerId) => {
                    setBenchSlot(pickingBenchIndex, playerId);
                    setPickingBenchIndex(null);
                  }}
                  // Une place déjà occupée ne propose que « Retirer du banc » (voir setBenchSlot).
                  clearLabel="Retirer du banc"
                  currentPlayerName={roster.find((candidate) => candidate.id === benchSlots[pickingBenchIndex])?.name}
                  players={benchSlots[pickingBenchIndex] ? [] : concernedRoster.filter((candidate) => !match.substitutePlayerIds.includes(candidate.id))}
                  statusOf={(playerId) => (assignedPlayerIds.has(playerId) ? "déjà titulaire" : null)}
                  title="Choisir un remplaçant"
                />
              )}
            </section>
          </CollapsibleSection>
        )}

        {!cancelled && (
          <MatchAnalysis
            formationId={match.formationId}
            gameFormat={gameFormat}
            key={`${match.gameFormat}-${match.formationId}`}
            matchId={matchId}
            opponentFormationId={match.opponentFormationId ?? null}
          />
        )}

        {!locked && concernedRoster.length > 0 && (
          <CollapsibleSection summary={`${concernedRoster.length - absentPlayerIds.size} présents sur ${concernedRoster.length}`} title="Présence">
            <p className="match-slot-hint event-hint">Décoche les joueurs absents : la présence est enregistrée quand tu marques le match comme joué.</p>
            <ul className="match-attendance-list">
              {concernedRoster.map((player) => {
                const present = !absentPlayerIds.has(player.id);
                // Réponse déjà laissée par le joueur/tuteur à sa convocation : motif et commentaire éventuel.
                const rsvp = match.attendance?.find((entry) => entry.playerId === player.id);
                return (
                  <li key={player.id}>
                    <label className={present ? "" : "absent"}>
                      <input checked={present} onChange={() => toggleAttendance(player.id)} type="checkbox" />
                      {player.name}
                    </label>
                    {rsvp?.status && rsvp.status !== "present" && (
                      <p className="match-attendance-rsvp">
                        {attendanceStatusLabels[rsvp.status]}
                        {rsvp.comment && <> — « {rsvp.comment} »</>}
                      </p>
                    )}
                  </li>
                );
              })}
            </ul>
          </CollapsibleSection>
        )}

        {saveError && (
          <p className="field-error" role="alert">
            {saveError}
          </p>
        )}

        {!locked && (
          <button className="continue-button event-wide" disabled={!canFinalize || finalizing} onClick={finalize} type="button">
            {finalizing ? "…" : "Marquer comme joué & observer"} <span aria-hidden="true">→</span>
          </button>
        )}
        {readOnly && (
          <Link className="continue-button event-wide" href={`/observation?type=match&matchId=${matchId}`}>
            Ajouter une observation <span aria-hidden="true">→</span>
          </Link>
        )}
        {readOnly && (
          <button className="match-details-save event-wide" disabled={finalizing} onClick={reopen} type="button">
            {finalizing ? "…" : "Rouvrir ce match"}
          </button>
        )}
        <div className="match-danger-zone event-wide">
          <h2>Annuler ou supprimer</h2>
          {!readOnly && (
            <CancelEventPanel
              cancellationNote={match.cancellationNote}
              cancelledAt={match.cancelledAt}
              hideState
              noun="le match"
              onChange={(state) => setMatch((current) => (current ? { ...current, ...state } : current))}
              url={`/api/matches/${matchId}/cancel`}
            />
          )}
          <button className="match-remove-button" disabled={finalizing} onClick={removeMatch} type="button">
            Supprimer le match
          </button>
        </div>
      </section>

      <Link className="back-link match-back-link" href="/match">
        Retour aux matchs
      </Link>
    </main>
  );
}

function toPlan(match: MatchRecord): MatchPlan {
  return {
    opponent: match.opponent,
    dateLabel: match.dateLabel,
    venue: match.venue,
    gameFormat: match.gameFormat as GameFormat,
    formationId: match.formationId,
    status: match.status,
    lineup: match.lineup,
    captainPlayerId: match.captainPlayerId,
    substitutePlayerIds: match.substitutePlayerIds,
  };
}
