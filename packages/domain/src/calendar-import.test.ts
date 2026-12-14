import { describe, expect, it } from "vitest";
import { calendarEventEndTime, fixtureFromTitle, parseCalendarFile, parseCalendarName } from "./calendar-import";

const file = [
  "BEGIN:VCALENDAR",
  "BEGIN:VEVENT",
  "UID:1625_FA_6-20261107",
  "SUMMARY:FC Horizon - US Vallée",
  "DTSTART:20261107T140000Z",
  "DTEND:20261107T153000Z",
  "LOCATION:Stade Marius Requier\\, Aix-en-Provence",
  "END:VEVENT",
  "BEGIN:VEVENT",
  "DTSTART;VALUE=DATE:20261114",
  "DTEND;VALUE=DATE:20261115",
  "SUMMARY:AS Plaine contre FC Ho",
  " rizon",
  "END:VEVENT",
  "BEGIN:VEVENT",
  "DTSTART:20261121T150000",
  "END:VEVENT",
  "END:VCALENDAR",
].join("\r\n");

describe("lecture d'un calendrier .ics", () => {
  it("lit le titre, le début, la fin, le lieu et l'UID, et ignore un événement sans titre", () => {
    const events = parseCalendarFile(file);

    expect(events).toHaveLength(2);
    expect(events[0]).toEqual({
      title: "FC Horizon - US Vallée",
      date: new Date("2026-11-07T14:00:00.000Z"),
      endDate: new Date("2026-11-07T15:30:00.000Z"),
      location: "Stade Marius Requier, Aix-en-Provence",
      uid: "1625_FA_6-20261107",
    });
  });

  it("recolle une ligne repliée et accepte une journée entière", () => {
    const [, second] = parseCalendarFile(file);

    expect(second?.title).toBe("AS Plaine contre FC Horizon");
    expect(second?.date?.getDate()).toBe(14);
    expect(second?.location).toBeNull();
    // Journée entière : pas d'heure de fin.
    expect(second?.endDate).toBeNull();
  });

  it("garde l'événement si sa date est illisible", () => {
    const [event] = parseCalendarFile("BEGIN:VEVENT\nSUMMARY:Match\nDTSTART:demain\nEND:VEVENT");

    expect(event).toEqual({ title: "Match", date: null, endDate: null, location: null, uid: null });
  });

  it("déduit l'heure de fin locale d'un événement, seulement si elle suit le début le même jour", () => {
    const date = new Date(2026, 10, 7, 14, 0);
    expect(calendarEventEndTime({ date, endDate: new Date(2026, 10, 7, 15, 30) })).toBe("15:30");
    expect(calendarEventEndTime({ date, endDate: new Date(2026, 10, 8, 10, 0) })).toBeNull();
    expect(calendarEventEndTime({ date, endDate: null })).toBeNull();
  });

  it("lit une heure sans fuseau à l'heure du club, ou du TZID de la ligne", () => {
    const floating = "BEGIN:VEVENT\nSUMMARY:Match\nDTSTART:20261121T150000\nDTEND:20261121T163000\nEND:VEVENT";
    const [event] = parseCalendarFile(floating, { timeZone: "Europe/Paris" });
    // 15:00 à Paris en novembre = 14:00 UTC.
    expect(event?.date?.toISOString()).toBe("2026-11-21T14:00:00.000Z");
    expect(event?.endDate?.toISOString()).toBe("2026-11-21T15:30:00.000Z");

    const summer = "BEGIN:VEVENT\nSUMMARY:Match\nDTSTART;TZID=Europe/Paris:20260613T100000\nEND:VEVENT";
    expect(parseCalendarFile(summer)[0]?.date?.toISOString()).toBe("2026-06-13T08:00:00.000Z");
  });

  it("ne lit rien dans un fichier sans événement", () => {
    expect(parseCalendarFile("pas un calendrier")).toEqual([]);
  });

  it("limite le nombre d'événements lus", () => {
    const events = "BEGIN:VEVENT\nSUMMARY:Match\nEND:VEVENT\n".repeat(300);

    expect(parseCalendarFile(events)).toHaveLength(200);
  });
});

describe("adversaire déduit du titre", () => {
  it("trouve l'autre équipe et le lieu du match", () => {
    expect(fixtureFromTitle("FC Horizon - US Vallée", "FC Horizon")).toEqual({ opponent: "US Vallée", venue: "home" });
    expect(fixtureFromTitle("US Vallée vs FC Horizon", "FC Horizon")).toEqual({ opponent: "US Vallée", venue: "away" });
  });

  it("ignore les accents et la casse", () => {
    expect(fixtureFromTitle("U.S. Vallée – ÉTOILE SPORTIVE", "Etoile sportive")).toEqual({ opponent: "U.S. Vallée", venue: "away" });
  });

  it("ignore la journée et la catégorie des calendriers de ligue", () => {
    expect(fixtureFromTitle("J3 - CS MONT B LUZY - ET.S. MILLOISE", "U11 - ES Milloise")).toEqual({ opponent: "CS MONT B LUZY", venue: "away" });
    expect(fixtureFromTitle("J4 - ET.S. MILLOISE - A.S. AIX-EN-PROVENCE", "U11 - ES Milloise")).toEqual({
      opponent: "A.S. AIX-EN-PROVENCE",
      venue: "home",
    });
    expect(fixtureFromTitle("Journée 12 - AS La Ciotat - ES Milloise", "ES Milloise")).toEqual({ opponent: "AS La Ciotat", venue: "away" });
  });

  it("ne tranche pas quand le nom du club est dans les deux équipes", () => {
    expect(fixtureFromTitle("FC Horizon - FC Horizon B", "FC Horizon")).toEqual({ opponent: "FC Horizon - FC Horizon B", venue: "home" });
  });

  it("garde le titre entier s'il ne reconnaît pas l'équipe", () => {
    expect(fixtureFromTitle("Tournoi de printemps", "FC Horizon")).toEqual({ opponent: "Tournoi de printemps", venue: "home" });
    expect(fixtureFromTitle("Saint-Maur - Créteil", "FC Horizon")).toEqual({ opponent: "Saint-Maur - Créteil", venue: "home" });
  });
});

describe("nom d'un calendrier .ics", () => {
  it("lit X-WR-CALNAME, échappements et ligne repliée compris", () => {
    expect(parseCalendarName("BEGIN:VCALENDAR\r\nX-WR-CALNAME:U11 D1 \\, Phase 2\r\nEND:VCALENDAR")).toBe("U11 D1 , Phase 2");
    expect(parseCalendarName("BEGIN:VCALENDAR\nX-WR-CALNAME;VALUE=TEXT:Coupe du\n  District\nEND:VCALENDAR")).toBe("Coupe du District");
  });

  it("renvoie null sans nom", () => {
    expect(parseCalendarName("BEGIN:VCALENDAR\nX-WR-CALNAME:\nEND:VCALENDAR")).toBeNull();
    expect(parseCalendarName("BEGIN:VCALENDAR\nEND:VCALENDAR")).toBeNull();
  });
});
