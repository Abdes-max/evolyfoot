import { playerEvaluationMaxScore, playerEvaluationScaleHeader, type PlayerEvaluationScores } from "@evolyfoot/domain";

// Les notes étaient sur 10 jusqu'à Coach 1.5.1 et Player 1.3.2. Un client qui n'annonce pas l'échelle
// (application pas encore mise à jour, page web ouverte depuis longtemps) continue à lire et à envoyer
// des notes sur 10 ; tout est enregistré sur 100.
const LEGACY_RATIO = 10;

export function usesLegacyScale(request: Request): boolean {
  return request.headers.get(playerEvaluationScaleHeader) !== String(playerEvaluationMaxScore);
}

function mapScores(scores: PlayerEvaluationScores, convert: (score: number) => number): PlayerEvaluationScores {
  return Object.fromEntries(Object.entries(scores).map(([aspect, score]) => [aspect, convert(score)])) as unknown as PlayerEvaluationScores;
}

export function scoresFromClient(request: Request, scores: PlayerEvaluationScores): PlayerEvaluationScores {
  return usesLegacyScale(request) ? mapScores(scores, (score) => score * LEGACY_RATIO) : scores;
}

export function evaluationForClient<T extends { scores: PlayerEvaluationScores }>(request: Request, evaluation: T): T {
  // Arrondi à l'entier : les anciennes applications n'acceptent pas de décimale.
  return usesLegacyScale(request) ? { ...evaluation, scores: mapScores(evaluation.scores, (score) => Math.round(score / LEGACY_RATIO)) } : evaluation;
}
