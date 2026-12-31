import { describe, expect, it } from "vitest";
import { createSnackbarStore, snackbarKindOf } from "./snackbar";

describe("snackbar", () => {
  it("donne la couleur des messages de l’appli", () => {
    for (const text of [
      "Informations enregistrées.",
      "Joueurs concernés enregistrés.",
      "Convocation envoyée à 2 joueurs.",
      "Mot de passe modifié. Tes autres appareils ont été déconnectés.",
      "Annulé : 3 joueurs prévenus.",
      "« District » supprimé avec 2 matchs à venir.",
      "4 matchs importés.",
      "Séance prête",
      "Merci ! Ton abonnement est actif.",
      "Abonnement restauré.",
    ]) {
      expect([text, snackbarKindOf(text)]).toEqual([text, "success"]);
    }
    for (const text of [
      "Aucun événement trouvé dans ce fichier.",
      "Choisis la date et l’heure d’envoi.",
      "Coche au moins un joueur avant de sauvegarder.",
      "Annulé. Aucun message envoyé : la convocation n’était pas partie.",
      "Achat reçu : ton abonnement s’active dans quelques instants.",
      "Rétabli. Renvoie la convocation pour en informer les joueurs.",
    ]) {
      expect([text, snackbarKindOf(text)]).toEqual([text, "info"]);
    }
    for (const text of [
      "Une erreur est survenue.",
      "L’envoi a échoué, réessaie.",
      "La confirmation ne correspond pas au nouveau mot de passe.",
      "3 matchs importés. 1 n’ont pas pu être créés.",
      "Chaque aspect doit être noté de 0 à 100.",
    ]) {
      expect([text, snackbarKindOf(text)]).toEqual([text, "error"]);
    }
  });

  it("garde trois messages, relance un message identique et le retire après son délai", () => {
    const tasks: Array<{ task: () => void; delayMs: number }> = [];
    const store = createSnackbarStore((task, delayMs) => tasks.push({ task, delayMs }));
    for (const text of ["1", "2", "3", "4", "3"]) store.show(text, "error");
    expect(store.getMessages().map((message) => message.text)).toEqual(["2", "4", "3"]);
    // Le délai du premier « 3 » ne retire pas celui qui vient d'être relancé.
    tasks[2]!.task();
    expect(store.getMessages()).toHaveLength(3);
    tasks[4]!.task();
    expect(store.getMessages().map((message) => message.text)).toEqual(["2", "4"]);
    store.show("ok", "success");
    expect(store.getMessages().map((message) => message.text)).toEqual(["ok"]);
    expect(tasks.at(-1)!.delayMs).toBeLessThan(tasks[0]!.delayMs);
  });

  it("prévient l’affichage et ignore un message vide", () => {
    const store = createSnackbarStore(() => undefined);
    let calls = 0;
    const stop = store.subscribe(() => calls++);
    store.show("");
    store.show("Enregistré.");
    stop();
    store.show("Encore enregistré.");
    expect(calls).toBe(1);
  });
});
