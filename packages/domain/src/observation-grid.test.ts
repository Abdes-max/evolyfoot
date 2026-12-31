import { describe, expect, it } from "vitest";
import { isObservationGridAspect, observationGridAnswers, observationGridAspects, observationGrids, observationGridScore } from "./observation-grid";
import { playerEvaluationMaxScore } from "./player-evaluation";

describe("grille d’observation", () => {
  it("donne exactement la note maximale quand tout est « souvent »", () => {
    for (const aspect of observationGridAspects) {
      const best = observationGrids[aspect].map(() => observationGridAnswers.length - 1);
      expect(observationGridScore(aspect, best)).toBe(playerEvaluationMaxScore);
    }
  });

  it("additionne les réponses, et attend que la grille soit complète", () => {
    expect(observationGridScore("tactique", [2, 1, 0, 1, 2])).toBe(60);
    expect(observationGridScore("mental", [0, 0, 0, 0, 0])).toBe(0);
    expect(observationGridScore("mental", [2, 1, undefined, 1, 2])).toBeNull();
    expect(observationGridScore("mental", [])).toBeNull();
  });

  it("ne concerne que le tactique et le mental", () => {
    expect(isObservationGridAspect("tactique")).toBe(true);
    expect(isObservationGridAspect("vitesse")).toBe(false);
  });
});
