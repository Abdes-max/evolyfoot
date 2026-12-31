import { playerEvaluationMaxScore, playerEvaluationMinScore, type PlayerEvaluationAspect, type PlayerEvaluationScores } from "./player-evaluation";

// Aspects qu'EvolyFoot Vision mesure sur vidéo, avec les axes de Vision qui les composent. Le tactique
// et le mental n'y sont pas : ils se notent toujours à la main.
const visionAxes = {
  technique: ["conduite", "technique"],
  passe: ["passe"],
  vitesse: ["vitesse"],
  agilite: ["agilite"],
  physique: ["physique"],
  tir: ["tir"],
} as const satisfies Partial<Record<PlayerEvaluationAspect, readonly string[]>>;

export type VisionAspect = keyof typeof visionAxes;
export const visionAspects = Object.keys(visionAxes) as VisionAspect[];

export function isVisionAspect(aspect: string): aspect is VisionAspect {
  return Object.hasOwn(visionAxes, aspect);
}

// Note calculée et date (ISO) du dernier test qui y a servi. Un aspect jamais testé est absent.
export type VisionRatings = Partial<Record<VisionAspect, { score: number; testedAt: string }>>;

// Aspects d'une évaluation repris de Vision, avec la date de leur test ; les autres viennent du coach.
export type VisionTests = Partial<Record<VisionAspect, string>>;

// "none" : équipe jamais envoyée vers Vision. "unavailable" : Vision ne répond pas.
export type VisionRatingsAnswer = { state: "ready"; ratings: VisionRatings } | { state: "none" } | { state: "unavailable" };

function isAxisNote(value: unknown): value is { note: number; date: string } {
  const { note, date } = (value ?? {}) as { note?: unknown; date?: unknown };
  return typeof note === "number" && note >= playerEvaluationMinScore && note <= playerEvaluationMaxScore && isDate(date);
}

function isDate(value: unknown): value is string {
  return typeof value === "string" && value.length <= 40 && !Number.isNaN(Date.parse(value));
}

// Notes par axe de Vision → notes par aspect. Une note mal formée est ignorée plutôt qu'affichée.
export function visionRatings(notes: Readonly<Record<string, unknown>>): VisionRatings {
  const ratings: VisionRatings = {};
  for (const aspect of visionAspects) {
    const known = visionAxes[aspect].map((axis) => notes[axis]).filter(isAxisNote);
    if (known.length > 0) {
      ratings[aspect] = {
        score: Math.round(known.reduce((total, { note }) => total + note, 0) / known.length),
        testedAt: known.map(({ date }) => date).reduce((latest, date) => (Date.parse(date) > Date.parse(latest) ? date : latest)),
      };
    }
  }
  return ratings;
}

export function applyVisionRatings(scores: PlayerEvaluationScores, ratings: VisionRatings): { scores: PlayerEvaluationScores; tests: VisionTests } {
  const next: Record<string, number | undefined> = { ...scores };
  const tests: VisionTests = {};
  for (const aspect of visionAspects) {
    const rating = ratings[aspect];
    if (rating) {
      next[aspect] = rating.score;
      tests[aspect] = rating.testedAt;
    }
  }
  return { scores: next as unknown as PlayerEvaluationScores, tests };
}

// Retour au mode manuel : les six aspects reprennent les notes d'avant, le tactique et le mental ne bougent pas.
export function restoreManualScores(scores: PlayerEvaluationScores, manual: PlayerEvaluationScores): PlayerEvaluationScores {
  return { ...scores, ...Object.fromEntries(visionAspects.map((aspect) => [aspect, manual[aspect]])) };
}

// Note corrigée par le coach : elle ne vient plus de Vision.
export function withoutVisionTest(tests: VisionTests, aspect: PlayerEvaluationAspect): VisionTests {
  return Object.fromEntries(Object.entries(tests).filter(([known]) => known !== aspect));
}

export function isVisionTests(value: unknown): value is VisionTests {
  return (
    typeof value === "object" &&
    value !== null &&
    !Array.isArray(value) &&
    Object.entries(value).every(([aspect, date]) => isVisionAspect(aspect) && isDate(date))
  );
}

// Évaluation en mode « Calculé par Vision » : notes reçues, origine de celles gardées, et notes à la main d'avant.
export type VisionEntry = { ratings: VisionRatings; tests: VisionTests; manual: PlayerEvaluationScores };

// D'où vient la note affichée : « Vision · 12 déc. », « Coach » ou « Pas de test ». Rien en mode manuel.
export function visionOriginLabel(entry: VisionEntry | null, aspect: PlayerEvaluationAspect): string | null {
  if (!entry || !isVisionAspect(aspect)) {
    return null;
  }
  const testedAt = entry.tests[aspect];
  if (testedAt) {
    return `Vision · ${new Date(testedAt).toLocaleDateString("fr-FR", { day: "numeric", month: "short" })}`;
  }
  return entry.ratings[aspect] ? "Coach" : "Pas de test";
}

// Réponse du serveur telle que les écrans la reçoivent. Toute autre forme (panne, page d'erreur) vaut « indisponible ».
export function readVisionAnswer(body: unknown): VisionRatingsAnswer {
  const { state, ratings } = (body ?? {}) as { state?: unknown; ratings?: unknown };
  if (state === "ready" && typeof ratings === "object" && ratings !== null) {
    return { state, ratings: ratings as VisionRatings };
  }
  return { state: state === "none" ? "none" : "unavailable" };
}

// Phrase sous le choix « Manuel / Calculé par Vision ». `answer` vide : recherche en cours.
export function visionChoiceHint(answer: VisionRatingsAnswer | null, chosen: boolean): string {
  if (chosen) return "Estimation tirée des tests filmés : tu peux corriger chaque note. Le tactique et le mental se notent à la main.";
  if (!answer) return "Recherche des tests dans Vision…";
  if (answer.state === "none") return "Pour l’utiliser, envoie d’abord ton équipe vers Vision depuis la page Équipe.";
  if (answer.state === "unavailable") return "Vision ne répond pas pour l’instant : note à la main.";
  const tested = Object.keys(answer.ratings).length;
  return tested === 0
    ? "Aucun test fiable dans Vision pour ce joueur."
    : `${tested} aspect${tested > 1 ? "s" : ""} sur 6 déjà testé${tested > 1 ? "s" : ""} dans Vision.`;
}
