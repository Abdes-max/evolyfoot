"use client";

import { useEffect, useState, type FormEvent } from "react";
import { TrashIcon } from "../icons";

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
  if (feed.lastError) return feed.lastError;
  const upcoming = `${feed.upcomingMatchCount} match${feed.upcomingMatchCount > 1 ? "s" : ""} à venir`;
  return feed.lastSyncedAt ? `${upcoming} · synchronisé le ${dateFormat.format(new Date(feed.lastSyncedAt))}` : upcoming;
}

// Calendriers abonnés de l'équipe (FFF, ligue, district...) : ajout par lien .ics ou webcal://, suppression avec
// les matchs à venir qu'ils ont importés (les matchs joués sont gardés).
export function CalendarFeeds() {
  const [feeds, setFeeds] = useState<CalendarFeed[] | null>(null);
  const [url, setUrl] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let cancelled = false;
    void fetch("/api/team/calendar-feeds")
      .then(async (response) => (response.ok ? ((await response.json()).feeds as CalendarFeed[]) : []))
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
    if (!url.trim()) return;
    setBusy(true);
    setError("");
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
      setFeeds((await response.json()).feeds);
      setUrl("");
    } catch {
      setError("Une erreur est survenue.");
    } finally {
      setBusy(false);
    }
  }

  async function remove(feed: CalendarFeed) {
    const matches = feed.upcomingMatchCount;
    const question =
      matches > 0
        ? `Supprimer « ${feed.name} » et ses ${matches} match${matches > 1 ? "s" : ""} à venir ? Les matchs déjà joués sont gardés.`
        : `Supprimer « ${feed.name} » ?`;
    if (!window.confirm(question)) return;
    setBusy(true);
    setError("");
    try {
      const response = await fetch(`/api/team/calendar-feeds/${encodeURIComponent(feed.id)}`, { method: "DELETE" });
      if (!response.ok) {
        setError(await errorOf(response));
        return;
      }
      setFeeds((current) => current?.filter((item) => item.id !== feed.id) ?? null);
    } catch {
      setError("Une erreur est survenue.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="roster-calendar-feed" onSubmit={add}>
      <label htmlFor="roster-calendar-feed-url">Calendriers abonnés</label>
      <p className="field-hint">
        Colle le lien d’un calendrier (.ics ou webcal://, ex. calendrier FFF de l’équipe) : ses matchs sont ajoutés et mis à jour automatiquement, avec un
        repère « Flux ». Supprimer un calendrier retire aussi ses matchs à venir.
      </p>
      {feeds && feeds.length > 0 ? (
        <ul className="roster-feed-list">
          {feeds.map((feed) => (
            <li className="roster-feed-item" key={feed.id}>
              <div>
                <strong title={feed.url}>{feed.name}</strong>
                <span className={feed.lastError ? "roster-feed-error" : undefined}>
                  Ajouté le {dateFormat.format(new Date(feed.createdAt))} · {syncStatus(feed)}
                </span>
              </div>
              <button aria-label={`Supprimer ${feed.name}`} className="roster-feed-remove" disabled={busy} onClick={() => void remove(feed)} type="button">
                <TrashIcon />
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      <div className="roster-add-row">
        <input
          disabled={busy}
          id="roster-calendar-feed-url"
          onChange={(event) => setUrl(event.target.value)}
          placeholder="webcal://… ou https://…/calendrier.ics"
          value={url}
        />
        <button disabled={busy || !url.trim()} type="submit">
          {busy ? "Lecture…" : "Ajouter le calendrier"}
        </button>
      </div>
      {error ? (
        <p className="field-error" role="alert">
          {error}
        </p>
      ) : null}
    </form>
  );
}
