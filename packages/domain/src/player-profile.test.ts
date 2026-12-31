import { describe, expect, it } from "vitest";
import { playerOverallScore } from "./player-evaluation";
import { isValidJerseyNumber } from "./player-profile";

describe("profil sportif", () => {
  it("calcule la note de la carte à partir des aspects notés", () => {
    expect(playerOverallScore({ technique: 80, passe: 70, vitesse: 60, physique: 50, tactique: 70, mental: 90, tir: 60 })).toBe(69);
    expect(playerOverallScore({ technique: 80, passe: 70, vitesse: 60, agilite: 100, physique: 50, tactique: 70, mental: 90, tir: 60 })).toBe(73);
  });

  it("accepte un numéro d'un ou deux chiffres", () => {
    expect(isValidJerseyNumber("7")).toBe(true);
    expect(isValidJerseyNumber("10")).toBe(true);
    expect(isValidJerseyNumber("100")).toBe(false);
    expect(isValidJerseyNumber("A")).toBe(false);
  });
});
