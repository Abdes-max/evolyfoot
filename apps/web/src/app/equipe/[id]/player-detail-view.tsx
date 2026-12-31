"use client";

import {
  applyVisionRatings,
  buildPlayerEvaluationSeasons,
  evaluationEntryAspects,
  isObservationGridAspect,
  observationGridAspects,
  playerEvaluationAspectLabels,
  playerEvaluationAspects,
  playerEvaluationMaxPerSeason,
  playerEvaluationMaxScore,
  playerEvaluationMinScore,
  playerEvaluationScaleHeaders,
  playerOverallScore,
  playerFeet,
  playerPositions,
  playerCompetitionGames,
  playerMatchGames,
  playerSeasonTotals,
  restoreManualScores,
  seasonStartDate,
  visionOriginLabel,
  withoutVisionTest,
  type PlayerEvaluationScores,
  type PlayerCompetitionGame,
  type PlayerSeasonTotals,
  type VisionEntry,
  type VisionRatings,
  type VisionTests,
} from "@evolyfoot/domain";
import Link from "next/link";
import { Fragment, useEffect, useRef, useState, type ChangeEvent, type FormEvent } from "react";
import { RadarChart } from "../../charts";
import { colorForEvaluation, defaultComparedEvaluationIds, evaluationLabel } from "../../evaluation-colors";
import { EvaluationSeasonsTable } from "../../evaluation-seasons-table";
import { resizeImageToDataUrl } from "../../image-resize";
import { cutoutPhoto } from "../../photo-cutout";
import { PhotoChoice } from "../../photo-choice";
import { MessagingThread } from "../../messaging-thread";
import { PlayerCard } from "../../player-card";
import { PrintButton } from "../../print-button";
import { ObservationGrid } from "./observation-grid";
import { VisionChoice } from "./vision-choice";
import { TutorAccess } from "./tutor-access";
import { sharedGet } from "../../shared-get";
import { SnackbarMessage } from "../../snackbar";

interface Player {
  id: string;
  firstName: string;
  lastName: string;
  name: string;
  photo: string | null;
  birthDate: string | null;
  phone: string | null;
  email: string | null;
  position: string | null;
  jerseyNumber: string | null;
  preferredFoot: string | null;
  strengths: string | null;
  workAreas: string | null;
}

interface Evaluation {
  source?: "coach" | "player";
  id: string;
  playerId: string;
  scores: PlayerEvaluationScores;
  visionTests?: VisionTests;
  createdAt: string;
}

const radarAxes = playerEvaluationAspects.map((aspect) => ({ key: aspect, label: playerEvaluationAspectLabels[aspect] }));

function midpointScores(): PlayerEvaluationScores {
  const midpoint = Math.round((playerEvaluationMinScore + playerEvaluationMaxScore) / 2);
  return Object.fromEntries(playerEvaluationAspects.map((aspect) => [aspect, midpoint])) as PlayerEvaluationScores;
}

function formatDate(iso: string): string {
  const parsed = new Date(iso);
  return Number.isNaN(parsed.getTime()) ? iso : parsed.toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric" });
}

function formatBirthDate(value: string | null): string {
  if (!value) {
    return "—";
  }
  const parsed = new Date(`${value}T00:00:00`);
  return Number.isNaN(parsed.getTime()) ? value : parsed.toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric" });
}

// Assez de détail pour un détourage net, sans alourdir la fiche (PNG sans fond ~ 150 Ko).
const playerPhotoMaxSide = 400;

type DetailForm = {
  firstName: string;
  lastName: string;
  birthDate: string;
  phone: string;
  email: string;
  position: string;
  jerseyNumber: string;
  preferredFoot: string;
  strengths: string;
  workAreas: string;
};

const emptyDetailForm: DetailForm = {
  firstName: "",
  lastName: "",
  birthDate: "",
  phone: "",
  email: "",
  position: "",
  jerseyNumber: "",
  preferredFoot: "",
  strengths: "",
  workAreas: "",
};

export function PlayerDetailView({ playerId }: { playerId: string }) {
  const [status, setStatus] = useState<"loading" | "ready" | "not-found" | "unauthenticated">("loading");
  const [player, setPlayer] = useState<Player | null>(null);
  const [evaluations, setEvaluations] = useState<Evaluation[]>([]);
  const [season, setSeason] = useState<PlayerSeasonTotals>({ matches: 0, goals: 0, assists: 0 });
  const [competitionGames, setCompetitionGames] = useState<PlayerCompetitionGame[]>([]);

  const [editing, setEditing] = useState(false);
  const [form, setForm] = useState<DetailForm>(emptyDetailForm);
  const [savingDetails, setSavingDetails] = useState(false);
  const [detailsError, setDetailsError] = useState("");
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [photoBusy, setPhotoBusy] = useState(false);
  // Photo choisie, en attente du choix « sans fond » / « avec le fond ».
  const [photoChoice, setPhotoChoice] = useState<{ original: string; cutout: string } | null>(null);

  const [newScores, setNewScores] = useState<PlayerEvaluationScores>(midpointScores);
  // Vide en mode manuel.
  const [vision, setVision] = useState<VisionEntry | null>(null);
  const [newDate, setNewDate] = useState(() => new Date().toISOString().slice(0, 10));
  // Non-vide = le formulaire modifie cette évaluation existante plutôt que d'en créer une
  // nouvelle (PATCH au lieu de POST, voir saveEvaluation).
  const [editingEvaluationId, setEditingEvaluationId] = useState<string | null>(null);
  // Change à chaque évaluation commencée : les grilles d’observation repartent vides.
  const [gridSession, setGridSession] = useState(0);
  const [addingEvaluation, setAddingEvaluation] = useState(false);
  const [evaluationError, setEvaluationError] = useState("");
  // Évaluations superposées sur le radar (voir RadarChart.series) -- les dernières de chaque source y sont
  // par défaut, comparer les autres est un choix explicite plutôt qu'un graphe surchargé d'emblée.
  const [comparedEvaluationIds, setComparedEvaluationIds] = useState<ReadonlySet<string>>(new Set());

  useEffect(() => {
    let cancelled = false;

    (async () => {
      try {
        const sessionResponse = await sharedGet("/api/auth/session");
        const sessionBody = await sessionResponse.json().catch(() => ({ educator: null }));
        if (cancelled) {
          return;
        }
        if (!sessionBody.educator) {
          setStatus("unauthenticated");
          return;
        }
        const [rosterResponse, evaluationsResponse, matchesResponse, tournamentsResponse, plateauxResponse] = await Promise.all([
          fetch("/api/roster"),
          fetch(`/api/player-evaluations?playerId=${encodeURIComponent(playerId)}`, { headers: playerEvaluationScaleHeaders }),
          fetch("/api/matches"),
          fetch("/api/tournaments"),
          fetch("/api/plateaux"),
        ]);
        const rosterBody = await rosterResponse.json().catch(() => ({ players: [] }));
        const evaluationsBody = await evaluationsResponse.json().catch(() => ({ evaluations: [] }));
        const matchesBody = await matchesResponse.json().catch(() => ({ matches: [] }));
        const tournamentsBody = await tournamentsResponse.json().catch(() => ({ tournaments: [] }));
        const plateauxBody = await plateauxResponse.json().catch(() => ({ plateaux: [] }));
        if (cancelled) {
          return;
        }
        const found: Player | undefined = (rosterBody.players ?? []).find((candidate: Player) => candidate.id === playerId);
        if (!found) {
          setStatus("not-found");
          return;
        }
        setPlayer(found);
        const competitions = [...(tournamentsBody.tournaments ?? []), ...(plateauxBody.plateaux ?? [])];
        setSeason(playerSeasonTotals(matchesBody.matches ?? [], playerId, competitions));
        setCompetitionGames([...playerMatchGames(matchesBody.matches ?? [], playerId), ...playerCompetitionGames(competitions, playerId)]);
        const loadedEvaluations: Evaluation[] = evaluationsResponse.ok ? (evaluationsBody.evaluations ?? []) : [];
        setEvaluations(loadedEvaluations);
        setComparedEvaluationIds(defaultComparedEvaluationIds(loadedEvaluations));
        setStatus("ready");
      } catch {
        if (!cancelled) {
          setStatus("not-found");
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [playerId]);

  function startEditing() {
    if (!player) {
      return;
    }
    setForm({
      firstName: player.firstName,
      lastName: player.lastName,
      birthDate: player.birthDate ?? "",
      phone: player.phone ?? "",
      email: player.email ?? "",
      position: player.position ?? "",
      jerseyNumber: player.jerseyNumber ?? "",
      preferredFoot: player.preferredFoot ?? "",
      strengths: player.strengths ?? "",
      workAreas: player.workAreas ?? "",
    });
    setDetailsError("");
    setEditing(true);
  }

  async function patchPlayer(patch: Record<string, string | null>): Promise<boolean> {
    const response = await fetch(`/api/roster/${playerId}`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(patch),
    });
    const body = await response.json().catch(() => ({}));
    if (!response.ok) {
      setDetailsError(typeof body.error === "string" ? body.error : "L’enregistrement a échoué.");
      return false;
    }
    setPlayer(body.player);
    return true;
  }

  async function saveDetails(event: FormEvent) {
    event.preventDefault();
    if (!form.firstName.trim() || !form.lastName.trim()) {
      setDetailsError("Le prénom et le nom ne peuvent pas être vides.");
      return;
    }
    setSavingDetails(true);
    setDetailsError("");
    const ok = await patchPlayer({
      firstName: form.firstName,
      lastName: form.lastName,
      birthDate: form.birthDate || null,
      phone: form.phone || null,
      email: form.email || null,
      position: form.position || null,
      jerseyNumber: form.jerseyNumber || null,
      preferredFoot: form.preferredFoot || null,
      strengths: form.strengths || null,
      workAreas: form.workAreas || null,
    });
    setSavingDetails(false);
    if (ok) {
      setEditing(false);
    }
  }

  async function onPhotoChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) {
      return;
    }
    setPhotoBusy(true);
    setDetailsError("");
    try {
      const dataUrl = await resizeImageToDataUrl(file, playerPhotoMaxSide);
      const cutout = await cutoutPhoto(dataUrl);
      if (cutout) {
        setPhotoChoice({ original: dataUrl, cutout });
      } else {
        await patchPlayer({ photo: dataUrl });
      }
    } catch {
      setDetailsError("Impossible de traiter cette image.");
    } finally {
      setPhotoBusy(false);
    }
  }

  async function removePhoto() {
    setPhotoBusy(true);
    await patchPlayer({ photo: null });
    setPhotoBusy(false);
  }

  function startEditingEvaluation(evaluation: Evaluation) {
    setEditingEvaluationId(evaluation.id);
    setGridSession((current) => current + 1);
    setNewScores(evaluation.scores);
    const tests = evaluation.visionTests ?? {};
    const ratings = Object.fromEntries(
      Object.entries(tests).map(([aspect, testedAt]) => [aspect, { score: evaluation.scores[aspect as keyof VisionTests]!, testedAt }]),
    ) as VisionRatings;
    setVision(Object.keys(tests).length > 0 ? { ratings, tests, manual: evaluation.scores } : null);
    setNewDate(evaluation.createdAt.slice(0, 10));
    setEvaluationError("");
  }

  function cancelEditingEvaluation() {
    setEditingEvaluationId(null);
    setGridSession((current) => current + 1);
    setNewScores(midpointScores());
    setVision(null);
    setNewDate(new Date().toISOString().slice(0, 10));
    setEvaluationError("");
  }

  function chooseVision(ratings: VisionRatings | null) {
    if (ratings) {
      const applied = applyVisionRatings(newScores, ratings);
      setVision({ ratings, tests: applied.tests, manual: newScores });
      setNewScores(applied.scores);
    } else if (vision) {
      setNewScores(restoreManualScores(newScores, vision.manual));
      setVision(null);
    }
  }

  function toggleCompare(evaluationId: string) {
    setComparedEvaluationIds((current) => {
      const next = new Set(current);
      if (next.has(evaluationId)) {
        next.delete(evaluationId);
      } else {
        next.add(evaluationId);
      }
      return next;
    });
  }

  async function saveEvaluation(event: FormEvent) {
    event.preventDefault();
    setAddingEvaluation(true);
    setEvaluationError("");
    try {
      const editingId = editingEvaluationId;
      const response = editingId
        ? await fetch(`/api/player-evaluations/${editingId}`, {
            method: "PATCH",
            headers: { "content-type": "application/json", ...playerEvaluationScaleHeaders },
            body: JSON.stringify({ scores: newScores, visionTests: vision?.tests ?? {}, date: new Date(newDate).toISOString() }),
          })
        : await fetch("/api/player-evaluations", {
            method: "POST",
            headers: { "content-type": "application/json", ...playerEvaluationScaleHeaders },
            body: JSON.stringify({ playerId, scores: newScores, visionTests: vision?.tests ?? {}, date: new Date(newDate).toISOString() }),
          });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) {
        setEvaluationError(typeof body.error === "string" ? body.error : "L’enregistrement a échoué.");
        return;
      }
      setEvaluations((current) => {
        const next = editingId ? current.filter((evaluation) => evaluation.id !== editingId) : current;
        // Toujours re-triée par date décroissante : modifier la date d'une évaluation peut
        // changer sa place dans l'historique, pas seulement sa note.
        return [...next, body.evaluation].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      });
      cancelEditingEvaluation();
    } catch {
      setEvaluationError("L’enregistrement a échoué, réessaie.");
    } finally {
      setAddingEvaluation(false);
    }
  }

  async function removeEvaluation(evaluationId: string) {
    setEvaluations((current) => current.filter((evaluation) => evaluation.id !== evaluationId));
    setComparedEvaluationIds((current) => {
      if (!current.has(evaluationId)) {
        return current;
      }
      const next = new Set(current);
      next.delete(evaluationId);
      return next;
    });
    if (editingEvaluationId === evaluationId) {
      cancelEditingEvaluation();
    }
    try {
      await fetch(`/api/player-evaluations/${evaluationId}`, { method: "DELETE" });
    } catch {
      // La liste reflète déjà l'intention ; rien de critique si la suppression réseau échoue.
    }
  }

  const latest = evaluations[0];
  const coachEvaluations = evaluations.filter((evaluation) => evaluation.source !== "player");
  // La limite d'historique est par saison : les évaluations des saisons passées ne comptent plus.
  const currentSeasonStart = seasonStartDate(new Date()).getTime();
  const currentSeasonCount = coachEvaluations.filter((evaluation) => new Date(evaluation.createdAt).getTime() >= currentSeasonStart).length;
  const evaluationSeasons = buildPlayerEvaluationSeasons(evaluations);

  return (
    <main className="player-shell">
      <header className="page-header player-header">
        <div>
          <span className="eyebrow light">Fiche joueur</span>
          <h1 title={player?.name ?? "Joueur"}>{player?.name ?? "Joueur"}</h1>
          <p title="Profil, coordonnées et suivi de progression.">Profil, coordonnées et suivi de progression.</p>
        </div>
        <div className="player-header-actions">
          <Link className="player-back" href="/equipe">
            ← Effectif
          </Link>
          {status === "ready" && <PrintButton label="Exporter le bilan en PDF" />}
        </div>
      </header>

      <section className="player-content">
        {status === "loading" && <p className="player-note">Chargement…</p>}
        {status === "unauthenticated" && (
          <p className="player-note">
            <Link href="/connexion">Connecte-toi</Link> pour voir cette fiche.
          </p>
        )}
        {status === "not-found" && (
          <p className="player-note">
            Joueur introuvable. <Link href="/equipe">Retour à l’effectif</Link>
          </p>
        )}

        {status === "ready" && player && (
          <>
            <div className="player-hero" data-number={player.jerseyNumber ?? ""}>
              <div className="player-card-column">
                <PlayerCard
                  jerseyNumber={player.jerseyNumber}
                  name={player.name}
                  photo={player.photo}
                  position={player.position}
                  preferredFoot={player.preferredFoot}
                  previousScores={coachEvaluations[1]?.scores ?? null}
                  scores={coachEvaluations[0]?.scores ?? null}
                  season={season}
                />
                <div className="player-photo-actions">
                  <button disabled={photoBusy} onClick={() => fileInputRef.current?.click()} type="button">
                    {photoBusy ? "Détourage…" : player.photo ? "Changer la photo" : "Ajouter une photo"}
                  </button>
                  {player.photo && (
                    <button disabled={photoBusy} onClick={removePhoto} type="button">
                      Retirer
                    </button>
                  )}
                  <input accept="image/*" className="visually-hidden" onChange={onPhotoChange} ref={fileInputRef} type="file" />
                </div>
                {photoChoice && (
                  <PhotoChoice
                    cutout={photoChoice.cutout}
                    onCancel={() => setPhotoChoice(null)}
                    onChoose={(photo) => {
                      setPhotoChoice(null);
                      void patchPlayer({ photo });
                    }}
                    original={photoChoice.original}
                  />
                )}
              </div>

              <div className="player-identity-body">
                {competitionGames.length > 0 && (
                  <details className="player-games">
                    <summary>
                      Matchs, tournois et plateaux ({competitionGames.length} rencontre{competitionGames.length > 1 ? "s" : ""})
                    </summary>
                    <ul>
                      {competitionGames.map((game, index) => (
                        <li key={`${game.competitionName}-${index}`}>
                          <strong>
                            {game.competitionName} · {game.dateLabel}
                          </strong>
                          <span>
                            contre {game.opponent}
                            {game.goalsFor !== null && game.goalsAgainst !== null ? ` (${game.goalsFor}-${game.goalsAgainst})` : ""} : {game.goals} but
                            {game.goals > 1 ? "s" : ""}, {game.assists} passe
                            {game.assists > 1 ? "s" : ""} déc.
                          </span>
                        </li>
                      ))}
                    </ul>
                  </details>
                )}
                <div className="player-block-head">
                  <h2>Profil et coordonnées</h2>
                  {!editing && (
                    <button className="player-edit" onClick={startEditing} type="button">
                      Modifier
                    </button>
                  )}
                </div>

                {editing ? (
                  <form className="player-form" onSubmit={saveDetails}>
                    <label>
                      <span>Prénom</span>
                      <input onChange={(event) => setForm({ ...form, firstName: event.target.value })} value={form.firstName} />
                    </label>
                    <label>
                      <span>Nom</span>
                      <input onChange={(event) => setForm({ ...form, lastName: event.target.value })} value={form.lastName} />
                    </label>
                    <label>
                      <span>Date de naissance</span>
                      <input onChange={(event) => setForm({ ...form, birthDate: event.target.value })} type="date" value={form.birthDate} />
                    </label>
                    <label>
                      <span>Téléphone (optionnel)</span>
                      <input onChange={(event) => setForm({ ...form, phone: event.target.value })} type="tel" value={form.phone} />
                    </label>
                    <label>
                      <span>E-mail (optionnel)</span>
                      <input onChange={(event) => setForm({ ...form, email: event.target.value })} type="email" value={form.email} />
                    </label>
                    <label>
                      <span>Poste</span>
                      <select onChange={(event) => setForm({ ...form, position: event.target.value })} value={form.position}>
                        <option value="">Non renseigné</option>
                        {playerPositions.map((position) => (
                          <option key={position}>{position}</option>
                        ))}
                      </select>
                    </label>
                    <label>
                      <span>Numéro</span>
                      <input
                        inputMode="numeric"
                        maxLength={2}
                        onChange={(event) => setForm({ ...form, jerseyNumber: event.target.value })}
                        value={form.jerseyNumber}
                      />
                    </label>
                    <label>
                      <span>Pied fort</span>
                      <select onChange={(event) => setForm({ ...form, preferredFoot: event.target.value })} value={form.preferredFoot}>
                        <option value="">Non renseigné</option>
                        {playerFeet.map((foot) => (
                          <option key={foot}>{foot}</option>
                        ))}
                      </select>
                    </label>
                    <label className="player-wide">
                      <span>Points forts</span>
                      <textarea maxLength={1000} onChange={(event) => setForm({ ...form, strengths: event.target.value })} rows={3} value={form.strengths} />
                    </label>
                    <label className="player-wide">
                      <span>Axes de travail</span>
                      <textarea maxLength={1000} onChange={(event) => setForm({ ...form, workAreas: event.target.value })} rows={3} value={form.workAreas} />
                    </label>
                    <div className="player-form-actions">
                      <button className="player-primary" disabled={savingDetails} type="submit">
                        Enregistrer
                      </button>
                      <button className="player-ghost" onClick={() => setEditing(false)} type="button">
                        Annuler
                      </button>
                    </div>
                  </form>
                ) : (
                  <dl className="player-grid">
                    <div>
                      <dt>Poste</dt>
                      <dd>{player.position ?? "—"}</dd>
                    </div>
                    <div>
                      <dt>Numéro</dt>
                      <dd>{player.jerseyNumber ?? "—"}</dd>
                    </div>
                    <div>
                      <dt>Pied fort</dt>
                      <dd>{player.preferredFoot ?? "—"}</dd>
                    </div>
                    <div>
                      <dt>Date de naissance</dt>
                      <dd>{formatBirthDate(player.birthDate)}</dd>
                    </div>
                    <div>
                      <dt>Téléphone</dt>
                      <dd>{player.phone ?? "—"}</dd>
                    </div>
                    <div>
                      <dt>E-mail</dt>
                      <dd>{player.email ?? "—"}</dd>
                    </div>
                    <div className="player-wide">
                      <dt>Points forts</dt>
                      <dd>{player.strengths ?? "—"}</dd>
                    </div>
                    <div className="player-wide">
                      <dt>Axes de travail</dt>
                      <dd>{player.workAreas ?? "—"}</dd>
                    </div>
                  </dl>
                )}
                <SnackbarMessage kind="error" onShown={setDetailsError} text={detailsError} />
              </div>
            </div>

            <div className="player-block">
              <div className="player-block-head">
                <h2>Évaluation</h2>
                <span className="player-count">
                  {currentSeasonCount}/{playerEvaluationMaxPerSeason} cette saison
                </span>
              </div>

              <div className="player-evaluation-layout">
                <div className="player-evaluation-radar player-evaluation-radar-big">
                  <RadarChart
                    axes={radarAxes}
                    max={playerEvaluationMaxScore}
                    min={playerEvaluationMinScore}
                    size={340}
                    series={
                      comparedEvaluationIds.size > 0
                        ? evaluations
                            .filter((evaluation) => comparedEvaluationIds.has(evaluation.id))
                            .map((evaluation) => ({
                              key: evaluation.id,
                              label: evaluationLabel(evaluation, formatDate(evaluation.createdAt)),
                              color: colorForEvaluation(evaluation.id, evaluations),
                              scores: evaluation.scores,
                            }))
                        : undefined
                    }
                    scores={comparedEvaluationIds.size === 0 ? (latest ? latest.scores : newScores) : undefined}
                  />
                  {comparedEvaluationIds.size === 0 && (
                    <p className="player-radar-caption">
                      {latest ? evaluationLabel(latest, formatDate(latest.createdAt)) : "Aperçu de la note en cours de saisie"}
                    </p>
                  )}
                </div>

                <div className="player-evaluation-columns">
                  <div className="print-hidden">
                    <h3>{editingEvaluationId ? "Modifier l’évaluation" : "Nouvelle évaluation"}</h3>
                    <form className="player-evaluation-form" onSubmit={saveEvaluation}>
                      <label className="player-evaluation-date">
                        <span>Date</span>
                        <input onChange={(event) => setNewDate(event.target.value)} required type="date" value={newDate} />
                      </label>
                      <VisionChoice chosen={vision !== null} onChange={chooseVision} playerId={playerId} />
                      {evaluationEntryAspects.map((aspect) => (
                        <Fragment key={`${gridSession}-${aspect}`}>
                          {aspect === observationGridAspects[0] && <h4 className="player-evaluation-group">Tactique et mental</h4>}
                          <div className="player-evaluation-row">
                            <span>
                              {playerEvaluationAspectLabels[aspect]}
                              {visionOriginLabel(vision, aspect) && <small>{visionOriginLabel(vision, aspect)}</small>}
                            </span>
                            <input
                              aria-label={playerEvaluationAspectLabels[aspect]}
                              max={playerEvaluationMaxScore}
                              min={playerEvaluationMinScore}
                              onChange={(event) => {
                                const score = Number(event.target.value);
                                setNewScores((current) => ({ ...current, [aspect]: score }));
                                setVision((current) => current && { ...current, tests: withoutVisionTest(current.tests, aspect) });
                              }}
                              type="range"
                              value={newScores[aspect] ?? midpointScores()[aspect]}
                            />
                            <strong>{newScores[aspect] ?? "–"}</strong>
                          </div>
                          {isObservationGridAspect(aspect) && (
                            <ObservationGrid aspect={aspect} onScore={(score) => setNewScores((current) => ({ ...current, [aspect]: score }))} />
                          )}
                        </Fragment>
                      ))}
                      <SnackbarMessage kind="error" onShown={setEvaluationError} text={evaluationError} />
                      <div className="player-evaluation-form-actions">
                        <button className="player-primary" disabled={addingEvaluation} type="submit">
                          {addingEvaluation ? "Enregistrement…" : editingEvaluationId ? "Enregistrer les modifications" : "Enregistrer cette évaluation"}
                        </button>
                        {editingEvaluationId && (
                          <button onClick={cancelEditingEvaluation} type="button">
                            Annuler
                          </button>
                        )}
                      </div>
                    </form>
                  </div>

                  <div>
                    <h3>Historique</h3>
                    {evaluations.length === 0 ? (
                      <p className="player-evaluation-empty">Aucune évaluation pour l’instant.</p>
                    ) : (
                      <ul className="player-evaluation-history">
                        {evaluations.map((evaluation) => {
                          const average = playerOverallScore(evaluation.scores);
                          const compared = comparedEvaluationIds.has(evaluation.id);
                          return (
                            <li key={evaluation.id}>
                              <label className="player-evaluation-compare">
                                <input checked={compared} onChange={() => toggleCompare(evaluation.id)} type="checkbox" />
                                <span
                                  aria-hidden="true"
                                  className="radar-chart-legend-dot"
                                  style={{ background: compared ? colorForEvaluation(evaluation.id, evaluations) : "transparent" }}
                                />
                              </label>
                              <div>
                                <strong>
                                  {evaluation.source === "player" ? "Auto-évaluation · " : ""}
                                  {formatDate(evaluation.createdAt)}
                                </strong>
                                <span>
                                  Moyenne {average}/{playerEvaluationMaxScore}
                                  {Object.keys(evaluation.visionTests ?? {}).length > 0 && ` · ${Object.keys(evaluation.visionTests!).length} par Vision`}
                                </span>
                              </div>
                              <div className="player-evaluation-history-actions">
                                {evaluation.source !== "player" && (
                                  <button onClick={() => startEditingEvaluation(evaluation)} type="button">
                                    Modifier
                                  </button>
                                )}
                                <button
                                  aria-label={`Retirer l’évaluation du ${formatDate(evaluation.createdAt)}`}
                                  onClick={() => removeEvaluation(evaluation.id)}
                                  type="button"
                                >
                                  Retirer
                                </button>
                              </div>
                            </li>
                          );
                        })}
                      </ul>
                    )}
                  </div>
                </div>
              </div>
            </div>

            {evaluationSeasons.length > 0 && (
              <div className="player-block">
                <div className="player-block-head">
                  <h2>Progression par saison</h2>
                </div>
                <p className="player-invite-lead">Moyenne des évaluations de l’éducateur, aspect par aspect, de la plus récente à la plus ancienne saison.</p>
                <EvaluationSeasonsTable seasons={evaluationSeasons} />
              </div>
            )}

            <div className="player-block print-hidden">
              <div className="player-block-head">
                <h2>Messages</h2>
              </div>
              <p className="player-invite-lead">Discussion avec {player.name} ou son tuteur.</p>
              <MessagingThread fetchUrl={`/api/roster/${playerId}/messages`} sendUrl={`/api/roster/${playerId}/messages`} viewerRole="coach" />
            </div>

            <TutorAccess playerId={player.id} playerName={player.name} />
          </>
        )}
      </section>
    </main>
  );
}
