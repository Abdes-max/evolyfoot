import { describe, expect, it } from "vitest";
import { convocationReminders, convocationRemindersMax, convocationTitle } from "./convocation-reminders";

const now = new Date(2026, 9, 5, 12, 0).getTime();
const event = { key: "match-1", title: "Match contre US Vallée", date: new Date(2026, 9, 10, 15, 0).toISOString(), canRespond: true, answered: false };

describe("convocationReminders", () => {
  it("rappelle la veille à 18 h puis 3 h avant", () => {
    expect(convocationReminders([event], now).map((reminder) => [reminder.key, reminder.at])).toEqual([
      ["match-1-veille", new Date(2026, 9, 9, 18, 0)],
      ["match-1-jour", new Date(2026, 9, 10, 12, 0)],
    ]);
  });

  it("précise le type d’événement et le jour", () => {
    const [eve] = convocationReminders([event], now);
    expect(eve!.title).toBe("Rappel match : présent ou absent ?");
    expect(eve!.body).toBe("Match contre US Vallée, samedi 10 octobre : c’est demain, ton coach attend ta réponse.");
    expect(convocationTitle("entraînement, mardi 6 octobre · 18:00")).toBe("Entraînement : présent ou absent ?");
    expect(convocationTitle("autre rendez-vous")).toBe("Convocation : présent ou absent ?");
  });

  it("ne garde que les rappels à venir", () => {
    const eveNight = new Date(2026, 9, 9, 20, 0).getTime();
    expect(convocationReminders([event], eveNight).map((reminder) => reminder.key)).toEqual(["match-1-jour"]);
    expect(convocationReminders([event], new Date(2026, 9, 10, 13, 0).getTime())).toEqual([]);
  });

  it("se tait après une réponse, sans convocation envoyée ou sans date", () => {
    expect(
      convocationReminders(
        [
          { ...event, answered: true },
          { ...event, canRespond: false },
          { ...event, date: null },
        ],
        now,
      ),
    ).toEqual([]);
  });

  it("reste sous la limite d’iOS en gardant les plus proches", () => {
    const events = Array.from({ length: 40 }, (_, index) => ({ ...event, key: `match-${index}`, date: new Date(2026, 9, 10 + index, 15, 0).toISOString() }));
    const reminders = convocationReminders(events, now);
    expect(reminders).toHaveLength(convocationRemindersMax);
    expect(reminders[0]!.key).toBe("match-0-veille");
  });
});
