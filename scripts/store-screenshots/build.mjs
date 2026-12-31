#!/usr/bin/env node
// Captures App Store d'EvolyFoot Coach et d'EvolyFoot Player : l'appli mobile tourne dans le navigateur (Expo web), sur
// un compte de démonstration créé dans l'API locale, puis chaque capture est habillée en visuel
// (fond de la marque, titre, cadre de téléphone ou de tablette) aux tailles exactes demandées par
// App Store Connect. Pas de barre d'état simulée (guideline 2.3.10), pas de données inventées
// présentées comme réelles : l'équipe de démo est fictive et ses écrans sont ceux de l'appli.
//
// Prérequis : l'API locale (`next dev -p 3100` avec sa base) et l'appli en web :
//   cd apps/mobile && EXPO_PUBLIC_API_URL=http://localhost:3100 npx expo start --web --port 8081
// Puis, depuis la racine : node scripts/store-screenshots/build.mjs
// Player (appli sur le port 8082) : node scripts/store-screenshots/build.mjs player
//   avec : cd apps/mobile-player && EXPO_PUBLIC_API_URL=http://localhost:3100 npx expo start --web --port 8082
// Une seule taille : node scripts/store-screenshots/build.mjs <coach|player> <iphone63|iphone65|ipad>
import { chromium } from "@playwright/test";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { composeUpcomingMatch, createDemoCoach } from "./demo-coach.mjs";
import { createDemoPlayer } from "./demo-player.mjs";

const REPO_ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const KIND = process.argv[2] === "player" ? "player" : "coach";
const APP = process.env.MOBILE_URL ?? (KIND === "player" ? "http://localhost:8082" : "http://localhost:8081");
const API = process.env.API_URL ?? "http://localhost:3100";
const STORE = join(REPO_ROOT, "apps", KIND === "player" ? "mobile-player" : "mobile", "store-assets", "app-store");
const BRAND = KIND === "player" ? "EvolyFoot Player" : "EvolyFoot Coach";
const TITLE_FONT = `data:font/ttf;base64,${readFileSync(join(REPO_ROOT, "apps", "mobile", "assets", "fonts", "BarlowCondensed-ExtraBold.ttf")).toString("base64")}`;
const RAW = join(tmpdir(), "evolyfoot-store-raw");

// Viewport de capture puis canevas final (px CSS × échelle = pixels livrés).
const DEVICES = {
  iphone65: {
    phone: true,
    capture: { width: 390, height: 844, deviceScaleFactor: 3 },
    canvas: { width: 414, height: 896, deviceScaleFactor: 3 }, // 1242×2688 (6,5")
    outDir: join(STORE, "screenshots-6.5in"),
    frameWidth: 318,
    radius: 36,
  },
  iphone63: {
    phone: true,
    capture: { width: 390, height: 844, deviceScaleFactor: 3 },
    canvas: { width: 402, height: 874, deviceScaleFactor: 3 }, // 1206×2622 (6,3")
    outDir: join(STORE, "screenshots-6.3in"),
    frameWidth: 308,
    radius: 36,
  },
  ipad: {
    phone: false,
    capture: { width: 820, height: 1180, deviceScaleFactor: 2 },
    canvas: { width: 1032, height: 1376, deviceScaleFactor: 2 }, // 2064×2752 (13")
    outDir: join(STORE, "screenshots-ipad-13in"),
    frameWidth: 760,
    radius: 36,
  },
};

const COACH_SCREENS = [
  { name: "1-accueil", path: "/", title: "Ta semaine de coach, prête", subtitle: "Prochaine séance, match et ajustements" },
  { name: "2-saison", path: "/saison", title: "Une saison construite pour ton équipe", subtitle: "36 semaines guidées selon tes priorités" },
  {
    name: "3-seance",
    path: "/saison/seance/5?semaine=3&creneau=0",
    title: "Des séances clés en main",
    subtitle: "Schémas, consignes et variantes",
    scrollTo: "Jongler à deux",
  },
  { name: "4-bibliotheque", path: "/bibliotheque", title: "Une bibliothèque d’exercices", subtitle: "Filtrée par thème et par moment de séance" },
  { name: "5-matchs", path: "/match", title: "Tes matchs, de la convocation au score", subtitle: "Composition, réponses des joueurs et résultats" },
  {
    name: "6-composition",
    path: "/match/{match}",
    title: "Place tes joueurs où tu veux",
    subtitle: "Composition libre sur le terrain",
    open: "Composition",
    scrollTo: "Débloquer les positions",
  },
  { name: "7-accueil-clair", path: "/", title: "Clair ou sombre, à ton goût", subtitle: "Un thème clair, lisible en plein jour", theme: "light" },
  {
    name: "8-seance-clair",
    path: "/saison/seance/5?semaine=3&creneau=0",
    title: "Tes exercices animés",
    subtitle: "Chaque situation, étape par étape",
    scrollTo: "Jongler à deux",
    theme: "light",
  },
];

const PLAYER_SCREENS = [
  { name: "1-carte", path: "/", title: "Ta carte de joueur", subtitle: "Ta note, tes matchs, tes buts et tes passes" },
  { name: "2-calendrier", path: "/calendrier", title: "Ton calendrier d’équipe", subtitle: "Convocations, lieux et réponse en un geste" },
  { name: "3-progression", path: "/progression", title: "Ta progression", subtitle: "Tes qualités, évaluation après évaluation" },
  { name: "4-messages", path: "/messages", title: "Les messages du coach", subtitle: "Convocations et annonces au même endroit" },
  { name: "5-notifications", path: "/reglages-notifications", title: "Notifications réglables", subtitle: "Écran verrouillé, déverrouillé, son" },
  { name: "6-carte-clair", path: "/", title: "Clair ou sombre, à ton goût", subtitle: "Un thème clair, lisible en plein jour", theme: "light" },
];
const SCREENS = KIND === "player" ? PLAYER_SCREENS : COACH_SCREENS;

/** L'API locale n'a pas de CORS : ses appels passent par Playwright, côté Node. */
async function routeApi(context) {
  const api = new URL(API);
  await context.route("**/*", async (route) => {
    const request = route.request();
    if (new URL(request.url()).host !== api.host) return route.continue();
    const cors = {
      "access-control-allow-origin": APP,
      "access-control-allow-headers": "authorization, content-type, x-client-platform, x-evaluation-scale",
      "access-control-allow-methods": "GET, POST, PUT, PATCH, DELETE",
    };
    if (request.method() === "OPTIONS") return route.fulfill({ status: 204, headers: cors });
    const response = await route.fetch();
    return route.fulfill({ response, headers: { ...response.headers(), ...cors } });
  });
}

async function captureRaw(browser, name, device, token, matchId) {
  const files = {};
  for (const theme of ["dark", "light"]) {
    const screens = SCREENS.filter((screen) => (screen.theme ?? "dark") === theme);
    Object.assign(files, await captureScreens(browser, name, device, token, matchId, theme, screens));
  }
  return files;
}

async function captureScreens(browser, name, device, token, matchId, theme, screens) {
  const context = await browser.newContext({
    viewport: { width: device.capture.width, height: device.capture.height },
    deviceScaleFactor: device.capture.deviceScaleFactor,
    isMobile: device.phone,
    hasTouch: true,
    colorScheme: theme,
    locale: "fr-FR",
    timezoneId: "Europe/Paris",
  });
  await context.addInitScript((value) => localStorage.setItem("evolyfoot.session-token", value), token);
  await routeApi(context);
  // Le choix du thème n'est pas gardé sur le web : le thème clair est imposé dans le code servi.
  if (theme === "light") {
    await context.route(/entry\.bundle/, async (route) => {
      const response = await route.fetch();
      return route.fulfill({ response, body: (await response.text()).replace(/parseTheme\)\(stored\)/g, 'parseTheme)("light")') });
    });
  }
  const page = await context.newPage();
  const files = {};
  for (const screen of screens) {
    await page.goto(`${APP}${screen.path.replace("{match}", matchId)}`, { waitUntil: "networkidle" });
    if (screen.open) await page.getByText(screen.open, { exact: true }).first().click();
    if (screen.scrollTo) {
      // Le formulaire de préparation occupe le haut de l'écran : on montre la première situation.
      await page.getByText(screen.scrollTo, { exact: true }).evaluate((el) => {
        // Sous l'en-tête fixe de l'écran.
        el.style.scrollMarginTop = "76px";
        el.scrollIntoView({ block: "start" });
      });
    }
    await page.waitForTimeout(2000);
    // Bouton des outils de développement d'Expo.
    await page.addStyleTag({ content: "body > *:not(#root) { display: none !important; }" });
    const file = join(RAW, `${KIND}-${name}-${screen.name}.png`);
    await page.screenshot({ path: file });
    files[screen.name] = file;
    console.log(`capturé ${file}`);
  }
  await context.close();
  return files;
}

function composeHtml(screen, device, imageDataUrl) {
  return `<!doctype html><html><head><meta charset="utf-8">
<style>
  @font-face { font-family: "Barlow Condensed"; font-weight: 800; src: url("${TITLE_FONT}"); }
  * { box-sizing: border-box; margin: 0; }
  html, body { width: ${device.canvas.width}px; height: ${device.canvas.height}px; }
  body {
    font-family: "Segoe UI", system-ui, sans-serif;
    color: #fff;
    overflow: hidden;
    background:
      radial-gradient(110% 55% at 90% 0%, rgba(47, 212, 255, 0.32), transparent 60%),
      radial-gradient(90% 50% at 0% 100%, rgba(47, 212, 255, 0.18), transparent 60%),
      linear-gradient(165deg, #070b12 0%, #0f2233 55%, #123349 100%);
    display: flex;
    flex-direction: column;
    align-items: center;
    padding-top: ${device.phone ? 64 : 90}px;
  }
  .brand { font-size: ${device.phone ? 13 : 18}px; font-weight: 800; letter-spacing: 0.18em; text-transform: uppercase; color: #2fd4ff; }
  h1 { margin-top: 12px; max-width: 90%; text-align: center; font: 800 ${device.phone ? 42 : 68}px/1 "Barlow Condensed", sans-serif; text-transform: uppercase; }
  p { margin-top: 12px; padding: 0 ${device.phone ? 24 : 40}px; text-align: center; text-wrap: balance; font-size: ${device.phone ? 17 : 26}px; font-weight: 500; color: rgba(255, 255, 255, 0.8); }
  .frame {
    margin-top: ${device.phone ? 36 : 56}px;
    width: ${device.frameWidth}px;
    padding: ${device.phone ? 10 : 14}px;
    border-radius: ${device.radius + 10}px;
    background: #05080d;
    box-shadow: 0 40px 80px rgba(0, 0, 0, 0.5), 0 0 0 2px rgba(47, 212, 255, 0.18);
  }
  .screen { overflow: hidden; border-radius: ${device.radius}px; }
  .screen img { display: block; width: 100%; }
</style></head><body>
  <div class="brand">${BRAND}</div>
  <h1>${screen.title}</h1>
  <p>${screen.subtitle}</p>
  <div class="frame"><div class="screen"><img src="${imageDataUrl}" alt=""></div></div>
</body></html>`;
}

// Marge sous la barre d'onglets, comme sur un vrai téléphone : les coins arrondis ne rognent pas les libellés.
const PHONE_SAFE_AREA = 18;

/** Dans la page : prolonge le bas de l'écran de sa propre couleur, puis réduit le téléphone pour qu'il tienne entier. */
async function fitPhone(safeArea) {
  const frame = document.querySelector(".frame");
  const screen = document.querySelector(".screen");
  const image = screen.querySelector("img");
  await image.decode();
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 1;
  const context = canvas.getContext("2d");
  context.drawImage(image, image.naturalWidth / 2, image.naturalHeight - 2, 1, 1, 0, 0, 1, 1);
  const [r, g, b] = context.getImageData(0, 0, 1, 1).data;
  screen.style.background = `rgb(${r}, ${g}, ${b})`;
  screen.style.paddingBottom = `${safeArea}px`;
  const excess = frame.getBoundingClientRect().bottom - (window.innerHeight - 14);
  if (excess > 0) frame.style.width = `${frame.offsetWidth - (excess * image.naturalWidth) / image.naturalHeight}px`;
}

async function compose(browser, device, rawFiles) {
  mkdirSync(device.outDir, { recursive: true });
  const context = await browser.newContext({
    viewport: { width: device.canvas.width, height: device.canvas.height },
    deviceScaleFactor: device.canvas.deviceScaleFactor,
  });
  const page = await context.newPage();
  for (const screen of SCREENS) {
    const data = readFileSync(rawFiles[screen.name]).toString("base64");
    const html = join(RAW, `compose-${KIND}-${device.canvas.width}.html`);
    writeFileSync(html, composeHtml(screen, device, `data:image/png;base64,${data}`));
    await page.goto(`file://${html.replace(/\\/g, "/")}`, { waitUntil: "load" });
    if (device.phone) await page.evaluate(fitPhone, PHONE_SAFE_AREA);
    const out = join(device.outDir, `${screen.name}.png`);
    await page.screenshot({ path: out });
    console.log(`composé ${out}`);
  }
  await context.close();
}

// COMPOSE_ONLY=1 : refait les visuels à partir des dernières captures, sans l'appli ni l'API.
const composeOnly = process.env.COMPOSE_ONLY === "1";

mkdirSync(RAW, { recursive: true });
// DEMO_COACH_TOKEN et DEMO_PLAYER_TOKEN : comptes de démonstration déjà préparés sur l'API locale (historique plus fourni).
const { DEMO_COACH_TOKEN, DEMO_PLAYER_TOKEN } = process.env;
const coach = composeOnly ? null : DEMO_COACH_TOKEN ? { token: DEMO_COACH_TOKEN } : await createDemoCoach(API);
// Le compte joueur ajoute aussi les matchs de l'équipe : créé dans les deux cas, pour que l'écran Matchs du coach soit rempli.
const player = composeOnly ? null : DEMO_PLAYER_TOKEN ? { token: DEMO_PLAYER_TOKEN } : await createDemoPlayer(API, coach.token);
const token = (KIND === "player" ? player : coach)?.token;
const matchId = composeOnly || KIND === "player" ? null : await composeUpcomingMatch(API, coach.token);
// CHROMIUM_PATH : navigateur déjà installé, si celui de Playwright manque.
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
try {
  const only = process.argv[3];
  for (const [name, device] of Object.entries(DEVICES)) {
    if (only && only !== name) continue;
    const raw = composeOnly
      ? Object.fromEntries(SCREENS.map((screen) => [screen.name, join(RAW, `${KIND}-${name}-${screen.name}.png`)]))
      : await captureRaw(browser, name, device, token, matchId);
    await compose(browser, device, raw);
  }
} finally {
  await browser.close();
}
