import { lookup } from "node:dns";
import { get as httpGet, type IncomingMessage, type RequestOptions } from "node:http";
import { get as httpsGet } from "node:https";
import { BlockList, isIP, type TcpNetConnectOpts } from "node:net";
import { parseCalendarFile, type CalendarEvent } from "@evolyfoot/domain";
import { hitRateLimit, hour } from "./rate-limit";

// Récupération best-effort d'un flux de calendrier externe (.ics) auquel une équipe est abonnée
// (voir Team.calendarFeedUrl) : toute erreur (réseau, délai, format) renvoie simplement un tableau
// vide plutôt que d'échouer -- l'écran Matchs doit toujours s'afficher, flux disponible ou non.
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
      headers: { accept: "text/calendar, text/plain" },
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

export async function fetchCalendarFeed(educatorId: string, feedUrl: string): Promise<CalendarEvent[]> {
  if (hitRateLimit(`calendar-feed:${educatorId}`, syncsPerHour, hour) !== null) {
    return [];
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
        return [];
      }

      let content = "";
      response.setEncoding("utf8");
      for await (const chunk of response) {
        content += chunk.slice(0, maxFeedChars - content.length);
        if (content.length >= maxFeedChars) break;
      }
      // Heures sans fuseau : celles du club, pas celles du serveur (en UTC).
      return parseCalendarFile(content, { timeZone: "Europe/Paris" });
    }
  } catch {
    // Un flux indisponible ne doit pas empêcher l'affichage des matchs.
  }
  return [];
}
