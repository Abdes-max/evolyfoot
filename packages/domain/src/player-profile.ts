import type { PlayerEvaluationAspect } from "./player-evaluation";

// Profil sportif d'un joueur, renseigné par l'éducateur sur la fiche joueur.
export const playerPositions = ["Gardien", "Défenseur", "Milieu", "Attaquant"] as const;
export type PlayerPosition = (typeof playerPositions)[number];

export const playerFeet = ["Droit", "Gauche", "Les deux"] as const;
export type PlayerFoot = (typeof playerFeet)[number];

export const playerPositionCodes: Readonly<Record<PlayerPosition, string>> = {
  Gardien: "GB",
  Défenseur: "DEF",
  Milieu: "MIL",
  Attaquant: "ATT",
};

export const playerAspectCodes: Readonly<Record<PlayerEvaluationAspect, string>> = {
  technique: "TEC",
  passe: "PAS",
  vitesse: "VIT",
  agilite: "AGI",
  physique: "PHY",
  tactique: "TAC",
  mental: "MEN",
  tir: "TIR",
};

export function isValidJerseyNumber(value: string): boolean {
  return /^\d{1,2}$/.test(value);
}
