"use client";

import { useEffect, useState, type FormEvent } from "react";
import { TrashIcon } from "../icons";
import { SnackbarMessage } from "../snackbar";

interface CalendarFeed {
  id: string;
  url: string;
  name: string;
  createdAt: string;
  lastSyncedAt: string | null;
  lastEventCount: number | null;
  lastError: string | null;
  upcomingMatchCount: number;
}

const dateFormat = new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "short", year: "numeric" });

async function errorOf(response: Response): Promise<string> {
  const body = await response.json().catch(() => null);
  return typeof body?.error === "string" ? body.error : "Une erreur est survenue.";
}

function syncStatus(feed: CalendarFeed): string {
  const upcoming = `${feed.upcomingMatchCount} match${feed.upcomingMatchCount > 1 ? "s" : ""} à venir`;
  return feed.lastSyncedAt ? `${upcoming} · synchronisé le ${dateFormat.format(new Date(feed.lastSyncedAt))}` : upcoming;
}

// Calendriers abonnés de l'équipe (FFF, ligue, district...) : ajout par lien .ics ou webcal://, suppression avec
// les matchs à venir qu'ils ont importés (les matchs joués sont gardés).
function plural(count: number, word: string): string {
  return `${count} ${word}${count > 1 ? "s" : ""}`;
}

export function CalendarFeeds() {
  const [feeds, setFeeds] = useState<CalendarFeed[] | null>(null);
  const [url, setUrl] = useState("");
  // « adding » ou l'id du calendrier en cours de suppression : chaque bouton montre son propre état.
  const [pending, setPending] = useState<string | null>(null);
  const [confirmingId, setConfirmingId] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  useEffect(() => {
    let cancelled = false;
    void fetch("/api/team/calendar-feeds")
      .then(async (response) => {
        const list: unknown = response.ok ? (await response.json()).feeds : null;
        return Array.isArray(list) ? (list as CalendarFeed[]) : [];
      })
      .catch(() => [])
      .then((list) => {
        if (!cancelled) setFeeds(list);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  async function add(event: FormEvent) {
    event.preventDefault();
    if (!url.trim() || pending) return;
    setPending("adding");
    setError("");
    setNotice("");
    try {
      const response = await fetch("/api/team/calendar-feeds", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ url: url.trim() }),
      });
      if (!response.ok) {
        setError(await errorOf(response));
        return;
      }
      const list: CalendarFeed[] = (await response.json()).feeds;
      const added = list.find((feed) => !feeds?.some((known) => known.id === feed.id));
      setFeeds(list);
      setUrl("");
      setNotice(
        added
          ? `« ${added.name} » ajouté : ${plural(added.upcomingMatchCount, "match")} à venir importé${added.upcomingMatchCount > 1 ? "s" : ""}.`
          : "Calendrier ajouté.",
      );
    } catch {
      setError("Une erreur est survenue.");
    } finally {
      setPending(null);
    }
  }

  async function remove(feed: CalendarFeed) {
    setConfirmingId(null);
    setPending(feed.id);
    setError("");
    setNotice("");
    try {
      const response = await fetch(`/api/team/calendar-feeds/${encodeURIComponent(feed.id)}`, { method: "DELETE" });
      if (!response.ok) {
        setError(await errorOf(response));
        return;
      }
      const removed: number = (await response.json()).removedMatches ?? 0;
      setFeeds((current) => current?.filter((item) => item.id !== feed.id) ?? null);
      setNotice(removed > 0 ? `« ${feed.name} » supprimé avec ${plural(removed, "match")} à venir.` : `« ${feed.name} » supprimé.`);
    } catch {
      setError("Une erreur est survenue.");
    } finally {
      setPending(null);
    }
  }

  return (
    <form aria-labelledby="roster-calendar-feeds-title" className="roster-calendar-feed" onSubmit={add}>
      <h2 className="roster-feed-title" id="roster-calendar-feeds-title">
        Calendriers abonnés
      </h2>
      <p className="field-hint">
        Colle le lien d’un calendrier (.ics ou webcal://, ex. calendrier FFF de l’équipe) : ses matchs sont ajoutés et mis à jour automatiquement, avec un
        repère « Flux ». Supprimer un calendrier retire aussi ses matchs à venir ; les matchs joués sont gardés.
      </p>
      {feeds === null ? (
        <p className="roster-feed-empty">Chargement…</p>
      ) : feeds.length === 0 ? (
        <p className="roster-feed-empty">Aucun calendrier pour l’instant.</p>
      ) : (
        <ul className="roster-feed-list">
          {feeds.map((feed) => (
            <li className="roster-feed-item" key={feed.id}>
              <div className="roster-feed-text">
                <strong title={feed.url}>{feed.name}</strong>
                <span>
                  Ajouté le {dateFormat.format(new Date(feed.createdAt))}
                  {feed.lastError ? null : ` · ${syncStatus(feed)}`}
                </span>
                {feed.lastError ? <span className="roster-feed-error">Dernière synchro en échec : {feed.lastError}</span> : null}
              </div>
              {confirmingId === feed.id ? (
                <div className="roster-row-confirm" role="group" aria-label={`Supprimer ${feed.name} ?`}>
                  <span>
                    {feed.upcomingMatchCount > 0 ? `Supprimer avec ${plural(feed.upcomingMatchCount, "match")} à venir ?` : "Supprimer ce calendrier ?"}
                  </span>
                  <button className="roster-remove-confirm" onClick={() => void remove(feed)} type="button">
                    Supprimer
                  </button>
                  <button onClick={() => setConfirmingId(null)} type="button">
                    Annuler
                  </button>
                </div>
              ) : (
                <div className="roster-row-actions">
                  <button
                    aria-label={`Supprimer ${feed.name}`}
                    className="roster-remove"
                    disabled={pending !== null}
                    onClick={() => setConfirmingId(feed.id)}
                    title="Supprimer"
                    type="button"
                  >
                    {pending === feed.id ? "…" : <TrashIcon />}
                  </button>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
      <div className="roster-add-row">
        <input
          aria-label="Lien du calendrier"
          autoComplete="off"
          disabled={pending !== null}
          inputMode="url"
          onChange={(event) => setUrl(event.target.value)}
          placeholder="Lien webcal:// ou .ics"
          spellCheck={false}
          value={url}
        />
        <button disabled={pending !== null || !url.trim()} type="submit">
          {pending === "adding" ? "Import…" : "Importer"}
        </button>
      </div>
      <SnackbarMessage kind="error" onShown={setError} text={error} />
      <SnackbarMessage kind="success" onShown={setNotice} text={notice} />
    </form>
  );
}
