"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { TeamCrest } from "./team-crest";
import { ThemeToggle } from "./theme-toggle";
import { BillingLink } from "./abonnement/billing-link";
import { addTeam, listTeams, switchTeam, teamChoiceLabel, type TeamChoice } from "./team-switch";
import { forgetSharedGets, sharedGet } from "./shared-get";
import { SnackbarMessage } from "./snackbar";

interface Educator {
  id: string;
  email: string;
  displayName: string;
  photo?: string | null;
  emailVerified?: boolean;
}

interface TeamProfile {
  name: string;
  ageGroup: string;
  gameFormat: number;
  logo?: string | null;
}

const newTeamValue = "nouvelle-equipe";

function initials(displayName: string): string {
  const parts = displayName.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) {
    return "?";
  }
  return parts
    .slice(0, 2)
    .map((part) => part[0]!.toUpperCase())
    .join("");
}

export function SidebarIdentity() {
  const [educator, setEducator] = useState<Educator | null | undefined>(undefined);
  const [team, setTeam] = useState<TeamProfile | null>(null);
  // Le nombre de joueurs affiché ici doit refléter l'effectif nominatif réel (`/equipe`), pas
  // `Team.playerCount` -- un chiffre saisi une fois à l'onboarding, avant que l'effectif nominatif
  // n'existe (voir roadmap.md, phase 2), qui se désynchronise dès qu'un joueur est ajouté/retiré.
  const [playerCount, setPlayerCount] = useState<number | null>(null);
  const [resendState, setResendState] = useState<"idle" | "sending" | "sent" | "failed">("idle");
  // Équipes de l'éducateur titulaire (un adjoint suit seulement l'équipe qui l'a invité).
  const [teams, setTeams] = useState<TeamChoice[]>([]);
  const [teamError, setTeamError] = useState("");

  useEffect(() => {
    let cancelled = false;

    (async () => {
      try {
        const sessionResponse = await sharedGet("/api/auth/session");
        const sessionBody = await sessionResponse.json().catch(() => ({ educator: null }));
        if (cancelled) {
          return;
        }
        setEducator(sessionBody.educator ?? null);

        if (sessionBody.educator) {
          const [teamResponse, rosterResponse, profileResponse, teamChoices] = await Promise.all([
            sharedGet("/api/team"),
            fetch("/api/roster"),
            fetch("/api/profile"),
            sessionBody.role === "coach" ? listTeams() : Promise.resolve([]),
          ]);
          const teamBody = await teamResponse.json().catch(() => ({ profile: null }));
          const rosterBody = await rosterResponse.json().catch(() => ({ players: [] }));
          const profileBody = await profileResponse.json().catch(() => ({ profile: null }));
          if (!cancelled) {
            setTeam(teamBody.profile ?? null);
            setPlayerCount(Array.isArray(rosterBody.players) ? rosterBody.players.length : 0);
            setTeams(teamChoices);
            if (profileBody.profile?.photo) {
              setEducator((current) => (current ? { ...current, photo: profileBody.profile.photo } : current));
            }
          }
        }
      } catch {
        if (!cancelled) {
          setEducator(null);
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, []);

  // « Nouveau lien envoyé » seulement si le serveur a accepté la demande ; sinon le bouton revient
  // pour réessayer.
  async function resendVerification() {
    setResendState("sending");
    try {
      const response = await fetch("/api/auth/resend-verification", { method: "POST" });
      setResendState(response.ok ? "sent" : "failed");
    } catch {
      setResendState("failed");
    }
  }

  async function chooseTeam(value: string) {
    setTeamError("");
    const error = value === newTeamValue ? await addTeam() : (await switchTeam(value)) ? null : "L’équipe n’a pas pu être ouverte.";
    if (error) {
      setTeamError(error);
    }
  }

  async function logout() {
    try {
      // La session va changer : la copie gardée par sharedGet ne doit pas servir.
      forgetSharedGets();
      await fetch("/api/auth/logout", { method: "POST" });
    } finally {
      window.location.href = "/connexion";
    }
  }

  if (educator === undefined) {
    return (
      <>
        <div aria-hidden="true" className="season-card" />
        <div aria-hidden="true" className="coach" />
      </>
    );
  }

  if (educator === null) {
    return (
      <>
        <div className="season-card">
          <span className="eyebrow">TON ÉQUIPE</span>
          <strong>Pas encore connecté</strong>
          <Link className="text-button" href="/connexion">
            Se connecter →
          </Link>
        </div>
        <div className="coach">
          <span className="avatar">?</span>
          <div>
            <strong>Non connecté</strong>
            <span>Éducateur</span>
          </div>
          <Link className="text-button" href="/connexion">
            Se connecter
          </Link>
        </div>
      </>
    );
  }

  return (
    <>
      <div className="season-card">
        <span className="eyebrow">SAISON 2026–27</span>
        {team ? (
          <>
            <span className="season-card-crest">
              <TeamCrest logo={team.logo} name={team.name} size={44} />
            </span>
            <strong>
              {team.name} · {team.ageGroup}
            </strong>
            <span>
              Foot à {team.gameFormat} · {playerCount ?? 0} joueur{(playerCount ?? 0) > 1 ? "s" : ""}
            </span>
          </>
        ) : (
          <>
            <strong>Pas encore d’équipe</strong>
            <Link className="text-button" href="/onboarding">
              Configurer mon équipe →
            </Link>
          </>
        )}
        {teams.length > 0 && (
          <select
            aria-label="Changer d’équipe"
            className="team-switch"
            onChange={(event) => chooseTeam(event.target.value)}
            value={teams.find((choice) => choice.active)?.id ?? ""}
          >
            {teams.map((choice) => (
              <option key={choice.id} value={choice.id}>
                {teamChoiceLabel(choice)}
              </option>
            ))}
            <option value={newTeamValue}>+ Ajouter une équipe</option>
          </select>
        )}
        <SnackbarMessage kind="error" onShown={setTeamError} text={teamError} />
      </div>
      <div className="coach">
        <Link aria-label="Ouvrir mon profil" className="coach-link" href="/profil">
          {educator.photo ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img alt="" className="avatar avatar-photo" src={educator.photo} />
          ) : (
            <span className="avatar">{initials(educator.displayName)}</span>
          )}
          <div>
            <strong>{educator.displayName}</strong>
            <span>Voir mon profil</span>
          </div>
        </Link>
        <ThemeToggle />
        <button aria-label="Se déconnecter" onClick={logout} type="button">
          Déconnexion
        </button>
      </div>
      <BillingLink />
      {educator.emailVerified === false && (
        <div className="email-reminder">
          <span>Confirme ton adresse e-mail : un lien t’a été envoyé à l’inscription.</span>
          {resendState === "sent" ? (
            <SnackbarMessage kind="success" text="Nouveau lien envoyé." />
          ) : (
            <>
              <SnackbarMessage kind="error" text={resendState === "failed" ? "Le lien n’a pas pu être envoyé." : ""} />
              <button disabled={resendState === "sending"} onClick={resendVerification} type="button">
                {resendState === "sending" ? "Envoi…" : resendState === "failed" ? "Réessayer" : "Renvoyer le lien"}
              </button>
            </>
          )}
        </div>
      )}
    </>
  );
}
