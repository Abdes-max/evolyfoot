// Messages courts affichés en haut de l'écran, communs au site, à Coach et à Player : vert = c'est fait,
// gris = information, rouge = erreur.
export type SnackbarKind = "success" | "info" | "error";

export interface SnackbarMessage {
  id: number;
  text: string;
  kind: SnackbarKind;
}

export const snackbarColors: Readonly<Record<SnackbarKind, string>> = { success: "#1f7a4d", info: "#4b5563", error: "#b3261e" };

// Une erreur reste plus longtemps : il faut le temps de la lire.
export const snackbarDurationsMs: Readonly<Record<SnackbarKind, number>> = { success: 3000, info: 4000, error: 6000 };
const maxVisible = 3;

const failure = /erreur|échou|impossible|réessaie|n’a pas|n’ont pas|n’est pas|ne peut pas|ne correspond/i;
const information = /^(aucun|choisis|coche|indique|ajoute)|aucun message envoyé|déjà|renvoie la convocation|dans quelques instants/i;
const done = /enregistré|envoyé|modifié|ajouté|supprimé|retiré|annulé|rétabli|importé|copié|restauré|activé|validé|appliqué|est actif|prête?\b|à jour/i;

// Couleur d'un message dont seul le texte est connu. Un texte inconnu (refus du serveur) est une erreur :
// jamais de vert par défaut.
export function snackbarKindOf(text: string): SnackbarKind {
  if (failure.test(text)) return "error";
  if (information.test(text)) return "info";
  return done.test(text) ? "success" : "error";
}

export interface SnackbarStore {
  getMessages(): readonly SnackbarMessage[];
  subscribe(listener: () => void): () => void;
  show(text: string, kind?: SnackbarKind): void;
  dismiss(id: number): void;
}

export function createSnackbarStore(schedule: (task: () => void, delayMs: number) => unknown): SnackbarStore {
  let nextId = 1;
  let messages: readonly SnackbarMessage[] = [];
  const listeners = new Set<() => void>();

  function update(next: readonly SnackbarMessage[]) {
    messages = next;
    listeners.forEach((listener) => listener());
  }

  function dismiss(id: number) {
    if (messages.some((message) => message.id === id)) update(messages.filter((message) => message.id !== id));
  }

  return {
    getMessages: () => messages,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    show(text, kind = snackbarKindOf(text)) {
      if (!text) return;
      const id = nextId++;
      // Le même message déjà à l'écran est relancé, pas empilé ; une réussite efface l'erreur de l'essai précédent.
      const kept = messages.filter((message) => message.text !== text && !(kind === "success" && message.kind === "error"));
      update([...kept, { id, text, kind }].slice(-maxVisible));
      schedule(() => dismiss(id), snackbarDurationsMs[kind]);
    },
    dismiss,
  };
}
