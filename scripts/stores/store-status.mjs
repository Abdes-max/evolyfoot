// État des applis EvolyFoot (Coach, Player) sur l'App Store et Google Play, en lecture seule.
// L'édition Play ouverte pour lire les pistes est toujours supprimée, rien n'est modifié.
// Env : APP_STORE_CONNECT_API_KEY_BASE64, APP_STORE_CONNECT_KEY_ID, APP_STORE_CONNECT_ISSUER_ID,
//       GOOGLE_PLAY_SERVICE_ACCOUNT_JSON (mêmes secrets que deploy-ios.yml / deploy-android.yml).
// Utilisé par store-daily.mjs ; `node scripts/stores/store-status.mjs` affiche l'état en JSON.

import { createSign } from "node:crypto";
import { fileURLToPath } from "node:url";

export const APPS = [
  { name: "coach", label: "Coach", bundle: "com.evolyfoot.coach", dir: "apps/mobile" },
  { name: "player", label: "Player", bundle: "com.evolyfoot.player", dir: "apps/mobile-player" },
];

const b64url = (input) => (Buffer.isBuffer(input) ? input : Buffer.from(input)).toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");

function jwt(alg, header, claims, key) {
  const unsigned = `${b64url(JSON.stringify(header))}.${b64url(JSON.stringify(claims))}`;
  const signer = createSign(alg === "ES256" ? "sha256" : "RSA-SHA256");
  signer.update(unsigned);
  signer.end();
  const signature = alg === "ES256" ? signer.sign({ key, dsaEncoding: "ieee-p1363" }) : signer.sign(key);
  return `${unsigned}.${b64url(signature)}`;
}

async function call(url, token, method = "GET", body) {
  const res = await fetch(url, {
    method,
    headers: { Authorization: `Bearer ${token}`, ...(body ? { "Content-Type": "application/json" } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`${method} ${url.replace(/^https:\/\/[^/]+/, "")} : ${res.status} ${text.slice(0, 300)}`);
  return text ? JSON.parse(text) : null;
}

/** Client App Store Connect (method, path, body) => JSON, ou null sans secrets. */
export function appStoreApi() {
  const { APP_STORE_CONNECT_API_KEY_BASE64: key, APP_STORE_CONNECT_KEY_ID: kid, APP_STORE_CONNECT_ISSUER_ID: iss } = process.env;
  if (!key || !kid || !iss) return null;
  const now = Math.floor(Date.now() / 1000);
  const token = jwt(
    "ES256",
    { alg: "ES256", kid, typ: "JWT" },
    { iss, iat: now, exp: now + 1200, aud: "appstoreconnect-v1" },
    Buffer.from(key, "base64").toString("utf8"),
  );
  return (method, path, body) => call(`https://api.appstoreconnect.apple.com/v1${path}`, token, method, body);
}

/**
 * { appId, appStoreVersions: [{ version, state, build }],
 *   testFlightBuilds: [{ id, version, build, processingState, externalBuildState }],
 *   betaGroups: [{ id, name, publicLinkEnabled, buildIds }] } (groupes de test externes seulement)
 */
async function readAppStore(app) {
  const client = appStoreApi();
  if (!client) return { skipped: "secrets App Store Connect absents" };
  const api = (path) => client("GET", path);
  try {
    const id = (await api(`/apps?filter[bundleId]=${app.bundle}`)).data[0]?.id;
    if (!id) return { error: `appli ${app.bundle} introuvable` };
    const versions = await api(`/apps/${id}/appStoreVersions?limit=5&include=build&fields[builds]=version`);
    const buildOf = Object.fromEntries((versions.included ?? []).map((b) => [b.id, b.attributes.version]));
    const builds = await api(
      `/builds?filter[app]=${id}&sort=-uploadedDate&limit=10&include=preReleaseVersion,buildBetaDetail&fields[builds]=version,processingState,uploadedDate,preReleaseVersion,buildBetaDetail&fields[preReleaseVersions]=version&fields[buildBetaDetails]=externalBuildState`,
    );
    const included = builds.included ?? [];
    const marketing = Object.fromEntries(included.filter((i) => i.type === "preReleaseVersions").map((p) => [p.id, p.attributes.version]));
    const betaState = Object.fromEntries(included.filter((i) => i.type === "buildBetaDetails").map((d) => [d.id, d.attributes.externalBuildState]));
    // Le filtre isInternalGroup n'est pas accepté sur /apps/{id}/betaGroups : on trie ici. Une erreur sur les
    // groupes TestFlight ne doit pas rendre l'App Store illisible : on la signale seulement.
    const betaGroups = [];
    let betaGroupsError = null;
    try {
      const groups = await api(`/apps/${id}/betaGroups?fields[betaGroups]=name,isInternalGroup,publicLinkEnabled&limit=50`);
      for (const g of groups.data.filter((group) => !group.attributes.isInternalGroup)) {
        const inGroup = await api(`/betaGroups/${g.id}/builds?limit=50&fields[builds]=version`);
        betaGroups.push({
          id: g.id,
          name: g.attributes.name,
          publicLinkEnabled: Boolean(g.attributes.publicLinkEnabled),
          buildIds: inGroup.data.map((b) => b.id),
        });
      }
    } catch (error) {
      betaGroupsError = error.message.slice(0, 300);
    }
    return {
      appId: id,
      appStoreVersions: versions.data.map((v) => ({
        version: v.attributes.versionString,
        state: v.attributes.appStoreState,
        build: buildOf[v.relationships?.build?.data?.id] ?? null,
      })),
      testFlightBuilds: builds.data.map((b) => ({
        id: b.id,
        version: marketing[b.relationships?.preReleaseVersion?.data?.id] ?? null,
        build: b.attributes.version,
        processingState: b.attributes.processingState,
        externalBuildState: betaState[b.relationships?.buildBetaDetail?.data?.id] ?? null,
      })),
      betaGroups,
      betaGroupsError,
    };
  } catch (error) {
    return { error: error.message };
  }
}

let playToken;
async function googleToken() {
  if (playToken) return playToken;
  const sa = JSON.parse(process.env.GOOGLE_PLAY_SERVICE_ACCOUNT_JSON);
  const now = Math.floor(Date.now() / 1000);
  const assertion = jwt(
    "RS256",
    { alg: "RS256", typ: "JWT" },
    { iss: sa.client_email, scope: "https://www.googleapis.com/auth/androidpublisher", aud: "https://oauth2.googleapis.com/token", iat: now, exp: now + 3600 },
    sa.private_key,
  );
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion }),
  });
  if (!res.ok) throw new Error(`authentification Google Play refusée (${res.status})`);
  playToken = (await res.json()).access_token;
  return playToken;
}

/** { tracks: [{ track, releases: [{ versionCodes, status }] }] } */
async function readPlay(app) {
  if (!process.env.GOOGLE_PLAY_SERVICE_ACCOUNT_JSON) return { skipped: "secret Google Play absent" };
  const base = `https://androidpublisher.googleapis.com/androidpublisher/v3/applications/${app.bundle}`;
  let token;
  let editId;
  try {
    token = await googleToken();
    editId = (await call(`${base}/edits`, token, "POST")).id;
    const { tracks = [] } = await call(`${base}/edits/${editId}/tracks`, token);
    return {
      tracks: tracks.map((t) => ({
        track: t.track,
        releases: (t.releases ?? []).map((r) => ({ versionCodes: r.versionCodes ?? [], status: r.status })),
      })),
    };
  } catch (error) {
    return { error: error.message };
  } finally {
    if (editId) await fetch(`${base}/edits/${editId}`, { method: "DELETE", headers: { Authorization: `Bearer ${token}` } }).catch(() => {});
  }
}

/** { coach: { appStore, play }, player: { appStore, play } } */
export async function readStoreStatus() {
  const entries = await Promise.all(APPS.map(async (app) => [app.name, { appStore: await readAppStore(app), play: await readPlay(app) }]));
  return Object.fromEntries(entries);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  console.log(JSON.stringify(await readStoreStatus(), null, 2));
}
