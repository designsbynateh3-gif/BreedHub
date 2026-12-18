#!/usr/bin/env bash
#
# Deploy the BreedHub website (apps/web) to Cloudflare Workers via OpenNext.
#
#   scripts/deploy-web.sh               # build + push secrets + deploy
#   scripts/deploy-web.sh --no-secrets  # build + deploy (secrets already set)
#
# Reads public vars and server secrets from apps/web/.env.local. Secret values
# are piped straight to `wrangler secret put` and never echoed. Requires an
# authenticated wrangler session (`npx wrangler login`).
#
# Public NEXT_PUBLIC_* values are inlined into the client bundle at build time
# (Next reads .env.local) AND passed to the worker at deploy time, so the
# deployed runtime and the browser bundle can never disagree.

set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
WEB="$ROOT/apps/web"
ENV_FILE="$WEB/.env.local"

if [[ ! -f "$ENV_FILE" ]]; then
  echo "ERROR: $ENV_FILE not found. Fill in the values from .env.example first." >&2
  exit 1
fi

# Read a single value from .env.local (never exports the whole file).
env_get() {
  sed -n "s/^$1=//p" "$ENV_FILE" | tail -1 | tr -d '\r' | sed 's/^"//; s/"$//'
}

PUSH_SECRETS=1
[[ "${1:-}" == "--no-secrets" ]] && PUSH_SECRETS=0

cd "$WEB"

echo "▶ Building the OpenNext worker…"
npx opennextjs-cloudflare build

if [[ "$PUSH_SECRETS" == "1" ]]; then
  echo "▶ Pushing server secrets (values are never echoed)…"
  for key in SUPABASE_SERVICE_ROLE_KEY STRIPE_SECRET_KEY STRIPE_WEBHOOK_SECRET; do
    val="$(env_get "$key")"
    if [[ -z "$val" ]]; then
      echo "  ! $key missing in .env.local — skipped"
      continue
    fi
    printf '%s' "$val" | npx wrangler secret put "$key" >/dev/null
    echo "  ✓ $key"
  done
fi

VARGS=()
for key in NEXT_PUBLIC_SUPABASE_URL NEXT_PUBLIC_SUPABASE_ANON_KEY NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY NEXT_PUBLIC_APP_URL; do
  val="$(env_get "$key")"
  [[ -n "$val" ]] && VARGS+=("--var" "$key:$val")
done

echo "▶ Deploying to Cloudflare…"
npx wrangler deploy "${VARGS[@]}"

echo "✓ Done. Verify the deployment, then smoke-test /login and /.well-known/assetlinks.json."
echo "  The Stripe endpoint has no health route: a GET to /api/stripe/webhook returning 405 means it is up."