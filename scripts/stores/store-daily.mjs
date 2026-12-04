#!/usr/bin/env node
// Suivi quotidien des stores (store-daily.yml) pour Coach et Player : lit les deux stores,
// applique les règles de lib/store-plan.mjs avec les scripts existants
// (promote-android-release.mjs, submit-ios-app-store.mjs), puis écrit un rapport court en
// français dans store-daily-report.md (commenté sur l'issue de suivi) et $GITHUB_STEP_SUMMARY.
//
// Env : secrets de store-status.mjs, REVIEW_<APP>_LOGIN / REVIEW_<APP>_PASSWORD (compte de
// démo pour la revue Apple), DRY_RUN=true pour seulement planifier.
// Ne retire jamais une version de la revue Apple, ne change jamais de piste ni de testeurs Play.

import { spawnSync } from "node:child_process";
import { appendFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { planStoreActions, trackCode } from "./lib/store-plan.mjs";
import { APPS, appStoreApi, readStoreStatus } from "./store-status.mjs";

const scripts = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const dryRun = process.env.DRY_RUN === "true";
const runUrl = process.env.GITHUB_RUN_ID ? `${process.env.GITHUB_SERVER_URL}/${process.env.GITHUB_REPOSITORY}/actions/runs/${process.env.GITHUB_RUN_ID}` : null;

const IOS_STATES = {
  READY_FOR_SALE: "en vente",
  READY_FOR_DISTRIBUTION: "en vente",
  WAITING_FOR_REVIEW: "en attente de revue",
  IN_REVIEW: "en revue",
  PENDING_DEVELOPER_RELEASE: "approuvée, à publier",
  PENDING_APPLE_RELEASE: "approuvée",
  PROCESSING_FOR_APP_STORE: "approuvée, en traitement",
  REJECTED: "refusée par Apple",
  METADATA_REJECTED: "fiche refusée par Apple",
  DEVELOPER_REJECTED: "retirée de la revue",
  PREPARE_FOR_SUBMISSION: "en préparation",
  INVALID_BINARY: "build invalide",
};

function run(script, env) {
  const result = spawnSync("node", [join(scripts, script)], { env: { ...process.env, ...env }, encoding: "utf8" });
  const output = `${result.stdout ?? ""}${result.stderr ?? ""}`;
  console.log(`--- ${script} ${JSON.stringify({ ...env, REVIEW_DEMO_PASSWORD: env.REVIEW_DEMO_PASSWORD ? "***" : "" })}\n${output}`);
  return { ok: result.status === 0, output };
}

const lastLine = (output, marker) =>
  output
    .split("\n")
    .filter((l) => l.includes(marker))
    .at(-1)
    ?.trim() ?? "";

function describe(action) {
  if (action.kind === "ios-submit") return `App Store : soumission de ${action.version} (build ${action.build})`;
  if (action.kind === "testflight-add") return `TestFlight : build ${action.build} ajouté au groupe « ${action.group} »`;
  if (action.kind === "testflight-submit") return `TestFlight : build ${action.build} envoyé à la revue bêta d'Apple`;
  return `Google Play : version ${action.versionCode} vers ${action.track === "alpha" ? "le test fermé" : "la production"}`;
}

const WHATS_NEW =
  "Nouvelle version bêta. Merci de signaler tout bug ou écran peu clair avec le bouton « Envoyer un commentaire » de TestFlight (une capture d'écran suffit).";

/** Ajout d'un build à un groupe externe, ou envoi à la revue bêta (avec le texte « À tester » en français). */
async function executeTestFlight(action) {
  const api = appStoreApi();
  try {
    if (action.kind === "testflight-add") {
      await api("POST", `/betaGroups/${action.groupId}/relationships/builds`, { data: [{ type: "builds", id: action.buildId }] });
      return { ok: true, text: "fait" };
    }
    const localizations = await api("GET", `/builds/${action.buildId}/betaBuildLocalizations?limit=20`);
    const fr = localizations.data.find((l) => l.attributes.locale?.startsWith("fr"));
    if (!fr) {
      await api("POST", "/betaBuildLocalizations", {
        data: {
          type: "betaBuildLocalizations",
          attributes: { locale: "fr-FR", whatsNew: WHATS_NEW },
          relationships: { build: { data: { type: "builds", id: action.buildId } } },
        },
      });
    } else if (!fr.attributes.whatsNew) {
      await api("PATCH", `/betaBuildLocalizations/${fr.id}`, {
        data: { type: "betaBuildLocalizations", id: fr.id, attributes: { whatsNew: WHATS_NEW } },
      });
    }
    await api("POST", "/betaAppReviewSubmissions", {
      data: { type: "betaAppReviewSubmissions", relationships: { build: { data: { type: "builds", id: action.buildId } } } },
    });
    return { ok: true, text: "fait" };
  } catch (error) {
    console.error(error.message);
    return { ok: false, text: `échec : ${error.message.slice(0, 200)}`, owner: true };
  }
}

function execute(app, action, failedAlpha) {
  if (action.kind === "play-promote") {
    if (action.track === "production" && failedAlpha) return { ok: false, text: "non tentée (la promotion en test fermé a échoué)" };
    const { ok, output } = run("play-store/promote-android-release.mjs", {
      PACKAGE_NAME: app.bundle,
      SOURCE_TRACK: action.track === "alpha" ? "internal" : "alpha",
      TARGET_TRACK: action.track,
      VERSION_CODE: String(action.versionCode),
      ROLLOUT_FRACTION: "1.0",
    });
    if (ok) return { ok, text: "faite" };
    if (action.track === "production" && /precondition/i.test(output)) {
      return {
        ok,
        text: "refusée par Google : accès à la production pas encore accordé (Play Console > Tableau de bord > Demander l'accès à la production)",
        owner: true,
      };
    }
    return { ok, text: `échec : ${lastLine(output, "✗") || "voir le log"}`, owner: true };
  }
  const prefix = `REVIEW_${app.name.toUpperCase()}`;
  const { ok, output } = run("app-store/submit-ios-app-store.mjs", {
    BUNDLE_ID: app.bundle,
    VERSION_STRING: action.version,
    BUILD_NUMBER: action.build,
    RELEASE_TYPE: "AFTER_APPROVAL",
    METADATA_FILE: `${app.dir}/store-assets/metadata.fr.json`,
    TEMPLATE_BUNDLE_ID: "com.arenapulse.mobile",
    SCREENSHOTS_DIR: "",
    RELEASE_NOTES: "",
    SUBMIT: "true",
    CANCEL_REVIEW: "false",
    REVIEW_DETAILS_ONLY: "false",
    REVIEW_DEMO_LOGIN: process.env[`${prefix}_LOGIN`] ?? "",
    REVIEW_DEMO_PASSWORD: process.env[`${prefix}_PASSWORD`] ?? "",
  });
  return ok ? { ok, text: "envoyée à Apple" } : { ok, text: `échec : ${lastLine(output, "✗") || "voir le log"}`, owner: true };
}

function stateLines(status) {
  const lines = [];
  const ios = status.appStore;
  if (ios?.appStoreVersions) {
    const v = ios.appStoreVersions[0];
    const tf = ios.testFlightBuilds?.[0];
    lines.push(
      `- App Store : ${v ? `${v.version} ${IOS_STATES[v.state] ?? v.state} (build ${v.build ?? "–"})` : "aucune version"}` +
        ` ; dernier build TestFlight : ${tf ? `${tf.version ?? "?"} (${tf.build}, ${tf.processingState})` : "–"}`,
    );
  } else {
    lines.push(`- App Store : illisible (${ios?.error ?? ios?.skipped})`);
  }
  for (const group of ios?.betaGroups ?? []) {
    const latest = ios.testFlightBuilds?.find((b) => group.buildIds.includes(b.id));
    lines.push(
      `- TestFlight « ${group.name} »${group.publicLinkEnabled ? " (lien public)" : ""} : ` +
        (latest ? `build ${latest.build}${latest.externalBuildState ? ` (${latest.externalBuildState})` : ""}` : "aucun build récent"),
    );
  }
  const play = status.play;
  if (play?.tracks) {
    const code = (name) => trackCode(play.tracks, name) || "–";
    lines.push(`- Google Play : interne ${code("internal")} / test fermé ${code("alpha")} / production ${code("production")}`);
  } else {
    lines.push(`- Google Play : illisible (${play?.error ?? play?.skipped})`);
  }
  return lines;
}

async function main() {
  const before = await readStoreStatus();
  const sections = [];
  let owner = false;
  let acted = false;
  const results = {};
  for (const app of APPS) {
    const plan = planStoreActions(before[app.name]);
    owner ||= plan.owner;
    const done = [];
    let failedAlpha = false;
    for (const action of plan.actions) {
      if (dryRun) {
        done.push(`- ${describe(action)} : prévue (essai à blanc)`);
        continue;
      }
      acted = true;
      const result = action.kind.startsWith("testflight-") ? await executeTestFlight(action) : execute(app, action, failedAlpha);
      if (action.kind === "play-promote" && action.track === "alpha" && !result.ok) failedAlpha = true;
      owner ||= Boolean(result.owner);
      done.push(`- ${describe(action)} : ${result.text}`);
    }
    results[app.name] = { plan, done };
  }
  const after = acted ? await readStoreStatus() : before;
  for (const app of APPS) {
    const { plan, done } = results[app.name];
    sections.push(
      `#### ${app.label}`,
      ...stateLines(after[app.name]),
      ...(done.length ? ["", "Actions :", ...done] : []),
      ...(plan.notes.length ? ["", ...plan.notes.map((n) => `- ${n}`)] : []),
      "",
    );
  }

  const date = new Date().toLocaleDateString("fr-FR", { timeZone: "Europe/Paris", weekday: "long", day: "numeric", month: "long" });
  const report = [
    `### ${date}${dryRun ? " (essai à blanc)" : ""}`,
    "",
    ...sections,
    ...(owner ? ["⚠️ **Une action de ta part est nécessaire** (voir ci-dessus).", ""] : []),
    ...(runUrl ? [`[Log du run](${runUrl})`] : []),
  ].join("\n");

  console.log(`\n${report}`);
  writeFileSync("store-daily-report.md", `${report}\n`);
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${report}\n`);
}

main().catch((error) => {
  writeFileSync("store-daily-report.md", `### Suivi des stores en échec\n\n${error.message}${runUrl ? `\n\n[Log du run](${runUrl})` : ""}\n`);
  console.error("✗", error.message);
  process.exit(1);
});
