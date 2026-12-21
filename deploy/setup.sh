#!/usr/bin/env sh
# Renders LiveKit and Ingress configs from .env. Run once after editing .env, then `docker compose up -d --build`.
set -eu
cd "$(dirname "$0")/.."
[ -f .env ] || { echo "Copy .env.example to .env and fill it in first"; exit 1; }
set -a; . ./.env; set +a
[ ${#LIVEKIT_API_SECRET} -ge 32 ] || { echo "LIVEKIT_API_SECRET must be at least 32 characters"; exit 1; }
mkdir -p deploy/generated deploy/data
for f in livekit ingress; do
  sed -e "s|\${LIVEKIT_API_KEY}|$LIVEKIT_API_KEY|g" \
      -e "s|\${LIVEKIT_API_SECRET}|$LIVEKIT_API_SECRET|g" \
      -e "s|\${LIVE_DOMAIN}|$LIVE_DOMAIN|g" \
      "deploy/$f.yaml.tmpl" > "deploy/generated/$f.yaml"
done
chmod 600 deploy/generated/*.yaml
echo "Wrote deploy/generated/livekit.yaml and ingress.yaml"
