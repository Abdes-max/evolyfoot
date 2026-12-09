# Image de production pour apps/web (Next.js), construite depuis la racine du monorepo
# pnpm/Turborepo. Voir docs/delivery.md pour le déroulé de déploiement complet.
#
# Cibles :
#   web      → serveur Next.js autonome (docker build --target web)
#   migrator → exécute `prisma migrate deploy` une fois, puis quitte (--target migrator)
#
# Seules les images finales (web, migrator) sont publiées : les étapes deps et builder, avec tout le
# node_modules du monorepo, ne servent qu'au build.

# Debian slim (glibc) plutôt qu’Alpine : le détourage des photos (onnxruntime-node) n’existe qu’en
# binaire glibc. Prisma 7 (adaptateur pg) n’a pas de moteur natif, il n’est pas concerné.
FROM node:22.23.3-bookworm-slim AS base
RUN corepack enable
WORKDIR /repo

# --- Dépendances : seulement celles du web et des paquets dont il dépend. ---
# Une seule COPY complète (pas d'optimisation manifest-first) : plus simple à maintenir
# qu'un COPY par package.json de workspace, au prix d'un cache Docker moins fin.
# Les applis mobiles (Expo, React Native) ne sont pas installées : le site n'en a pas besoin et
# leur installation allongeait chaque déploiement. Leurs sources sont exclues par .dockerignore,
# seul leur package.json reste (pnpm lit tous les manifestes du workspace).
FROM base AS deps
COPY . .
RUN pnpm install --frozen-lockfile --filter "@evolyfoot/web..."

# --- Build : génère le client Prisma puis la sortie autonome de Next.js. ---
FROM deps AS builder
RUN pnpm --filter @evolyfoot/database generate
RUN pnpm --filter @evolyfoot/web build

# --- Fichiers du site : sortie autonome complétée puis allégée, prête à copier telle quelle. ---
FROM builder AS web-files
WORKDIR /repo/apps/web/.next/standalone
COPY docker/prune-standalone.mjs /tmp/
# 1. Contournement d'un trou connu du traçage de sortie autonome de Next.js sous pnpm : le dossier
#    canonique de @swc/helpers copié dans la sortie autonome est incomplet (fichiers esm/ manquants),
#    ce qui casse la résolution ESM des paquets qui y pointent par lien symbolique relatif (ex. next).
#    On le remplace par la copie complète de la même version, installée par pnpm.
# 2. Fichiers statiques : .next/static et public (images de partage des cartes Facebook).
# 3. Allègement (voir docker/prune-standalone.mjs).
# 4. Modèles du détourage des photos (voir apps/web/src/server/photo-cutout.ts) : lien vers la copie
#    déjà tracée dans la sortie autonome, plutôt qu'une seconde copie dans l'image.
RUN set -eu \
    && swc="$(find ./node_modules/.pnpm -maxdepth 1 -iname '@swc+helpers@*' -printf '%f\n')" \
    && rm -rf "node_modules/.pnpm/$swc/node_modules/@swc/helpers" \
    && cp -r "/repo/node_modules/.pnpm/$swc/node_modules/@swc/helpers" "node_modules/.pnpm/$swc/node_modules/@swc/helpers" \
    && cp -r /repo/apps/web/.next/static apps/web/.next/static \
    && cp -r /repo/apps/web/public apps/web/public \
    && node /tmp/prune-standalone.mjs . \
    && imgly="$(find ./node_modules/.pnpm -maxdepth 1 -name '@imgly+background-removal-node@*' -printf '%f\n')" \
    && ln -s "../../node_modules/.pnpm/$imgly/node_modules/@imgly/background-removal-node/dist" apps/web/imgly-assets \
    && test -f apps/web/imgly-assets/resources.json

# --- Migrations : le CLI Prisma seul (paquet packages/migrate, versions du lockfile). ---
# Même base que l'image web : ses couches sont partagées sur le disque du serveur.
FROM base AS migrate-deps
COPY . .
RUN pnpm --filter @evolyfoot/migrate deploy --legacy --prod --no-optional /out \
    && test -n "$(find /out/node_modules/.pnpm -name 'schema-engine-*' -type f)"

# --- Migrator : exécute `prisma migrate deploy` une fois, puis quitte. ---
FROM node:22.23.3-bookworm-slim AS migrator
WORKDIR /app
COPY --from=migrate-deps /out/node_modules ./node_modules
COPY packages/database/prisma.config.ts ./
COPY packages/database/prisma ./prisma
USER node
ENTRYPOINT ["node", "node_modules/prisma/build/index.js", "migrate", "deploy"]

# --- Web : serveur Next.js autonome, image finale minimale (ni sources, ni outils de build). ---
FROM node:22.23.3-bookworm-slim AS web
RUN groupadd --system --gid 1001 nodejs && useradd --system --uid 1001 --gid nodejs nextjs
WORKDIR /app
# --chown à la copie plutôt qu'un `chown -R` après coup, qui dupliquait tout /app dans une couche.
COPY --from=web-files --chown=nextjs:nodejs /repo/apps/web/.next/standalone ./

USER nextjs
WORKDIR /app/apps/web
ENV NODE_ENV=production
ENV PORT=3000
ENV HOSTNAME=0.0.0.0
EXPOSE 3000

HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:3000/api/health/database').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

CMD ["node", "server.js"]
