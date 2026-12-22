#!/usr/bin/env bash
# Start the production server the way the e2e config does (isolated DB, mail sink). Usage: scripts/serve-test.sh [port]
# Build first: npm run build
PORT="${1:-3100}"
export DATABASE_URL="${E2E_DATABASE_URL:-postgres://elivatr:elivatr@localhost:5433/elivatr_test_int}"
export UV_THREADPOOL_SIZE=16 BETTER_AUTH_URL="http://localhost:$PORT" SITE_URL="http://localhost:$PORT"
export FORM_MIN_FILL_MS="${FORM_MIN_FILL_MS:-7000}" CONTACT_TO="${CONTACT_TO:-test-sink@example.test}" CAREER_TO="" FORM_SECRET="e2e-form-secret-0123456789abcdef"
exec npx next start -p "$PORT"
