#!/usr/bin/env bash
# Copies the Neon connection details and app secrets into the linked Vercel project (production).
# Needs: `vercel link` and `neon login --profile nexus` done first. Prints no secrets.
# Running it again overwrites the values; the new JWT secret then invalidates existing access tokens.
set -euo pipefail
cd "$(dirname "$0")/.."

# .env.deploy names the production database: NEON_PROFILE, NEON_PROJECT, NEON_BRANCH.
[ -f .env.deploy ] || { echo "Create .env.deploy first, see docs/12-deploy-vercel-neon.md" >&2; exit 1; }
set -a; . ./.env.deploy; set +a
: "${NEON_PROJECT:?missing in .env.deploy}" "${NEON_BRANCH:?missing in .env.deploy}"

[ -f .vercel/project.json ] || { echo "Run 'vercel link' first." >&2; exit 1; }

# Direct (not pooled) endpoint: Flyway needs session-level locks.
NEON_URL=$(neon connection-string "$NEON_BRANCH" --project-id "$NEON_PROJECT" ${NEON_DATABASE:+--database-name "$NEON_DATABASE"})

read -rp  "Admin username [admin]: " ADMIN_USER; ADMIN_USER=${ADMIN_USER:-admin}
read -rp  "Admin email: " ADMIN_EMAIL
read -rsp "Admin password (12+ chars, upper, lower, digit, symbol): " ADMIN_PASS; echo
[ -n "$ADMIN_EMAIL" ] && [ "${#ADMIN_PASS}" -ge 12 ] || { echo "Email and a 12+ character password are required." >&2; exit 1; }

part() { NEON_URL="$NEON_URL" node -e '
  const u = new URL(process.env.NEON_URL);
  process.stdout.write({
    url: `jdbc:postgresql://${u.host}${u.pathname}?sslmode=require`,
    user: decodeURIComponent(u.username),
    pass: decodeURIComponent(u.password),
  }[process.argv[1]]);' "$1"; }

DB_URL=$(part url); DB_USERNAME=$(part user); DB_PASSWORD=$(part pass)
echo "Database: $DB_URL"
JWT_SECRET=$(openssl rand -base64 64 | tr -d '\n')

put() { printf %s "$2" | vercel env add "$1" --environment production --force --sensitive; }
put DB_URL "$DB_URL"
put DB_USERNAME "$DB_USERNAME"
put DB_PASSWORD "$DB_PASSWORD"
put JWT_SECRET "$JWT_SECRET"
put APP_BOOTSTRAP_ADMIN_USERNAME "$ADMIN_USER"
put APP_BOOTSTRAP_ADMIN_EMAIL "$ADMIN_EMAIL"
put APP_BOOTSTRAP_ADMIN_PASSWORD "$ADMIN_PASS"
put APP_DEMO_ENABLED true # one-click, read-only demo accounts on the sign-in page
echo "Done. Deploy with: vercel --prod"
