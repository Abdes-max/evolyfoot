import { lookup } from "node:dns";
import { get as httpGet, type IncomingMessage, type RequestOptions } from "node:http";
import { get as httpsGet } from "node:https";
import { BlockList, isIP, type TcpNetConnectOpts } from "node:net";
import { parseCalendarFile, parseCalendarName, type CalendarEvent } from "@evolyfoot/domain";
import { hitRateLimit, hour } from "./rate-limit";

// Lecture d'un calendrier externe (.ics) auquel une équipe est abonnée (voir CalendarFeed) : ne lève
// jamais -- une erreur (réseau, délai, format) est renvoyée en clair pour être montrée au coach, et
// l'écran Matchs s'affiche toujours, calendrier disponible ou non.
const fetchTimeoutMs = 8000;
const maxFeedChars = 2_000_000;
const maxRedirects = 5;
const syncsPerHour = 30;

const nonPublicIpv4 = new BlockList();
for (const [network, prefix] of [
  ["0.0.0.0", 8],
  ["10.0.0.0", 8],
  ["100.64.0.0", 10],
  ["127.0.0.0", 8],
  ["169.254.0.0", 16],
  ["172.16.0.0", 12],
  ["192.0.0.0", 24],
  ["192.0.2.0", 24],
  ["192.88.99.0", 24],
  ["192.168.0.0", 16],
  ["198.18.0.0", 15],
  ["198.51.100.0", 24],
  ["203.0.113.0", 24],
  ["224.0.0.0", 3],
] as const) {
  nonPublicIpv4.addSubnet(network, prefix, "ipv4");
}

const globalIpv6 = new BlockList();
globalIpv6.addSubnet("2000::", 3, "ipv6");
const reservedIpv6 = new BlockList();
reservedIpv6.addSubnet("2001::", 23, "ipv6");
reservedIpv6.addSubnet("2001:db8::", 32, "ipv6");
reservedIpv6.addSubnet("2002::", 16, "ipv6");
reservedIpv6.addSubnet("3fff::", 20, "ipv6");

function isPublicAddress(address: string): boolean {
  const family = isIP(address);
  if (family === 4) return !nonPublicIpv4.check(address, "ipv4");
  return family === 6 && globalIpv6.check(address, "ipv6") && !reservedIpv6.check(address, "ipv6");
}

function requestFeed(url: URL, signal: AbortSignal): Promise<IncomingMessage> {
  const hostname = url.hostname.replace(/^\[|\]$/g, "");
  if ((url.protocol !== "http:" && url.protocol !== "https:") || url.username || url.password || (isIP(hostname) && !isPublicAddress(hostname))) {
    return Promise.reject(new Error("Adresse de calendrier non autorisée"));
  }

  return new Promise((resolve, reject) => {
    const get = url.protocol === "https:" ? httpsGet : httpGet;
    const options: RequestOptions & Pick<TcpNetConnectOpts, "autoSelectFamily"> = {
      signal,
      agent: false,
      autoSelectFamily: false,
      headers: { accept: "text/calendar, text/plain", "user-agent": "EvolyFoot-calendrier/1.0 (+https://evolyfoot.com)" },
      // La socket utilise le résultat validé de cette résolution, avec le nom d'origine pour TLS.
      lookup(host, options, callback) {
        lookup(host, { ...options, all: false }, (error, address, family) => {
          if (error || !isPublicAddress(address)) {
            callback(error ?? new Error("Adresse de calendrier non autorisée"), "", 0);
            return;
          }
          callback(null, address, family);
        });
      },
    };
    get(url, options, resolve).on("error", reject);
  });
}

// Résultat d'une lecture de calendrier : ses événements et son nom, ou l'erreur à montrer au coach.
export interface CalendarFeedResult {
  events: CalendarEvent[];
  name: string | null;
  error: string | null;
}

const unreachable = "Calendrier inaccessible : vérifie le lien, ou réessaie plus tard.";
// Certains sites (dont la FFF) bloquent les téléchargements automatiques mais servent le fichier au
// navigateur : le coach peut alors le télécharger et l'importer à la main depuis l'écran Matchs.
const refused =
  "Ce site refuse l'abonnement automatique. Ouvre le lien dans ton navigateur (https:// au lieu de webcal://), télécharge le fichier .ics puis importe-le depuis l'écran Matchs.";

export async function readCalendarFeed(educatorId: string, feedUrl: string): Promise<CalendarFeedResult> {
  if (hitRateLimit(`calendar-feed:${educatorId}`, syncsPerHour, hour) !== null) {
    return { events: [], name: null, error: "Trop de synchronisations : réessaie dans un moment." };
  }
  try {
    let url = new URL(feedUrl);
    const signal = AbortSignal.timeout(fetchTimeoutMs);
    for (let redirects = 0; redirects <= maxRedirects; redirects++) {
      const response = await requestFeed(url, signal);
      const status = response.statusCode ?? 0;
      if ([301, 302, 303, 307, 308].includes(status) && response.headers.location) {
        response.destroy();
        url = new URL(response.headers.location, url);
        continue;
      }
      if (status < 200 || status >= 300) {
        response.destroy();
        return {
          events: [],
          name: null,
          error: status === 404 ? "Calendrier introuvable : vérifie le lien." : status === 401 || status === 403 ? refused : unreachable,
        };
      }

      let content = "";
      response.setEncoding("utf8");
      for await (const chunk of response) {
        content += chunk.slice(0, maxFeedChars - content.length);
        if (content.length >= maxFeedChars) break;
      }
      if (!content.includes("BEGIN:VCALENDAR")) {
        return { events: [], name: null, error: "Ce lien ne renvoie pas un calendrier (.ics)." };
      }
      // Heures sans fuseau : celles du club, pas celles du serveur (en UTC).
      return { events: parseCalendarFile(content, { timeZone: "Europe/Paris" }), name: parseCalendarName(content), error: null };
    }
  } catch {
    // Un flux indisponible ne doit pas empêcher l'affichage des matchs.
  }
  return { events: [], name: null, error: unreachable };
}
