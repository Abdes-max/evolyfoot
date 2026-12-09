// Allège la sortie autonome de Next.js (apps/web/.next/standalone) avant sa copie dans l'image web.
// Ne retire que des fichiers jamais chargés en prod ; le contrôle en CI (scripts/docker/smoke-test.sh)
// lance un vrai détourage sur l'image obtenue.
//   - onnxruntime-node : binaires des autres systèmes (macOS, Windows) et des autres processeurs ;
//   - détourage : seul le modèle « small » est utilisé (src/server/photo-cutout.ts), le « medium »
//     (88 Mo) est retiré de resources.json avec ses morceaux ;
//   - types TypeScript et cartes de sources, inutiles à l'exécution.
// Usage : node prune-standalone.mjs <dossier standalone>
import { existsSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const root = process.argv[2];
const store = join(root, "node_modules/.pnpm");
const keptModels = new Set(["/models/small"]);
const entries = (prefix) => readdirSync(store).filter((entry) => entry.startsWith(prefix));

for (const entry of entries("onnxruntime-node@")) {
  const bin = join(store, entry, "node_modules/onnxruntime-node/bin/napi-v3");
  for (const platform of readdirSync(bin)) {
    for (const arch of readdirSync(join(bin, platform))) {
      if (platform !== process.platform || arch !== process.arch) rmSync(join(bin, platform, arch), { recursive: true });
    }
  }
  if (!existsSync(join(bin, process.platform, process.arch))) throw new Error(`onnxruntime-node : aucun binaire ${process.platform}/${process.arch}`);
}

const imgly = entries("@imgly+background-removal-node@");
if (imgly.length === 0) throw new Error("@imgly/background-removal-node absent de la sortie autonome");
for (const entry of imgly) {
  const dist = join(store, entry, "node_modules/@imgly/background-removal-node/dist");
  const resources = JSON.parse(readFileSync(join(dist, "resources.json"), "utf8"));
  const hashes = (keys) => new Set(keys.flatMap((key) => resources[key].chunks.map((chunk) => chunk.hash)));
  const kept = hashes([...keptModels]);
  for (const missing of [...keptModels].filter((key) => !resources[key])) throw new Error(`modèle ${missing} absent`);
  for (const hash of hashes(Object.keys(resources).filter((key) => !keptModels.has(key)))) {
    if (!kept.has(hash)) rmSync(join(dist, hash), { force: true });
  }
  for (const key of Object.keys(resources)) if (!keptModels.has(key)) delete resources[key];
  writeFileSync(join(dist, "resources.json"), JSON.stringify(resources, null, 2));
}

for (const entry of entries("@types+")) rmSync(join(store, entry), { recursive: true });
const walk = (dir) => {
  for (const item of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, item.name);
    if (item.isDirectory()) walk(path);
    else if (item.isFile() && /\.(map|d\.ts|d\.mts|d\.cts)$/.test(item.name)) rmSync(path);
  }
};
walk(join(root, "node_modules"));
