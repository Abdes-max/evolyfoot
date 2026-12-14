import type { MatchVenue } from "./match";

// Lecture d'un fichier de calendrier .ics (Google Agenda, Outlook, Apple, sites de ligue). Le
// fichier reste dans le navigateur : seuls les matchs cochés par l'éducateur sont créés.
export interface CalendarEvent {
  readonly title: string;
  readonly date: Date | null;
  // Fin de l'événement (ligne `DTEND:`) -- `null` si absente ou pour un événement sur la journée entière.
  readonly endDate: Date | null;
  readonly location: string | null;
  // UID de l'événement (ligne `UID:`) -- `null` si absent du fichier. Identifie le même événement
  // d'une synchronisation à l'autre pour un flux abonné (voir MatchService.syncFeed côté base) ;
  // inutilisé par l'import fichier ponctuel.
  readonly uid: string | null;
}

export interface ImportedFixture {
  readonly opponent: string;
  readonly venue: MatchVenue;
}

const maxCalendarEvents = 200;
// Un événement sans heure (journée entière) : créneau neutre, à ajuster sur la fiche du match.
const defaultHour = 12;

function unescapeText(value: string): string {
  return value
    .replace(/\\n/gi, " ")
    .replace(/\\([,;\\])/g, "$1")
    .trim();
}

// Décalage (en ms) entre l'heure murale du fuseau `timeZone` et UTC à l'instant `timestamp`.
function timeZoneOffset(timestamp: number, timeZone: string): number {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-US", {
      timeZone,
      hourCycle: "h23",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    })
      .formatToParts(new Date(timestamp))
      .map((part) => [part.type, Number(part.value)]),
  );
  return Date.UTC(parts.year!, parts.month! - 1, parts.day!, parts.hour!, parts.minute!, parts.second!) - timestamp;
}

function isTimeZone(value: string): boolean {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: value });
    return true;
  } catch {
    return false;
  }
}

// `timeZone` : fuseau d'une heure « flottante » (sans Z), celui du paramètre TZID de la ligne ou, à
// défaut, celui passé à parseCalendarFile -- sinon l'heure locale de l'appareil qui lit le fichier.
function parseDate(value: string, timeZone: string | null): Date | null {
  const match = /^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})?(Z)?)?$/.exec(value.trim());
  if (!match) {
    return null;
  }
  const [, year, month, day, hour, minute, second, utc] = match;
  const parts = [Number(year), Number(month) - 1, Number(day), Number(hour ?? defaultHour), Number(minute ?? 0), Number(second ?? 0)] as const;
  let date: Date;
  if (utc) {
    date = new Date(Date.UTC(...parts));
  } else if (timeZone) {
    // Heure murale du fuseau convertie en instant, en recalculant le décalage une fois au cas où
    // l'heure tombe près d'un changement d'heure.
    const wallClock = Date.UTC(...parts);
    const first = wallClock - timeZoneOffset(wallClock, timeZone);
    date = new Date(wallClock - timeZoneOffset(first, timeZone));
  } else {
    date = new Date(...parts);
  }
  return Number.isNaN(date.getTime()) ? null : date;
}

export interface ParseCalendarOptions {
  // Fuseau des heures sans fuseau explicite (ex. "Europe/Paris" côté serveur, qui tourne en UTC).
  readonly timeZone?: string;
}

// Heure de fin ("16:30", heure locale de l'appareil) d'un événement importé depuis un fichier :
// celle de DTEND si elle suit le début le même jour, sinon aucune.
export function calendarEventEndTime(event: Pick<CalendarEvent, "date" | "endDate">): string | null {
  const { date, endDate } = event;
  if (!date || !endDate || endDate.getTime() <= date.getTime() || endDate.toDateString() !== date.toDateString()) {
    return null;
  }
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${pad(endDate.getHours())}:${pad(endDate.getMinutes())}`;
}

// Nom du calendrier (X-WR-CALNAME, posé par la FFF, Google, iCloud...), `null` s'il n'en a pas.
export function parseCalendarName(content: string): string | null {
  const match = /^X-WR-CALNAME(?:;[^:\r\n]*)?:(.*)$/im.exec(content.replace(/\r\n?/g, "\n").replace(/\n[ \t]/g, ""));
  const name = match ? unescapeText(match[1]!.trim()) : "";
  return name ? name.slice(0, 120) : null;
}

export function parseCalendarFile(content: string, options: ParseCalendarOptions = {}): CalendarEvent[] {
  // Une ligne longue se poursuit sur la suivante, qui commence par une espace ou une tabulation.
  const lines = content
    .replace(/\r\n?/g, "\n")
    .replace(/\n[ \t]/g, "")
    .split("\n");
  const events: CalendarEvent[] = [];
  let current: { title: string; date: Date | null; endDate: Date | null; location: string | null; uid: string | null } | null = null;

  for (const line of lines) {
    if (line === "BEGIN:VEVENT") {
      current = { title: "", date: null, endDate: null, location: null, uid: null };
    } else if (line === "END:VEVENT") {
      if (current?.title) {
        events.push(current);
      }
      current = null;
    } else if (current) {
      const separator = line.indexOf(":");
      if (separator < 0) {
        continue;
      }
      const [rawName, ...params] = line.slice(0, separator).split(";");
      const name = rawName!.toUpperCase();
      const value = line.slice(separator + 1);
      const tzid = params
        .find((param) => param.toUpperCase().startsWith("TZID="))
        ?.slice(5)
        .replace(/^"|"$/g, "");
      const timeZone = tzid && isTimeZone(tzid) ? tzid : (options.timeZone ?? null);
      if (name === "SUMMARY") {
        current.title = unescapeText(value);
      } else if (name === "DTSTART") {
        current.date = parseDate(value, timeZone);
      } else if (name === "DTEND") {
        // Sans heure (journée entière), la fin n'apporte rien : pas d'heure de fin à en déduire.
        current.endDate = value.includes("T") ? parseDate(value, timeZone) : null;
      } else if (name === "LOCATION") {
        current.location = unescapeText(value) || null;
      } else if (name === "UID") {
        current.uid = unescapeText(value) || null;
      }
    }
  }

  return events.slice(0, maxCalendarEvents);
}

function normalize(value: string): string {
  return value
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .trim();
}

// Mots qui désignent le club dans un nom d'équipe : sans catégorie (« U11 »), sans sigle court (« FC »,
// « ES », « ET.S. ») ni ponctuation. « U11 - ES Milloise » et « ET.S. MILLOISE » donnent tous deux « milloise ».
function clubWords(value: string): string[] {
  return normalize(value)
    .replace(/[^a-z0-9]+/g, " ")
    .split(" ")
    .filter((word) => word.length >= 4 && !/^u\d+$/.test(word));
}

function isTeam(side: string, teamWords: readonly string[]): boolean {
  if (teamWords.length === 0) return false;
  const words = new Set(clubWords(side));
  return teamWords.every((word) => words.has(word));
}

// Numéro de journée en tête du titre des calendriers de ligue : « J3 », « J 12 », « Journée 4 ».
const roundPrefix = /^(?:j|journee)\s*\d+$/;

// « FC Horizon - US Vallée » : l'adversaire est l'autre équipe, et la première citée reçoit. Les calendriers de
// ligue ajoutent la journée en tête (« J3 - CS Mont B Luzy - ET.S. Milloise ») : elle est ignorée.
export function fixtureFromTitle(title: string, teamName: string): ImportedFixture {
  let sides = title.split(/\s+(?:-|–|—|vs\.?|contre|\/)\s+/i).map((side) => side.trim());
  if (sides.length === 3 && roundPrefix.test(normalize(sides[0]))) {
    sides = sides.slice(1);
  }
  const [first, second] = sides;
  if (sides.length === 2 && first && second) {
    const team = clubWords(teamName);
    const firstIsTeam = isTeam(first, team);
    const secondIsTeam = isTeam(second, team);
    if (firstIsTeam && !secondIsTeam) {
      return { opponent: second, venue: "home" };
    }
    if (secondIsTeam && !firstIsTeam) {
      return { opponent: first, venue: "away" };
    }
  }
  return { opponent: title, venue: "home" };
}
