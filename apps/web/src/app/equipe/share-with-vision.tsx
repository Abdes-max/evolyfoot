"use client";

import { useEffect, useState } from "react";
import { snackbar } from "../snackbar";

// Code à recopier dans EvolyFoot Vision pour y importer l'équipe : il sert une seule fois.
export function ShareWithVision() {
  const [code, setCode] = useState("");
  // EvolyFoot lit les notes de Vision depuis le dernier envoi de l’équipe.
  const [linked, setLinked] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const response = await fetch("/api/team/vision-link").catch(() => null);
      const body = response?.ok ? await response.json().catch(() => null) : null;
      if (!cancelled) setLinked(body?.linked === true);
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  async function unlink() {
    setBusy(true);
    const response = await fetch("/api/team/vision-link", { method: "DELETE" }).catch(() => null);
    if (response?.ok) {
      setLinked(false);
      snackbar.show("Les notes de Vision ne sont plus lues.", "success");
    } else {
      snackbar.show("La lecture des notes n’a pas pu être arrêtée.", "error");
    }
    setBusy(false);
  }

  async function create() {
    setBusy(true);
    const response = await fetch("/api/team/share-code", { method: "POST" }).catch(() => null);
    const body = await response?.json().catch(() => null);
    if (response?.ok) {
      setCode(body.code);
    } else {
      setCode("");
      snackbar.show(typeof body?.error === "string" ? body.error : "Le code n’a pas pu être créé.", "error");
    }
    setBusy(false);
  }

  return (
    <section aria-label="EvolyFoot Vision" className="vision-share">
      <h2>Envoyer l’équipe vers Vision</h2>
      <p>
        Vision reçoit le nom de l’équipe, la catégorie et, pour chaque joueur, prénom, nom, poste, numéro et pied fort. Ni photo, ni date de naissance, ni
        contact. En retour, EvolyFoot lit les notes calculées par Vision, pour tes évaluations.
      </p>
      <div aria-live="polite">
        {code && (
          <>
            <output className="vision-share-code">{code}</output>
            <p>Dans Vision, ouvre Équipes, puis « Importer depuis EvolyFoot Coach ». Ce code sert une fois, pendant 10 minutes.</p>
          </>
        )}
      </div>
      <button disabled={busy} onClick={() => void create()} type="button">
        {busy ? "Création…" : code ? "Créer un autre code" : "Créer un code"}
      </button>
      {linked && (
        <button className="vision-share-stop" disabled={busy} onClick={() => void unlink()} type="button">
          Arrêter la lecture des notes
        </button>
      )}
    </section>
  );
}
