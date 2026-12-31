import { describe, expect, it } from "vitest";
import type { PlayerEvaluationScores } from "./player-evaluation";
import {
  applyVisionRatings,
  isVisionTests,
  readVisionAnswer,
  restoreManualScores,
  visionAspects,
  visionOriginLabel,
  visionRatings,
  withoutVisionTest,
} from "./vision-rating";

const manual: PlayerEvaluationScores = { technique: 50, passe: 50, vitesse: 50, agilite: 50, physique: 50, tactique: 65, mental: 40, tir: 50 };
const december = "2026-12-12T10:00:00.000+00:00";
const november = "2026-11-02T10:00:00.000+00:00";

describe("notes calculées par Vision", () => {
  it("couvre six aspects, jamais le tactique ni le mental", () => {
    expect([...visionAspects].sort()).toEqual(["agilite", "passe", "physique", "technique", "tir", "vitesse"]);
  });

  it("compose la technique avec la conduite et le jonglage, à la date du test le plus récent", () => {
    const ratings = visionRatings({
      conduite: { note: 81, date: november },
      technique: { note: 60, date: december },
      acceleration: { note: 90, date: december },
    });
    expect(ratings).toEqual({ technique: { score: 71, testedAt: december } });
    expect(visionRatings({ conduite: { note: 81, date: november } }).technique?.score).toBe(81);
  });

  it("ignore une note mal formée", () => {
    expect(visionRatings({ tir: { note: 140, date: december }, passe: { note: 60, date: "hier" }, vitesse: null, agilite: "70" })).toEqual({});
  });

  it("remplit les aspects testés, puis rend les notes du coach", () => {
    const applied = applyVisionRatings(manual, { vitesse: { score: 82, testedAt: december } });
    expect(applied).toEqual({ scores: { ...manual, vitesse: 82 }, tests: { vitesse: december } });
    expect(restoreManualScores({ ...applied.scores, tactique: 90 }, manual)).toEqual({ ...manual, tactique: 90 });
  });

  it("oublie l’origine d’une note corrigée", () => {
    expect(withoutVisionTest({ vitesse: december, tir: november }, "vitesse")).toEqual({ tir: november });
  });

  it("dit d’où vient chaque note", () => {
    const entry = { ratings: { vitesse: { score: 82, testedAt: december }, tir: { score: 60, testedAt: november } }, tests: { vitesse: december }, manual };
    expect(["vitesse", "tir", "passe", "mental"].map((aspect) => visionOriginLabel(entry, aspect as never))).toEqual([
      "Vision · 12 déc.",
      "Coach",
      "Pas de test",
      null,
    ]);
    expect(visionOriginLabel(null, "vitesse")).toBeNull();
  });

  it("traite toute réponse inattendue comme une panne de Vision", () => {
    expect(readVisionAnswer({ state: "ready", ratings: {} })).toEqual({ state: "ready", ratings: {} });
    expect(readVisionAnswer({ state: "none" })).toEqual({ state: "none" });
    for (const body of [null, "erreur", { evaluations: [] }, { state: "ready" }]) expect(readVisionAnswer(body)).toEqual({ state: "unavailable" });
  });

  it("refuse une origine sur un aspect que Vision ne mesure pas", () => {
    expect(isVisionTests({ vitesse: december })).toBe(true);
    expect(isVisionTests({ mental: december })).toBe(false);
    expect(isVisionTests({ vitesse: "hier" })).toBe(false);
    expect(isVisionTests([])).toBe(false);
  });
});
