#!/usr/bin/env node
// Remplace les images de la fiche Google Play (captures téléphone et tablette, image de présentation) par celles du
// dépôt (apps/<appli>/store-assets/google-play), via l'API Google Play Developer Publishing. Ne touche ni aux textes
// ni aux versions publiées. Une seule modification (« edit ») : si un envoi échoue, rien n'est changé.
//
//   GOOGLE_PLAY_SERVICE_ACCOUNT_JSON=<json>  (même secret que deploy-android.yml)
//   PACKAGE_NAME=com.evolyfoot.coach
//   ASSETS_DIR=apps/mobile/store-assets/google-play
//   DRY_RUN=true  (facultatif : tout envoyer et valider sans publier)
import { createSign } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

const { GOOGLE_PLAY_SERVICE_ACCOUNT_JSON, PACKAGE_NAME, ASSETS_DIR, LANGUAGE = "fr-FR", DRY_RUN = "false" } = process.env;
for (const [name, value] of Object.entries({ GOOGLE_PLAY_SERVICE_ACCOUNT_JSON, PACKAGE_NAME, ASSETS_DIR })) {
  if (!value) {
    console.error(`✗ ${name} est obligatoire.`);
    process.exit(1);
  }
}

function base64url(input) {
  return Buffer.from(input).toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

/** Service-account JWT-bearer OAuth2 flow -- https://developers.google.com/identity/protocols/oauth2/service-account#jwt-auth */
async function getAccessToken(serviceAccount) {
  const now = Math.floor(Date.now() / 1000);
  const header = base64url(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  const claims = base64url(
    JSON.stringify({
      iss: serviceAccount.client_email,
      scope: "https://www.googleapis.com/auth/androidpublisher",
      aud: "https://oauth2.googleapis.com/token",
      iat: now,
      exp: now + 3600,
    }),
  );
  const signer = createSign("RSA-SHA256");
  signer.update(`${header}.${claims}`);
  signer.end();
  const signature = base64url(signer.sign(serviceAccount.private_key));
  const jwt = `${header}.${claims}.${signature}`;

  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion: jwt,
    }),
  });
  if (!res.ok) {
    throw new Error(`Token exchange failed: ${res.status} ${await res.text()}`);
  }
  const { access_token: accessToken } = await res.json();
  return accessToken;
}

const HOST = "https://androidpublisher.googleapis.com";
const APP = `/androidpublisher/v3/applications/${encodeURIComponent(PACKAGE_NAME)}/edits`;

async function api(accessToken, method, path, image) {
  const res = await fetch(`${HOST}${path}`, {
    method,
    headers: { Authorization: `Bearer ${accessToken}`, ...(image ? { "Content-Type": "image/png" } : {}) },
    body: image,
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`${method} ${path} : ${res.status} ${text}`);
  return text ? JSON.parse(text) : null;
}

const pngs = (folder) =>
  readdirSync(join(ASSETS_DIR, folder))
    .filter((name) => name.endsWith(".png"))
    .sort()
    .map((name) => join(ASSETS_DIR, folder, name));

async function main() {
  const accessToken = await getAccessToken(JSON.parse(GOOGLE_PLAY_SERVICE_ACCOUNT_JSON));
  const { id } = await api(accessToken, "POST", APP);
  const images = {
    phoneScreenshots: pngs("phone"),
    sevenInchScreenshots: pngs("tablet"),
    tenInchScreenshots: pngs("tablet"),
    featureGraphic: [join(ASSETS_DIR, "feature-graphic-1024x500.png")],
  };
  for (const [type, files] of Object.entries(images)) {
    await api(accessToken, "DELETE", `${APP}/${id}/listings/${LANGUAGE}/${type}`);
    for (const file of files) await api(accessToken, "POST", `/upload${APP}/${id}/listings/${LANGUAGE}/${type}?uploadType=media`, readFileSync(file));
    console.log(`${type} : ${files.length} image(s)`);
  }
  if (DRY_RUN === "true") {
    await api(accessToken, "POST", `${APP}/${id}:validate`);
    await api(accessToken, "DELETE", `${APP}/${id}`);
    console.log("✓ Images valides, rien n'a été publié (essai).");
    return;
  }
  await api(accessToken, "POST", `${APP}/${id}:commit`);
  console.log(`✓ Fiche Google Play de ${PACKAGE_NAME} mise à jour.`);
}

main().catch((error) => {
  console.error("✗", error.message);
  process.exit(1);
});
