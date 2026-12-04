// node --test scripts/stores/lib/*.test.mjs
import assert from "node:assert/strict";
import { test } from "node:test";
import { compareVersions, planStoreActions, planTestFlight } from "./store-plan.mjs";

const tracks = (internal, alpha, production) => ({
  tracks: [
    { track: "production", releases: production ? [{ versionCodes: [String(production)] }] : [] },
    { track: "alpha", releases: alpha ? [{ versionCodes: [String(alpha)] }] : [] },
    { track: "internal", releases: [{ versionCodes: [String(internal)] }, { versionCodes: ["5"] }] },
  ],
});
const appStore = (versions, builds) => ({
  appStoreVersions: versions.map(([version, state, build]) => ({ version, state, build })),
  testFlightBuilds: builds.map(([version, build, processingState = "VALID"]) => ({ version, build, processingState })),
});
const live = appStore([["1.0", "READY_FOR_SALE", "94"]], [["1.0", "94"]]);
const inStep = tracks(18, 18, 18);

test("versions comparées numériquement", () => {
  assert.ok(compareVersions("1.10", "1.9") > 0);
  assert.equal(compareVersions("1.0", "1"), 0);
});

test("test interne en avance : promu en test fermé, puis production tentée", () => {
  const plan = planStoreActions({ play: tracks(19, 18, 0), appStore: live });
  assert.deepEqual(plan.actions, [
    { kind: "play-promote", track: "alpha", versionCode: 19 },
    { kind: "play-promote", track: "production", versionCode: 19 },
  ]);
});

test("test fermé en avance sur la production : une tentative de production", () => {
  const plan = planStoreActions({ play: tracks(18, 18, 0), appStore: live });
  assert.deepEqual(plan.actions, [{ kind: "play-promote", track: "production", versionCode: 18 }]);
});

test("tout est aligné : rien à faire", () => {
  const plan = planStoreActions({ play: inStep, appStore: live });
  assert.deepEqual(plan.actions, []);
  assert.equal(plan.owner, false);
});

test("nouvelle version TestFlight sans version App Store : soumise", () => {
  const ios = appStore(
    [["1.0", "READY_FOR_SALE", "84"]],
    [
      ["1.1", "96"],
      ["1.1", "95"],
      ["1.0", "84"],
    ],
  );
  assert.deepEqual(planStoreActions({ play: inStep, appStore: ios }).actions, [{ kind: "ios-submit", version: "1.1", build: "96" }]);
});

test("une version chez Apple n'est jamais touchée", () => {
  const ios = appStore([["1.0", "WAITING_FOR_REVIEW", "94"]], [["1.0", "97"]]);
  const plan = planStoreActions({ play: inStep, appStore: ios });
  assert.deepEqual(plan.actions, []);
  assert.match(plan.notes[0], /chez Apple/);
});

test("refusée : resoumise seulement avec un build plus récent", () => {
  const same = planStoreActions({ play: inStep, appStore: appStore([["1.0", "REJECTED", "94"]], [["1.0", "94"]]) });
  assert.deepEqual(same.actions, []);
  assert.equal(same.owner, true);
  const newer = planStoreActions({ play: inStep, appStore: appStore([["1.0", "REJECTED", "94"]], [["1.0", "97"]]) });
  assert.deepEqual(newer.actions, [{ kind: "ios-submit", version: "1.0", build: "97" }]);
});

test("build plus récent d'une version en vente : nouvelle version à créer", () => {
  const plan = planStoreActions({ play: inStep, appStore: appStore([["1.0", "READY_FOR_SALE", "84"]], [["1.0", "92"]]) });
  assert.deepEqual(plan.actions, []);
  assert.equal(plan.owner, true);
  assert.match(plan.notes[0], /expo\.version/);
});

test("les builds en traitement sont ignorés", () => {
  const ios = appStore([["1.0", "READY_FOR_SALE", "94"]], [["1.1", "99", "PROCESSING"]]);
  assert.deepEqual(planStoreActions({ play: inStep, appStore: ios }).actions, []);
});

test("un store illisible ajoute seulement une remarque", () => {
  const plan = planStoreActions({ play: { error: "boom" }, appStore: { skipped: "pas de secrets" } });
  assert.deepEqual(plan.actions, []);
  assert.equal(plan.notes.length, 2);
});

test("build TestFlight numéroté sous la version App Store : jamais soumis", () => {
  const ios = appStore([["1.0", "READY_FOR_SALE", "84"]], [["0.1.1", "92"]]);
  const plan = planStoreActions({ play: inStep, appStore: ios });
  assert.deepEqual(plan.actions, []);
  assert.equal(plan.owner, true);
  assert.match(plan.notes[0], /inférieure/);
});

test("« 1.1.0 » et « 1.1 » sont la même version", () => {
  const ios = appStore([["1.1", "REJECTED", "100"]], [["1.1.0", "100"]]);
  const plan = planStoreActions({ play: inStep, appStore: ios });
  assert.deepEqual(plan.actions, []);
  assert.equal(plan.owner, true);
});

const beta = (builds, groupBuildIds) => ({
  testFlightBuilds: builds.map(([id, build, externalBuildState, processingState = "VALID"]) => ({
    id,
    build,
    version: "1.1.0",
    processingState,
    externalBuildState,
  })),
  betaGroups: [{ id: "g1", name: "Testeurs Coach", publicLinkEnabled: true, buildIds: groupBuildIds }],
});

test("TestFlight : nouveau build ajouté au groupe externe puis soumis à la revue bêta", () => {
  const plan = planTestFlight(
    beta(
      [
        ["b97", "97", "READY_FOR_BETA_SUBMISSION"],
        ["b96", "96", "IN_BETA_TESTING"],
      ],
      ["b96"],
    ),
  );
  assert.deepEqual(plan.actions, [
    { kind: "testflight-add", groupId: "g1", group: "Testeurs Coach", buildId: "b97", build: "97", version: "1.1.0" },
    { kind: "testflight-submit", buildId: "b97", build: "97", version: "1.1.0" },
  ]);
});

test("TestFlight : build déjà dans le groupe et en revue bêta : rien", () => {
  assert.deepEqual(planTestFlight(beta([["b97", "97", "WAITING_FOR_BETA_REVIEW"]], ["b97"])).actions, []);
});

test("TestFlight : build en traitement ignoré, sans groupe externe rien", () => {
  assert.deepEqual(
    planTestFlight(
      beta(
        [
          ["b98", "98", null, "PROCESSING"],
          ["b97", "97", "IN_BETA_TESTING"],
        ],
        ["b97"],
      ),
    ).actions,
    [],
  );
  assert.deepEqual(planTestFlight({ testFlightBuilds: [{ id: "b1", build: "1", processingState: "VALID" }], betaGroups: [] }).actions, []);
});

test("TestFlight : revue bêta refusée signalée", () => {
  const plan = planTestFlight(beta([["b97", "97", "BETA_REJECTED"]], ["b97"]));
  assert.deepEqual(plan.actions, []);
  assert.equal(plan.owner, true);
});
