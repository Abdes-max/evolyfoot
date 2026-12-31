import { playerEvaluationMaxScore, type PlayerEvaluationAspect } from "./player-evaluation";

// Tactique et mental ne se mesurent pas au chronomètre : l'éducateur observe cinq comportements en
// jeu réduit, notés 0, 1 ou 2 ; leur total, ramené sur 100, donne la note de l'aspect.
export const observationGridAspects = ["tactique", "mental"] as const satisfies readonly PlayerEvaluationAspect[];

export type ObservationGridAspect = (typeof observationGridAspects)[number];

export const observationGrids: Readonly<Record<ObservationGridAspect, readonly string[]>> = {
  tactique: [
    "Regarde autour de lui avant de recevoir",
    "Se démarque pour offrir une solution",
    "Choisit bien entre passer, conduire et tirer",
    "Se replace à la perte du ballon",
    "Occupe sa zone sans suivre le ballon",
  ],
  mental: [
    "Se remet vite dans le jeu après une erreur",
    "Continue ses efforts quand son équipe perd",
    "Écoute et applique la consigne",
    "Encourage ses partenaires",
    "Ose demander le ballon et tenter",
  ],
};

// La position dans la liste est la valeur : rarement 0, parfois 1, souvent 2.
export const observationGridAnswers = ["Rarement", "Parfois", "Souvent"] as const;

export const observationGridAdvice = "À observer en jeu réduit (4 contre 4, 3 matchs de 4 minutes), 2 ou 3 joueurs à la fois et sur 2 séances au moins.";

export function isObservationGridAspect(aspect: PlayerEvaluationAspect): aspect is ObservationGridAspect {
  return (observationGridAspects as readonly string[]).includes(aspect);
}

// `null` tant que les cinq comportements ne sont pas tous observés : pas de note sur une grille à moitié remplie.
export function observationGridScore(aspect: ObservationGridAspect, answers: readonly (number | undefined)[]): number | null {
  let total = 0;
  for (let index = 0; index < observationGrids[aspect].length; index += 1) {
    const answer = answers[index];
    if (answer === undefined) {
      return null;
    }
    total += answer;
  }
  return Math.round((total / (observationGrids[aspect].length * (observationGridAnswers.length - 1))) * playerEvaluationMaxScore);
}
