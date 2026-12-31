"use client";

import { useState } from "react";

// Code à recopier dans EvolyFoot Vision pour y importer l'équipe : il sert une seule fois.
export function ShareWithVision() {
  const [code, setCode] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function create() {
    setBusy(true);
    setError("");
    const response = await fetch("/api/team/share-code", { method: "POST" }).catch(() => null);
    const body = await response?.json().catch(() => null);
    if (response?.ok) {
      setCode(body.code);
    } else {
      setCode("");
      setError(typeof body?.error === "string" ? body.error : "Le code n’a pas pu être créé.");
    }
    setBusy(false);
  }

  return (
    <section aria-label="EvolyFoot Vision" className="vision-share">
      <h2>Envoyer l’équipe vers Vision</h2>
      <p>
        Vision reçoit le nom de l’équipe, la catégorie et, pour chaque joueur, prénom, nom, poste, numéro et pied fort. Ni photo, ni date de naissance, ni
        contact.
      </p>
      <div aria-live="polite">
        {code && (
          <>
            <output className="vision-share-code">{code}</output>
            <p>Dans Vision, ouvre Équipes, puis « Importer depuis EvolyFoot Coach ». Ce code sert une fois, pendant 10 minutes.</p>
          </>
        )}
        {error && <p className="field-error">{error}</p>}
      </div>
      <button disabled={busy} onClick={() => void create()} type="button">
        {busy ? "Création…" : code ? "Créer un autre code" : "Créer un code"}
      </button>
    </section>
  );
}
