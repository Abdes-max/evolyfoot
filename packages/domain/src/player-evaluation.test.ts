import { describe, expect, it } from "vitest";
import {
  buildPlayerEvaluationSeasons,
  createEmptyPlayerEvaluationScores,
  playerEvaluationAspects,
  validatePlayerEvaluationScores,
  type PlayerEvaluationScores,
} from "./player-evaluation";

describe("player evaluation", () => {
  it("liste exactement huit aspects", () => {
    expect(playerEvaluationAspects).toHaveLength(8);
  });

  it("accepte des scores dans la plage 0-100", () => {
    const scores = createEmptyPlayerEvaluationScores();
    expect(validatePlayerEvaluationScores(scores)).toBeNull();
    expect(validatePlayerEvaluationScores({ ...scores, technique: 0, tir: 100 })).toBeNull();
  });

  it("rejette un score hors plage", () => {
    const scores = { ...createEmptyPlayerEvaluationScores(), technique: 101 };
    expect(validatePlayerEvaluationScores(scores)).toMatch(/0 à 100/);
  });

  it("rejette un score non entier", () => {
    const scores = { ...createEmptyPlayerEvaluationScores(), technique: 25.5 };
    expect(validatePlayerEvaluationScores(scores)).toMatch(/0 à 100/);
  });

  it("résume chaque saison et l’écart avec la précédente, la plus récente en premier", () => {
    const base = createEmptyPlayerEvaluationScores();
    const seasons = buildPlayerEvaluationSeasons([
      { scores: { ...base, technique: 80 }, createdAt: new Date(2027, 8, 10).toISOString() },
      { scores: { ...base, technique: 60 }, createdAt: new Date(2027, 6, 2).toISOString() },
      { scores: { ...base, technique: 20 }, createdAt: new Date(2027, 5, 20).toISOString() },
      { scores: { ...base, technique: 100 }, createdAt: new Date(2027, 8, 11).toISOString(), source: "player" },
    ]);
    expect(seasons.map((season) => season.label)).toEqual(["2027-2028", "2026-2027"]);
    expect(seasons[0]).toMatchObject({ count: 2, deltaFromPrevious: 7 });
    expect(seasons[0]!.averages.technique).toBe(70);
    expect(seasons[1]).toMatchObject({ count: 1, deltaFromPrevious: null, overall: 46 });
  });

  it("accepte une évaluation sans agilité, mais pas sans un autre aspect", () => {
    const sansAgilite = { ...createEmptyPlayerEvaluationScores(), agilite: undefined };
    expect(validatePlayerEvaluationScores(sansAgilite)).toBeNull();
    expect(validatePlayerEvaluationScores({ ...sansAgilite, agilite: 101 })).toMatch(/0 à 100/);
    const sansTir = { ...createEmptyPlayerEvaluationScores(), tir: undefined };
    expect(validatePlayerEvaluationScores(sansTir as unknown as PlayerEvaluationScores)).toMatch(/0 à 100/);
  });

  it("ne compte l’agilité que dans les évaluations qui la notent", () => {
    const ancienne = { ...createEmptyPlayerEvaluationScores(), agilite: undefined };
    const seasons = buildPlayerEvaluationSeasons([
      { scores: { ...ancienne, agilite: 90 }, createdAt: new Date(2027, 8, 10).toISOString() },
      { scores: ancienne, createdAt: new Date(2027, 8, 11).toISOString() },
      { scores: ancienne, createdAt: new Date(2026, 8, 11).toISOString() },
    ]);
    expect(seasons[0]).toMatchObject({ overall: 55, deltaFromPrevious: 5 });
    expect(seasons[0]!.averages.agilite).toBe(90);
    expect(seasons[1]!.averages.agilite).toBeUndefined();
    expect(seasons[1]!.overall).toBe(50);
  });

  it("ne renvoie aucune saison sans évaluation de l’éducateur", () => {
    expect(buildPlayerEvaluationSeasons([])).toEqual([]);
  });
});
