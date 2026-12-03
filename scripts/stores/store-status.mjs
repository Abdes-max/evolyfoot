#!/usr/bin/env node
// Rapport en lecture seule de l'état des applis EvolyFoot (Coach, Player) sur l'App Store et Google Play.
// Aucune écriture côté stores : l'édition Play ouverte pour lire les pistes est supprimée à la fin.
// Env : APP_STORE_CONNECT_API_KEY_BASE64, APP_STORE_CONNECT_KEY_ID, APP_STORE_CONNECT_ISSUER_ID,
//       GOOGLE_PLAY_SERVICE_ACCOUNT_JSON (mêmes secrets que deploy-ios.yml / deploy-android.yml).
// Sortie : Markdown sur stdout. Code de sortie 0 même si un store est injoignable (l'erreur figure dans le rapport).

import { createSign } from "node:crypto";

const APPS = [
  { name: "Coach", bundle: "com.evolyfoot.coach" },
  { name: "Player", bundle: "com.evolyfoot.player" },
];

const b64url = (input) => (Buffer.isBuffer(input) ? input : Buffer.from(input)).toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");

function sign(alg, header, claims, key) {
  const head = b64url(JSON.stringify(header));
  const body = b64url(JSON.stringify(claims));
  const signer = createSign(alg === "ES256" ? "sha256" : "RSA-SHA256");
  signer.update(`${head}.${body}`);
  signer.end();
  const signature = alg === "ES256" ? signer.sign({ key, dsaEncoding: "ieee-p1363" }) : signer.sign(key);
  return `${head}.${body}.${b64url(signature)}`;
}

async function call(url, token, method = "GET") {
  const res = await fetch(url, { method, headers: { Authorization: `Bearer ${token}` } });
  const text = await res.text();
  if (!res.ok) throw new Error(`${method} ${url.replace(/^https:\/\/[^/]+/, "")} : ${res.status} ${text.slice(0, 300)}`);
  return text ? JSON.parse(text) : null;
}

const IOS_STATES = {
  READY_FOR_SALE: "en vente",
  READY_FOR_DISTRIBUTION: "en vente",
  WAITING_FOR_REVIEW: "en attente de revue",
  IN_REVIEW: "en cours de revue",
  PENDING_DEVELOPER_RELEASE: "approuvée, à publier",
  PENDING_APPLE_RELEASE: "approuvée, publication par Apple",
  PROCESSING_FOR_APP_STORE: "approuvée, en traitement",
  REJECTED: "REJETÉE par Apple",
  METADATA_REJECTED: "fiche REJETÉE par Apple",
  DEVELOPER_REJECTED: "retirée de la revue",
  PREPARE_FOR_SUBMISSION: "en préparation",
  INVALID_BINARY: "build invalide",
  WAITING_FOR_EXPORT_COMPLIANCE: "conformité export à fournir",
};

async function ios() {
  const { APP_STORE_CONNECT_API_KEY_BASE64: key, APP_STORE_CONNECT_KEY_ID: kid, APP_STORE_CONNECT_ISSUER_ID: iss } = process.env;
  if (!key || !kid || !iss) return ["_Secrets App Store Connect absents._"];
  const now = Math.floor(Date.now() / 1000);
  const jwt = sign(
    "ES256",
    { alg: "ES256", kid, typ: "JWT" },
    { iss, iat: now, exp: now + 1200, aud: "appstoreconnect-v1" },
    Buffer.from(key, "base64").toString("utf8"),
  );
  const api = (path) => call(`https://api.appstoreconnect.apple.com/v1${path}`, jwt);
  const lines = ["| Appli | Version | Build | État | Depuis |", "|---|---|---|---|---|"];
  const alerts = [];
  for (const app of APPS) {
    try {
      const found = await api(`/apps?filter[bundleId]=${app.bundle}`);
      const id = found.data[0]?.id;
      if (!id) {
        lines.push(`| ${app.name} | – | – | appli introuvable | – |`);
        continue;
      }
      const versions = await api(`/apps/${id}/appStoreVersions?limit=3&include=build&fields[builds]=version`);
      const builds = Object.fromEntries((versions.included ?? []).map((b) => [b.id, b.attributes.version]));
      for (const v of versions.data.slice(0, 2)) {
        const state = v.attributes.appVersionState ?? v.attributes.appStoreState;
        const build = builds[v.relationships?.build?.data?.id] ?? "–";
        const label = IOS_STATES[state] ?? state;
        lines.push(`| ${app.name} | ${v.attributes.versionString} | ${build} | ${label} | ${(v.attributes.createdDate ?? "").slice(0, 10)} |`);
        if (/REJECTED|INVALID/.test(state) && state !== "DEVELOPER_REJECTED")
          alerts.push(
            `iOS ${app.name} ${v.attributes.versionString} : ${label}. Motif dans App Store Connect, App Review : https://appstoreconnect.apple.com/apps/${id}/appstore`,
          );
      }
      const latest = await api(`/builds?filter[app]=${id}&sort=-uploadedDate&limit=1&fields[builds]=version,processingState,uploadedDate`);
      const b = latest.data[0];
      if (b)
        lines.push(
          `| ${app.name} | dernier build TestFlight | ${b.attributes.version} | ${b.attributes.processingState} | ${b.attributes.uploadedDate.slice(0, 10)} |`,
        );
    } catch (error) {
      lines.push(`| ${app.name} | – | – | erreur : ${error.message.replace(/\|/g, "/")} | – |`);
    }
  }
  return [...lines, ...(alerts.length ? ["", ...alerts.map((a) => `> ⚠️ ${a}`)] : [])];
}

const PLAY_STATUS = { completed: "publiée", inProgress: "déploiement progressif", draft: "brouillon", halted: "interrompue" };
const TRACKS = { internal: "test interne", alpha: "test fermé", beta: "test ouvert", production: "production" };

async function play() {
  const raw = process.env.GOOGLE_PLAY_SERVICE_ACCOUNT_JSON;
  if (!raw) return ["_Secret Google Play absent._"];
  const sa = JSON.parse(raw);
  const now = Math.floor(Date.now() / 1000);
  const assertion = sign(
    "RS256",
    { alg: "RS256", typ: "JWT" },
    { iss: sa.client_email, scope: "https://www.googleapis.com/auth/androidpublisher", aud: "https://oauth2.googleapis.com/token", iat: now, exp: now + 3600 },
    sa.private_key,
  );
  const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion }),
  });
  if (!tokenRes.ok) return [`_Authentification Google Play refusée : ${tokenRes.status}_`];
  const token = (await tokenRes.json()).access_token;
  const lines = ["| Appli | Piste | versionCode | Statut |", "|---|---|---|---|"];
  for (const app of APPS) {
    const base = `https://androidpublisher.googleapis.com/androidpublisher/v3/applications/${app.bundle}`;
    let editId;
    try {
      editId = (await call(`${base}/edits`, token, "POST")).id;
      const { tracks = [] } = await call(`${base}/edits/${editId}/tracks`, token);
      for (const t of tracks.filter((t) => TRACKS[t.track] && t.releases?.length)) {
        for (const r of t.releases)
          lines.push(
            `| ${app.name} | ${TRACKS[t.track]} | ${(r.versionCodes ?? []).join(", ") || "–"} | ${PLAY_STATUS[r.status] ?? r.status}${r.userFraction ? ` (${Math.round(r.userFraction * 100)} %)` : ""} |`,
          );
      }
    } catch (error) {
      lines.push(`| ${app.name} | – | – | erreur : ${error.message.replace(/\|/g, "/")} |`);
    } finally {
      if (editId) await fetch(`${base}/edits/${editId}`, { method: "DELETE", headers: { Authorization: `Bearer ${token}` } }).catch(() => {});
    }
  }
  lines.push(
    "",
    "_Google ne publie pas par API l'état de la revue d'une release en production : une release « publiée » en production est en ligne une fois la revue de Google passée (quelques heures à quelques jours)._",
  );
  return lines;
}

const date = new Date().toLocaleDateString("fr-FR", { timeZone: "Europe/Paris", weekday: "long", day: "numeric", month: "long", year: "numeric" });
const [iosLines, playLines] = await Promise.all([ios().catch((e) => [`_Erreur : ${e.message}_`]), play().catch((e) => [`_Erreur : ${e.message}_`])]);
console.log(
  [`## Rapport stores EvolyFoot · ${date}`, "", "### App Store (iOS)", "", ...iosLines, "", "### Google Play (Android)", "", ...playLines].join("\n"),
);
