"use client";

import { playerPositionCodes, playerPositions } from "@evolyfoot/domain";
import Link from "next/link";
import { useEffect, useState, type ChangeEvent, type FormEvent } from "react";
import { PencilIcon, TrashIcon } from "../icons";
import { resizeImageToDataUrl } from "../image-resize";
import { useNotifications } from "../notification-bell";
import { SidebarNav } from "../sidebar-nav";
import { TeamCrest } from "../team-crest";
import type { GameFormat } from "@evolyfoot/domain";
import { TeamLineup } from "./team-lineup";
import { sharedGet } from "../shared-get";

interface RosterPlayer {
  id: string;
  firstName: string;
  lastName: string;
  name: string;
  photo?: string | null;
  position?: string | null;
  jerseyNumber?: string | null;
}

// Groupes de la liste, dans l’ordre du terrain ; « Sans poste » recueille les joueurs dont la fiche
// n’indique pas encore de poste.
const positionGroups: ReadonlyArray<{ key: string; label: string }> = [
  ...playerPositions.map((position) => ({ key: position, label: position })),
  { key: "", label: "Sans poste" },
];

function groupOf(player: RosterPlayer): string {
  return player.position && (playerPositions as readonly string[]).includes(player.position) ? player.position : "";
}

function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  return (
    parts
      .slice(0, 2)
      .map((part) => part[0]!.toUpperCase())
      .join("") || "?"
  );
}

interface TeamSummary {
  name: string;
  ageGroup: string;
  gameFormat: number;
  playerCount: number;
  logo?: string | null;
  calendarFeedUrl?: string | null;
}

async function readErrorMessage(response: Response): Promise<string> {
  const body = await response.json().catch(() => ({}));
  return typeof body.error === "string" ? body.error : "Une erreur est survenue.";
}

export function RosterView() {
  const [logoBusy, setLogoBusy] = useState(false);
  // Retrait d'un joueur en deux temps : la croix demande confirmation au lieu de supprimer tout de suite.
  const [confirmingRemoveId, setConfirmingRemoveId] = useState<string | null>(null);
  const [logoError, setLogoError] = useState("");
  const [authenticated, setAuthenticated] = useState<boolean | undefined>(undefined);
  const [team, setTeam] = useState<TeamSummary | null>(null);
  const [feedUrlInput, setFeedUrlInput] = useState("");
  const [feedUrlBusy, setFeedUrlBusy] = useState(false);
  const [feedUrlError, setFeedUrlError] = useState("");

  // Choisit (data URL) ou retire (null) le logo de l'équipe.
  async function saveLogo(logo: string | null) {
    setLogoBusy(true);
    setLogoError("");
    try {
      const response = await fetch("/api/team/logo", { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ logo }) });
      if (!response.ok) {
        setLogoError(await readErrorMessage(response));
        return;
      }
      const body = await response.json();
      setTeam((current) => (current ? { ...current, logo: body.profile?.logo ?? null } : current));
    } catch {
      setLogoError("Une erreur est survenue.");
    } finally {
      setLogoBusy(false);
    }
  }

  async function chooseLogo(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    try {
      await saveLogo(await resizeImageToDataUrl(file, 256, "image/png"));
    } catch {
      setLogoError("Cette image n'a pas pu être lue.");
    }
  }

  // Choisit (URL) ou retire (null) le flux de calendrier abonné de l'équipe.
  async function saveCalendarFeedUrl(calendarFeedUrl: string | null) {
    setFeedUrlBusy(true);
    setFeedUrlError("");
    try {
      const response = await fetch("/api/team/calendar-feed", {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ calendarFeedUrl }),
      });
      if (!response.ok) {
        setFeedUrlError(await readErrorMessage(response));
        return;
      }
      const body = await response.json();
      const saved = body.profile?.calendarFeedUrl ?? null;
      setTeam((current) => (current ? { ...current, calendarFeedUrl: saved } : current));
      setFeedUrlInput(saved ?? "");
    } catch {
      setFeedUrlError("Une erreur est survenue.");
    } finally {
      setFeedUrlBusy(false);
    }
  }

  function submitCalendarFeedUrl(event: FormEvent) {
    event.preventDefault();
    void saveCalendarFeedUrl(feedUrlInput.trim() || null);
  }
  const [players, setPlayers] = useState<RosterPlayer[]>([]);
  // Joueurs dont un tuteur attend une réponse : pastille sur leur ligne.
  const [feed] = useNotifications();
  const [newFirstName, setNewFirstName] = useState("");
  const [newLastName, setNewLastName] = useState("");
  const [addError, setAddError] = useState("");
  const [adding, setAdding] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingFirstName, setEditingFirstName] = useState("");
  const [editingLastName, setEditingLastName] = useState("");
  const [rowError, setRowError] = useState<{ id: string; message: string } | null>(null);
  const [positionFilter, setPositionFilter] = useState<string | null>(null);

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

        const [teamResponse, rosterResponse] = await Promise.all([sharedGet("/api/team"), fetch("/api/roster")]);
        const teamBody = await teamResponse.json().catch(() => ({ profile: null }));
        const rosterBody = await rosterResponse.json().catch(() => ({ players: [] }));
        if (cancelled) {
          return;
        }
        setTeam(teamBody.profile ?? null);
        setFeedUrlInput(teamBody.profile?.calendarFeedUrl ?? "");
        setPlayers(rosterBody.players ?? []);
      } catch {
        if (!cancelled) {
          setAuthenticated(false);
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, []);

  async function addPlayer(event: FormEvent) {
    event.preventDefault();
    if (!newFirstName.trim() || !newLastName.trim()) {
      setAddError("Indique un prénom et un nom.");
      return;
    }

    setAdding(true);
    setAddError("");
    try {
      const response = await fetch("/api/roster", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ firstName: newFirstName, lastName: newLastName }),
      });
      if (!response.ok) {
        setAddError(await readErrorMessage(response));
        return;
      }
      const body = await response.json();
      setPlayers((current) => [...current, body.player]);
      setNewFirstName("");
      setNewLastName("");
    } catch {
      setAddError("Une erreur est survenue.");
    } finally {
      setAdding(false);
    }
  }

  function startEditing(player: RosterPlayer) {
    setEditingId(player.id);
    setEditingFirstName(player.firstName);
    setEditingLastName(player.lastName);
    setRowError(null);
  }

  async function confirmRename(playerId: string) {
    if (!editingFirstName.trim() || !editingLastName.trim()) {
      setRowError({ id: playerId, message: "Indique un prénom et un nom." });
      return;
    }

    try {
      const response = await fetch(`/api/roster/${playerId}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ firstName: editingFirstName, lastName: editingLastName }),
      });
      if (!response.ok) {
        setRowError({ id: playerId, message: await readErrorMessage(response) });
        return;
      }
      const body = await response.json();
      setPlayers((current) => current.map((player) => (player.id === playerId ? body.player : player)));
      setEditingId(null);
    } catch {
      setRowError({ id: playerId, message: "Une erreur est survenue." });
    }
  }

  async function removePlayer(playerId: string) {
    try {
      const response = await fetch(`/api/roster/${playerId}`, { method: "DELETE" });
      if (!response.ok) {
        setRowError({ id: playerId, message: await readErrorMessage(response) });
        return;
      }
      setPlayers((current) => current.filter((player) => player.id !== playerId));
    } catch {
      setRowError({ id: playerId, message: "Une erreur est survenue." });
    }
  }

  return (
    <>
      <SidebarNav />
      <main className="roster-shell">
        <header className="page-header roster-header">
          <div>
            <span className="eyebrow light">MON ÉQUIPE</span>
            <h1 title="Ton équipe.">Ton équipe.</h1>
            <p title="Tes joueurs par poste, avec leur numéro.">Tes joueurs par poste, avec leur numéro.</p>
          </div>
        </header>

        {authenticated === false && (
          <section className="roster-auth-required" role="status">
            <p>
              Connecte-toi pour gérer l’effectif de ton équipe.{" "}
              <Link className="inline-cta" href="/connexion">
                Se connecter →
              </Link>
            </p>
          </section>
        )}

        {authenticated && (
          <section className="roster-content roster-layout">
            <aside className="roster-side">
              <div className="roster-team-card">
                <TeamCrest logo={team?.logo} name={team?.name ?? "Équipe"} size={58} />
                <div>
                  <h2>{team?.name ?? "Mon équipe"}</h2>
                  {team ? (
                    <p className="roster-logo-actions">
                      <label className="inline-cta">
                        {logoBusy ? "Envoi…" : team.logo ? "Changer le logo" : "Choisir un logo"}
                        <input accept="image/*" className="visually-hidden" disabled={logoBusy} onChange={chooseLogo} type="file" />
                      </label>
                      {team.logo ? (
                        <button className="inline-cta" disabled={logoBusy} onClick={() => void saveLogo(null)} type="button">
                          Retirer
                        </button>
                      ) : null}
                    </p>
                  ) : null}
                  {logoError ? (
                    <p className="field-error" role="alert">
                      {logoError}
                    </p>
                  ) : null}
                  {team ? (
                    <p className="roster-team-summary">
                      {team.ageGroup} · Foot à {team.gameFormat} · {players.length} joueur{players.length > 1 ? "s" : ""} au total
                    </p>
                  ) : (
                    <p className="roster-no-team">
                      Configure d’abord ton équipe.{" "}
                      <Link className="inline-cta" href="/onboarding">
                        Configurer mon équipe →
                      </Link>
                    </p>
                  )}
                </div>
              </div>

              {team && (
                <form className="roster-calendar-feed" onSubmit={submitCalendarFeedUrl}>
                  <label htmlFor="roster-calendar-feed-url">Flux de calendrier (.ics)</label>
                  <p className="field-hint">
                    Les matchs d’un flux (ex. calendrier officiel de la ligue) sont ajoutés automatiquement, avec un repère « Flux » : leur date et leur lieu ne
                    sont plus modifiables à la main.
                  </p>
                  <div className="roster-add-row">
                    <input
                      disabled={feedUrlBusy}
                      id="roster-calendar-feed-url"
                      onChange={(event) => setFeedUrlInput(event.target.value)}
                      placeholder="https://…/calendrier.ics"
                      type="url"
                      value={feedUrlInput}
                    />
                    <button disabled={feedUrlBusy} type="submit">
                      {feedUrlBusy ? "Validation…" : "Valider le flux"}
                    </button>
                  </div>
                  {team.calendarFeedUrl ? (
                    <button className="inline-cta" disabled={feedUrlBusy} onClick={() => void saveCalendarFeedUrl(null)} type="button">
                      Retirer le flux
                    </button>
                  ) : null}
                  {feedUrlError ? (
                    <p className="field-error" role="alert">
                      {feedUrlError}
                    </p>
                  ) : null}
                </form>
              )}

              <TeamLineup gameFormat={(team?.gameFormat ?? 8) as GameFormat} players={players} />

              <span className="roster-side-title">OUTILS</span>
              <form className="roster-add-form" onSubmit={addPlayer}>
                <label htmlFor="roster-new-player-first-name">Ajouter un joueur</label>
                <div className="roster-add-row">
                  <input
                    id="roster-new-player-first-name"
                    onChange={(event) => setNewFirstName(event.target.value)}
                    placeholder="Prénom"
                    value={newFirstName}
                  />
                  <input aria-label="Nom" onChange={(event) => setNewLastName(event.target.value)} placeholder="Nom" value={newLastName} />
                  <button disabled={adding} type="submit">
                    {adding ? "Ajout…" : "Ajouter"}
                  </button>
                </div>
                {addError && <small className="field-error">{addError}</small>}
              </form>
              <nav aria-label="Outils de l’équipe" className="roster-tools">
                <Link href="/onboarding">
                  Modifier l’équipe <span aria-hidden="true">›</span>
                </Link>
                <Link href="/profil?onglet=equipe">
                  Staff et invitations <span aria-hidden="true">›</span>
                </Link>
                <Link href="/statistiques">
                  Statistiques de l’équipe <span aria-hidden="true">›</span>
                </Link>
                <Link href="/messagerie">
                  Messagerie <span aria-hidden="true">›</span>
                </Link>
              </nav>
            </aside>

            <div className="roster-main">
              <h2 className="roster-main-title">Tes joueurs ({players.length})</h2>
              <div aria-label="Filtrer par poste" className="roster-filters" role="group">
                {playerPositions.map((position) => (
                  <button
                    aria-pressed={positionFilter === position}
                    className={positionFilter === position ? "roster-filter active" : "roster-filter"}
                    key={position}
                    onClick={() => setPositionFilter((current) => (current === position ? null : position))}
                    type="button"
                  >
                    {position}
                  </button>
                ))}
              </div>

              {players.length === 0 && <p className="roster-empty">Aucun joueur pour l’instant.</p>}
              {positionGroups
                .filter((group) => positionFilter === null || group.key === positionFilter)
                .map((group) => {
                  const members = players
                    .filter((player) => groupOf(player) === group.key)
                    .sort((a, b) => (Number(a.jerseyNumber) || 99) - (Number(b.jerseyNumber) || 99) || a.name.localeCompare(b.name, "fr"));
                  if (members.length === 0) return null;
                  return (
                    <section aria-label={group.label} className="roster-group" key={group.key || "none"}>
                      <h3>{group.label}</h3>
                      <ul aria-label={`Effectif nominatif — ${group.label}`} className="roster-list">
                        {members.map((player) => (
                          <li className="roster-row" key={player.id}>
                            {editingId === player.id ? (
                              <>
                                <input
                                  aria-label={`Prénom de ${player.name}`}
                                  onChange={(event) => setEditingFirstName(event.target.value)}
                                  value={editingFirstName}
                                />
                                <input
                                  aria-label={`Nom de ${player.name}`}
                                  onChange={(event) => setEditingLastName(event.target.value)}
                                  value={editingLastName}
                                />
                                <div className="roster-row-actions">
                                  <button onClick={() => confirmRename(player.id)} type="button">
                                    Enregistrer
                                  </button>
                                  <button onClick={() => setEditingId(null)} type="button">
                                    Annuler
                                  </button>
                                </div>
                              </>
                            ) : (
                              <>
                                <Link className="roster-row-name" href={`/equipe/${player.id}`}>
                                  <span aria-hidden="true" className="roster-avatar">
                                    {player.photo ? (
                                      // eslint-disable-next-line @next/next/no-img-element
                                      <img alt="" src={player.photo} />
                                    ) : (
                                      initials(player.name)
                                    )}
                                  </span>
                                  <span className="roster-row-identity">
                                    <strong>{player.name}</strong>
                                    {feed.pendingTutorPlayerIds.includes(player.id) && <span className="roster-tutor-request">Demande de tuteur</span>}
                                    <small>
                                      {group.key
                                        ? `${group.key} (${playerPositionCodes[group.key as keyof typeof playerPositionCodes]})`
                                        : "Poste à renseigner"}
                                    </small>
                                  </span>
                                  <span aria-hidden="true" className="roster-jersey">
                                    {player.jerseyNumber || "–"}
                                  </span>
                                </Link>
                                {confirmingRemoveId === player.id ? (
                                  <div className="roster-row-confirm" role="group" aria-label={`Retirer ${player.name} de l'équipe ?`}>
                                    <span>Retirer de l&apos;équipe ?</span>
                                    <button
                                      className="roster-remove-confirm"
                                      onClick={() => {
                                        setConfirmingRemoveId(null);
                                        void removePlayer(player.id);
                                      }}
                                      type="button"
                                    >
                                      Retirer
                                    </button>
                                    <button onClick={() => setConfirmingRemoveId(null)} type="button">
                                      Annuler
                                    </button>
                                  </div>
                                ) : (
                                  <div className="roster-row-actions">
                                    <button aria-label={`Renommer ${player.name}`} onClick={() => startEditing(player)} title="Renommer" type="button">
                                      <PencilIcon />
                                    </button>
                                    <button
                                      aria-label={`Retirer ${player.name}`}
                                      className="roster-remove"
                                      onClick={() => setConfirmingRemoveId(player.id)}
                                      title="Retirer"
                                      type="button"
                                    >
                                      <TrashIcon />
                                    </button>
                                  </div>
                                )}
                              </>
                            )}
                            {rowError?.id === player.id && <small className="field-error">{rowError.message}</small>}
                          </li>
                        ))}
                      </ul>
                    </section>
                  );
                })}
            </div>
          </section>
        )}
      </main>
    </>
  );
}
