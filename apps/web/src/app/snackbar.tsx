"use client";

import { createSnackbarStore, snackbarColors, type SnackbarKind, type SnackbarMessage as Message } from "@evolyfoot/domain";
import { useEffect, useSyncExternalStore } from "react";

export const snackbar = createSnackbarStore((task, delayMs) => setTimeout(task, delayMs));

const none: readonly Message[] = [];

// Messages en haut de toutes les pages : le bas est déjà pris, sur téléphone, par le navigateur et le clavier.
export function SnackbarHost() {
  const messages = useSyncExternalStore(snackbar.subscribe, snackbar.getMessages, () => none);
  return (
    <div aria-live="polite" className="snackbar-host">
      {messages.map((message) => (
        <div className="snackbar" key={message.id} role={message.kind === "error" ? "alert" : "status"} style={{ background: snackbarColors[message.kind] }}>
          <span>{message.text}</span>
          <button aria-label="Fermer le message" onClick={() => snackbar.dismiss(message.id)} type="button">
            ×
          </button>
        </div>
      ))}
    </div>
  );
}

// Envoie `text` dans la snackbar dès qu'il est rempli, puis le vide par `onShown` : la même erreur se
// réaffiche à l'essai suivant. Sans `kind`, la couleur vient du texte (snackbarKindOf).
export function SnackbarMessage({ text, kind, onShown }: { text: string | null | undefined; kind?: SnackbarKind; onShown?: (empty: "") => void }) {
  useEffect(() => {
    if (!text) return;
    snackbar.show(text, kind);
    onShown?.("");
  }, [text, kind, onShown]);
  return null;
}
