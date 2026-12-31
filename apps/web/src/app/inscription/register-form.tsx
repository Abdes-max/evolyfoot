"use client";

import Link from "next/link";
import { PasswordInput } from "../password-input";
import { useState, type FormEvent } from "react";
import { forgetSharedGets } from "../shared-get";
import { SnackbarMessage } from "../snackbar";

export function RegisterForm() {
  const [displayName, setDisplayName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [success, setSuccess] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setError("");
    setSubmitting(true);
    try {
      // La session va changer : la copie gardée par sharedGet ne doit pas servir.
      forgetSharedGets();
      const response = await fetch("/api/auth/register", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ email, password, displayName }),
      });
      if (!response.ok) {
        const body = await response.json().catch(() => ({}));
        setError(typeof body.error === "string" ? body.error : "Une erreur est survenue.");
        return;
      }
      setSuccess(true);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form className="team-form" onSubmit={submit} noValidate>
      <header>
        <span className="eyebrow">CRÉER UN COMPTE</span>
        <h2>Inscription</h2>
        <p>14 jours d’essai gratuit, sans carte bancaire.</p>
      </header>
      <label>
        Prénom et nom
        <input
          autoComplete="name"
          onChange={(event) => setDisplayName(event.target.value)}
          placeholder="Ex. Karim Benali"
          required
          type="text"
          value={displayName}
        />
      </label>
      <label>
        Adresse e-mail
        <input autoComplete="email" onChange={(event) => setEmail(event.target.value)} placeholder="toi@club.fr" required type="email" value={email} />
      </label>
      <label>
        Mot de passe
        <PasswordInput
          autoComplete="new-password"
          minLength={10}
          onChange={(event) => setPassword(event.target.value)}
          placeholder="Choisis un mot de passe"
          required
          value={password}
        />
        <small className="field-hint">Au moins 10 caractères.</small>
      </label>
      <SnackbarMessage kind="error" onShown={setError} text={error} />
      {success && (
        <div className="success-message" role="status">
          <strong>Compte créé !</strong>
          <span>Tu peux maintenant configurer ton équipe.</span>
          <Link href="/onboarding">Configurer mon équipe →</Link>
        </div>
      )}
      <button className="continue-button" disabled={submitting} type="submit">
        {submitting ? "Création…" : "Créer mon compte"}
      </button>
      <Link className="back-link" href="/connexion">
        Déjà un compte ? <strong>Se connecter</strong>
      </Link>
    </form>
  );
}
