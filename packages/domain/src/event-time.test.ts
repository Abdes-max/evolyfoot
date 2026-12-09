import { describe, expect, it } from "vitest";
import { eventTimeRangeLabel, meetingOffsetLabel, normalizeTimeOfDay, timeBefore, validateEventTimes } from "./event-time";

describe("normalizeTimeOfDay", () => {
  it("accepte une heure valide, complétée à deux chiffres", () => {
    expect(normalizeTimeOfDay("14:30")).toBe("14:30");
    expect(normalizeTimeOfDay(" 9:05 ")).toBe("09:05");
    expect(normalizeTimeOfDay("00:00")).toBe("00:00");
  });

  it("refuse une heure invalide", () => {
    expect(normalizeTimeOfDay("24:00")).toBeNull();
    expect(normalizeTimeOfDay("14:60")).toBeNull();
    expect(normalizeTimeOfDay("14h30")).toBeNull();
    expect(normalizeTimeOfDay("")).toBeNull();
  });
});

describe("validateEventTimes", () => {
  it("laisse passer des heures absentes quand elles ne sont pas exigées", () => {
    expect(validateEventTimes(null, null)).toEqual({});
  });

  it("exige les deux heures à la création", () => {
    expect(validateEventTimes(null, null, true)).toEqual({ startTime: "Indique l’heure de début.", endTime: "Indique l’heure de fin." });
  });

  it("exige une fin après le début", () => {
    expect(validateEventTimes("14:00", "14:00").endTime).toBe("L’heure de fin doit suivre l’heure de début.");
    expect(validateEventTimes("14:00", "13:30").endTime).toBe("L’heure de fin doit suivre l’heure de début.");
    expect(validateEventTimes("9:00", "17:30")).toEqual({});
  });

  it("signale une heure mal formée", () => {
    expect(validateEventTimes("abc", "17:00").startTime).toBe("Heure de début invalide.");
  });
});

describe("eventTimeRangeLabel", () => {
  it("affiche la plage connue", () => {
    expect(eventTimeRangeLabel("14:00", "17:30")).toBe("14:00 – 17:30");
    expect(eventTimeRangeLabel("14:00", null)).toBe("dès 14:00");
    expect(eventTimeRangeLabel(null, "17:30")).toBe("jusqu’à 17:30");
    expect(eventTimeRangeLabel(null, null)).toBeNull();
  });
});

describe("rendez-vous avant le début", () => {
  it("calcule l'heure du rendez-vous", () => {
    expect(timeBefore("09:00", 60)).toBe("08:00");
    expect(timeBefore("14:15", 45)).toBe("13:30");
    expect(timeBefore("00:30", 60)).toBeNull();
    expect(timeBefore(null, 30)).toBeNull();
    expect(timeBefore("09:00", null)).toBeNull();
  });

  it("libelle la durée", () => {
    expect(meetingOffsetLabel(15)).toBe("15 min");
    expect(meetingOffsetLabel(60)).toBe("1 h");
    expect(meetingOffsetLabel(90)).toBe("1 h 30");
  });
});
