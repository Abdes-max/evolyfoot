// Ce que le suivi quotidien doit faire pour une appli, à partir de l'état lu par store-status.mjs.
// Pur (aucune entrée-sortie) pour pouvoir tester les règles seules.
//
// Google Play :
//   - test interne en avance sur le test fermé (« alpha ») : on le promeut en test fermé
//     (même piste, mêmes testeurs : le test de 14 jours continue) ;
//   - test fermé en avance sur la production : une tentative de production par jour.
//     Google la refuse (« Precondition check failed ») tant que l'accès à la production
//     n'est pas accordé dans la Play Console : c'est signalé, jamais contourné.
// App Store (dernier build TestFlight prêt, version V, build B) :
//   - une version déjà chez Apple (en attente, en revue, à publier…) : rien, elle n'est
//     jamais retirée (elle repartirait en fin de file) ;
//   - V sans version App Store, ou en préparation : soumission ;
//   - V refusée : resoumise seulement avec un build plus récent que le build refusé ;
//   - V déjà en vente avec un build plus ancien : il faut une nouvelle version
//     (incrémenter expo.version dans app.json) : signalé.

/** États où la version est chez Apple : on n'y touche jamais. */
export const IN_FLIGHT_STATES = new Set([
  "WAITING_FOR_REVIEW",
  "IN_REVIEW",
  "PENDING_APPLE_RELEASE",
  "PENDING_DEVELOPER_RELEASE",
  "PROCESSING_FOR_APP_STORE",
  "PROCESSING_FOR_DISTRIBUTION",
  "READY_FOR_REVIEW",
  "WAITING_FOR_EXPORT_COMPLIANCE",
  "ACCEPTED",
]);
const REJECTED_STATES = new Set(["REJECTED", "METADATA_REJECTED", "DEVELOPER_REJECTED", "INVALID_BINARY"]);
const LIVE_STATES = new Set(["READY_FOR_SALE", "READY_FOR_DISTRIBUTION"]);

/** Plus grand versionCode d'une piste Play (0 si elle n'en a pas). */
export function trackCode(tracks, name) {
  const track = tracks.find((t) => t.track === name);
  const codes = (track?.releases ?? []).flatMap((r) => (r.versionCodes ?? []).map(Number));
  return codes.length ? Math.max(...codes) : 0;
}

/** « 1.10 » > « 1.9 » : comparaison numérique, partie par partie. */
export function compareVersions(a, b) {
  const pa = String(a).split(".").map(Number);
  const pb = String(b).split(".").map(Number);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const diff = (pa[i] ?? 0) - (pb[i] ?? 0);
    if (diff !== 0) return diff;
  }
  return 0;
}

function planPlay(play) {
  if (!play || play.error || play.skipped) {
    return { actions: [], notes: [`Google Play illisible : ${play?.error ?? play?.skipped}`] };
  }
  const internal = trackCode(play.tracks, "internal");
  const alpha = trackCode(play.tracks, "alpha");
  const production = trackCode(play.tracks, "production");
  const actions = [];
  if (internal > alpha) actions.push({ kind: "play-promote", track: "alpha", versionCode: internal });
  // La production reçoit ce que le test fermé contient après la promotion du jour.
  const closed = Math.max(alpha, internal > alpha ? internal : 0);
  if (closed > production) actions.push({ kind: "play-promote", track: "production", versionCode: closed });
  return { actions, notes: [] };
}

function planAppStore(appStore) {
  if (!appStore || appStore.error || appStore.skipped) {
    return { actions: [], notes: [`App Store illisible : ${appStore?.error ?? appStore?.skipped}`] };
  }
  const versions = appStore.appStoreVersions ?? [];
  const latest = (appStore.testFlightBuilds ?? [])
    .filter((b) => b.processingState === "VALID" && b.version)
    .sort((a, b) => compareVersions(b.version, a.version) || Number(b.build) - Number(a.build))[0];
  if (!latest) return { actions: [], notes: ["Aucun build TestFlight prêt (VALID)."] };

  const inFlight = versions.find((v) => IN_FLIGHT_STATES.has(v.state));
  if (inFlight) {
    return { actions: [], notes: [`Version ${inFlight.version} chez Apple (${inFlight.state}) : on attend.`] };
  }
  // Apple refuse une nouvelle version inférieure à une version existante : un build TestFlight
  // numéroté plus bas que l'App Store (ex. 0.1.1 face à 1.0) n'est jamais soumis, on le signale.
  const highest = versions.map((v) => v.version).sort((a, b) => compareVersions(b, a))[0];
  if (highest && compareVersions(latest.version, highest) < 0) {
    return {
      actions: [],
      notes: [
        `Le dernier build TestFlight (${latest.version}, build ${latest.build}) porte une version inférieure à celle de l'App Store (${highest}) : ` +
          `rien soumis. Mettre expo.version de app.json au-dessus de ${highest}, puis livrer un build.`,
      ],
      owner: true,
    };
  }
  // « 1.1.0 » (app.json) et « 1.1 » (App Store) désignent la même version.
  const current = versions.find((v) => compareVersions(v.version, latest.version) === 0);
  const submit = { kind: "ios-submit", version: latest.version, build: latest.build };
  if (!current || current.state === "PREPARE_FOR_SUBMISSION") return { actions: [submit], notes: [] };

  if (REJECTED_STATES.has(current.state)) {
    if (current.build && Number(latest.build) <= Number(current.build)) {
      return {
        actions: [],
        notes: [
          `Version ${current.version} refusée ou retirée (${current.state}, build ${current.build}) : ` +
            "lire le motif dans App Store Connect (App Review), corriger, puis livrer un nouveau build.",
        ],
        owner: true,
      };
    }
    return { actions: [submit], notes: [] };
  }
  if (LIVE_STATES.has(current.state)) {
    if (current.build && Number(latest.build) > Number(current.build)) {
      return {
        actions: [],
        notes: [
          `Version ${current.version} déjà en vente (build ${current.build}) ; le build ${latest.build} ` +
            "demande une nouvelle version : incrémenter expo.version dans app.json, puis livrer un build.",
        ],
        owner: true,
      };
    }
    return { actions: [], notes: [] };
  }
  return { actions: [], notes: [`Version ${current.version} dans un état inattendu (${current.state}) : rien fait.`], owner: true };
}

// TestFlight (groupes de test externes, ex. « Testeurs Coach » avec lien public) :
//   - le dernier build prêt (VALID) est ajouté à chaque groupe externe qui ne l'a pas ;
//   - s'il n'a pas encore été envoyé à la revue bêta d'Apple, il y est soumis ;
//   - une revue bêta refusée est signalée (motif dans App Store Connect).
export function planTestFlight(appStore) {
  if (appStore?.betaGroupsError) return { actions: [], notes: [`Groupes TestFlight illisibles : ${appStore.betaGroupsError}`] };
  const groups = appStore?.betaGroups ?? [];
  if (!groups.length) return { actions: [], notes: [] };
  const latest = (appStore.testFlightBuilds ?? []).filter((b) => b.processingState === "VALID" && b.id).sort((a, b) => Number(b.build) - Number(a.build))[0];
  if (!latest) return { actions: [], notes: [] };
  const build = { buildId: latest.id, build: latest.build, version: latest.version };
  const actions = groups.filter((g) => !g.buildIds.includes(latest.id)).map((g) => ({ kind: "testflight-add", groupId: g.id, group: g.name, ...build }));
  if (latest.externalBuildState === "READY_FOR_BETA_SUBMISSION") actions.push({ kind: "testflight-submit", ...build });
  const notes = [];
  let owner = false;
  if (latest.externalBuildState === "BETA_REJECTED") {
    notes.push(`TestFlight : revue bêta du build ${latest.build} refusée par Apple (motif dans App Store Connect, onglet TestFlight).`);
    owner = true;
  }
  if (latest.externalBuildState === "MISSING_EXPORT_COMPLIANCE") {
    notes.push(`TestFlight : le build ${latest.build} attend la déclaration de chiffrement (export compliance) dans App Store Connect.`);
    owner = true;
  }
  return { actions, notes, owner };
}

/** { actions, notes, owner } pour l'état d'une appli ({ appStore, play }). */
export function planStoreActions(status) {
  const play = planPlay(status.play);
  const ios = planAppStore(status.appStore);
  const beta = status.appStore && !status.appStore.error && !status.appStore.skipped ? planTestFlight(status.appStore) : { actions: [], notes: [] };
  return {
    actions: [...play.actions, ...ios.actions, ...beta.actions],
    notes: [...play.notes, ...ios.notes, ...beta.notes],
    owner: Boolean(ios.owner || beta.owner),
  };
}
