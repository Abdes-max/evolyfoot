"use client";

import Link from "next/link";
import { PasswordInput } from "../password-input";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { forgetSharedGets, sharedGet } from "../shared-get";
import { SnackbarMessage } from "../snackbar";

export function LoginForm() {
  const router = useRouter();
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
      const response = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ email, password }),
      });
      if (!response.ok) {
        const body = await response.json().catch(() => ({}));
        setError(typeof body.error === "string" ? body.error : "Une erreur est survenue.");
        setSubmitting(false);
        return;
      }
      // Redirige directement vers le bon tableau de bord selon le rôle du compte (coach → /app,
      // tuteur/joueur → /joueur) plutôt que de laisser cliquer sur un lien manuel. `router.replace`
      // (pas `push`) pour qu'un retour arrière ne ramène pas sur le formulaire déjà validé.
      setSuccess(true);
      const sessionBody = await sharedGet("/api/auth/session")
        .then((sessionResponse) => sessionResponse.json())
        .catch(() => ({ role: "coach" }));
      router.replace(sessionBody.role === "player" ? "/joueur" : "/app");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form className="team-form" onSubmit={submit} noValidate>
      <header>
        <span className="eyebrow">CONNEXION</span>
        <h2>Connexion</h2>
        <p>Retrouve ton équipe, tes séances et tes matchs.</p>
      </header>
      <label>
        Adresse e-mail
        <input autoComplete="email" onChange={(event) => setEmail(event.target.value)} placeholder="toi@club.fr" required type="email" value={email} />
      </label>
      <label>
        Mot de passe
        <PasswordInput
          autoComplete="current-password"
          onChange={(event) => setPassword(event.target.value)}
          placeholder="Ton mot de passe"
          required
          value={password}
        />
      </label>
      <Link className="back-link auth-forgot" href="/mot-de-passe-oublie">
        Mot de passe oublié ?
      </Link>
      <SnackbarMessage kind="error" onShown={setError} text={error} />
      {success && (
        <div className="success-message" role="status">
          <strong>Connexion réussie !</strong>
          <span>Ton compte est prêt.</span>
          <Link href="/app">Aller au tableau de bord →</Link>
        </div>
      )}
      <button className="continue-button" disabled={submitting} type="submit">
        {submitting ? "Connexion…" : "Se connecter"}
      </button>
      <Link className="back-link" href="/inscription">
        Pas encore de compte ? <strong>Créer un compte</strong>
      </Link>
    </form>
  );
}
