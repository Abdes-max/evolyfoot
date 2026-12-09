#!/usr/bin/env bash
# Répartition du poids des images Docker : taille totale, couches non vides, plus gros dossiers et
# plus gros paquets npm. Usage : scripts/docker/report.sh image [image…]
set -euo pipefail

for image in "$@"; do
  size=$(docker image inspect -f '{{.Size}}' "$image")
  echo "::group::$image — $(numfmt --to=iec --suffix=o "$size")"
  echo "--- Couches"
  docker history --no-trunc --format '{{.Size}}\t{{.CreatedBy}}' "$image" | awk -F'\t' '$1 != "0B"' | cut -c1-180
  echo "--- Plus gros dossiers"
  docker run --rm --entrypoint sh "$image" -c 'du -xh -d4 / 2>/dev/null | sort -rh | head -30'
  echo "--- Plus gros paquets npm"
  docker run --rm --entrypoint sh "$image" -c \
    'for d in $(find / -xdev -type d -path "*/node_modules/.pnpm" -prune 2>/dev/null); do du -sh "$d"/* 2>/dev/null; done | sort -rh | head -25'
  echo "::endgroup::"
  echo "$image : $(numfmt --to=iec --suffix=o "$size")" >> "${GITHUB_STEP_SUMMARY:-/dev/null}"
done
