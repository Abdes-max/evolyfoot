import { describe, expect, it } from "vitest";
import {
  evaluationEntryAspects,
  isObservationGridAspect,
  observationGridAspects,
  observationGridMaxAnswer,
  observationGrids,
  observationGridScore,
} from "./observation-grid";
import { playerEvaluationAspects, playerEvaluationMaxScore } from "./player-evaluation";

describe("grille d’observation", () => {
  it("donne exactement la note maximale quand tout est à 5", () => {
    for (const aspect of observationGridAspects) {
      const best = observationGrids[aspect].map(() => observationGridMaxAnswer);
      expect(observationGridScore(aspect, best)).toBe(playerEvaluationMaxScore);
    }
  });

  it("additionne les réponses, et attend que la grille soit complète", () => {
    expect(observationGridScore("tactique", [5, 3, 4, 2, 4])).toBe(65);
    expect(observationGridScore("mental", [1, 1, 1, 1, 1])).toBe(0);
    expect(observationGridScore("mental", [3, 3, 3, 3, 3])).toBe(50);
    expect(observationGridScore("mental", [5, 3, undefined, 1, 2])).toBeNull();
    expect(observationGridScore("mental", [])).toBeNull();
  });

  it("groupe le tactique et le mental à la fin de la saisie, sans perdre d’aspect", () => {
    expect(evaluationEntryAspects.slice(-2)).toEqual(["tactique", "mental"]);
    expect([...evaluationEntryAspects].sort()).toEqual([...playerEvaluationAspects].sort());
  });

  it("ne concerne que le tactique et le mental", () => {
    expect(isObservationGridAspect("tactique")).toBe(true);
    expect(isObservationGridAspect("vitesse")).toBe(false);
  });
});
