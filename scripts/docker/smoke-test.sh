#!/usr/bin/env bash
# Vérifie les images de prod comme au déploiement : PostgreSQL vierge, migrations (deux passages,
# le second ne doit rien appliquer), puis démarrage du site et contrôle des réponses.
# Usage : scripts/docker/smoke-test.sh image-web image-migrate
set -euo pipefail
web=$1
migrate=$2
net=evolyfoot-smoke
url=postgresql://evolyfoot:smoke@postgres:5432/evolyfoot?schema=public

cleanup() {
  docker logs evolyfoot-smoke-web 2>&1 | tail -40 || true
  docker rm -f evolyfoot-smoke-web evolyfoot-smoke-pg >/dev/null 2>&1 || true
  docker network rm "$net" >/dev/null 2>&1 || true
}
trap cleanup EXIT

docker network create "$net" >/dev/null
docker run -d --name evolyfoot-smoke-pg --network "$net" --network-alias postgres \
  -e POSTGRES_USER=evolyfoot -e POSTGRES_PASSWORD=smoke -e POSTGRES_DB=evolyfoot postgres:18.6-alpine >/dev/null
for _ in $(seq 1 30); do
  docker exec evolyfoot-smoke-pg pg_isready -U evolyfoot -d evolyfoot >/dev/null 2>&1 && break
  sleep 2
done

echo "--- Migrations (1er passage)"
docker run --rm --network "$net" -e DATABASE_URL="$url" "$migrate"
echo "--- Migrations (2e passage, rien à appliquer)"
docker run --rm --network "$net" -e DATABASE_URL="$url" "$migrate" | tee /tmp/migrate-2.log
grep -q "No pending migrations" /tmp/migrate-2.log

echo "--- Démarrage du site"
docker run -d --name evolyfoot-smoke-web --network "$net" -p 3000:3000 \
  -e DATABASE_URL="$url" -e APP_URL=http://localhost:3000 "$web" >/dev/null
for _ in $(seq 1 45); do
  curl -sf http://localhost:3000/api/health/database | grep -q '"status":"ok"' && break
  sleep 2
done
curl -sf http://localhost:3000/api/health/database | grep '"status":"ok"'

check() { # $1 = chemin, attend un 2xx ou 3xx
  code=$(curl -s -o /dev/null -w '%{http_code}' "http://localhost:3000$1")
  echo "$code $1"
  [[ $code =~ ^[23] ]]
}
check /
check /connexion
check /partage/e09-offre-lancement.png
asset=$(curl -sL http://localhost:3000/connexion | grep -o '/_next/static/[^"]*\.js' | head -1)
check "$asset"

echo "--- Détourage des photos (fichiers de outputFileTracingIncludes)"
docker exec -i -w /app/apps/web evolyfoot-smoke-web node --input-type=module <<'JS'
// Mêmes copies que celles chargées par le serveur (paquets externes tracés dans node_modules/.pnpm).
import { readdirSync } from "node:fs";
import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";
const store = "/app/node_modules/.pnpm";
const load = async (prefix, name) => {
  const dir = readdirSync(store).find((entry) => entry.startsWith(prefix));
  if (!dir) throw new Error(`${name} absent de l'image`);
  const require = createRequire(`${store}/${dir}/node_modules/${name}/`);
  return import(pathToFileURL(require.resolve(`${store}/${dir}/node_modules/${name}`)).href);
};
const { removeBackground } = await load("@imgly+background-removal-node@", "@imgly/background-removal-node");
const { default: sharp } = await load("sharp@", "sharp");
const png = await sharp({ create: { width: 64, height: 64, channels: 3, background: "#3a7" } }).png().toBuffer();
const blob = await removeBackground(new Blob([png], { type: "image/png" }), {
  publicPath: `${pathToFileURL(`${process.cwd()}/imgly-assets`).href}/`,
  model: "small",
  output: { format: "image/png" },
});
console.log(`détourage OK (${(await blob.arrayBuffer()).byteLength} octets)`);
JS
echo "Images vérifiées."
