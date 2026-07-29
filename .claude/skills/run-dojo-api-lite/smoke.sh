#!/usr/bin/env bash
# Smoke-drives the dojo-api-lite REST API end-to-end over HTTP.
#
# - If nothing is listening on :3000, starts `npm run dev` in the background
#   and waits for readiness (and stops it again on exit).
# - If something is already listening on :3000, reuses it and leaves it
#   running on exit — this project's Turbopack dev server is a project-wide
#   singleton (see CLAUDE.md), so a second `next dev` here will refuse to
#   start even on another port.
# - Exercises: all three OAuth2 grants, userinfo, register, public
#   courses/categories/posts reads, admin-only course create/patch/delete,
#   and the 401/403 error paths.
#
# Usage: .claude/skills/run-dojo-api-lite/smoke.sh
# Exit code is 0 iff every check passed.

set -uo pipefail
cd "$(dirname "$0")/../../.."

BASE_URL="http://localhost:3000"
LOG_FILE="/tmp/dojo-api-lite.log"
STARTED_SERVER=0
PASS=0
FAIL=0

# Extract a JSON field from stdin via node (a hard dependency of this
# project already, so no new tool requirement).
jf() {
  node -e '
    let d = "";
    process.stdin.on("data", c => d += c);
    process.stdin.on("end", () => {
      try { console.log(JSON.parse(d)[process.argv[1]] ?? ""); }
      catch { console.log(""); }
    });
  ' "$1"
}

check() {
  local desc="$1" expected="$2" actual="$3"
  if [ "$expected" = "$actual" ]; then
    PASS=$((PASS + 1))
    echo "  ok   - $desc"
  else
    FAIL=$((FAIL + 1))
    echo "  FAIL - $desc (expected $expected, got $actual)"
  fi
}

cleanup() {
  if [ "$STARTED_SERVER" = "1" ]; then
    echo
    echo "Stopping dev server we started (log: $LOG_FILE)..."
    lsof -ti:3000 -sTCP:LISTEN | xargs -r kill
  fi
}
trap cleanup EXIT

echo "== Server =="
if curl -sf -o /dev/null "$BASE_URL/api/docs"; then
  echo "  reusing already-running server on :3000"
else
  echo "  none running - starting 'npm run dev' in background (log: $LOG_FILE)"
  npm run dev > "$LOG_FILE" 2>&1 &
  STARTED_SERVER=1
  ready=0
  for _ in $(seq 1 60); do
    if curl -sf -o /dev/null "$BASE_URL/api/docs"; then
      ready=1
      break
    fi
    sleep 1
  done
  if [ "$ready" != "1" ]; then
    echo "  FAIL - server did not become ready within 60s, see $LOG_FILE"
    exit 1
  fi
  echo "  ready"
fi

echo
echo "== OAuth2: password grant =="
ADMIN_JSON=$(curl -s -X POST "$BASE_URL/api/oauth/token" -H 'Content-Type: application/json' \
  -d '{"grant_type":"password","email":"admin@dojo.api","password":"Password1"}')
ADMIN_TOKEN=$(echo "$ADMIN_JSON" | jf access_token)
REFRESH_TOKEN=$(echo "$ADMIN_JSON" | jf refresh_token)
check "admin password grant returns access_token" "1" "$([ -n "$ADMIN_TOKEN" ] && echo 1 || echo 0)"

USER_JSON=$(curl -s -X POST "$BASE_URL/api/oauth/token" -H 'Content-Type: application/json' \
  -d '{"grant_type":"password","email":"user@dojo.api","password":"Password1"}')
USER_TOKEN=$(echo "$USER_JSON" | jf access_token)
check "user password grant returns access_token" "1" "$([ -n "$USER_TOKEN" ] && echo 1 || echo 0)"

STATUS=$(curl -s -o /dev/null -w '%{http_code}' -X POST "$BASE_URL/api/oauth/token" -H 'Content-Type: application/json' \
  -d '{"grant_type":"password","email":"admin@dojo.api","password":"wrong-password"}')
check "wrong password -> 401 invalid_grant" "401" "$STATUS"

echo
echo "== OAuth2: userinfo =="
STATUS=$(curl -s -o /dev/null -w '%{http_code}' "$BASE_URL/api/oauth/userinfo" -H "Authorization: Bearer $ADMIN_TOKEN")
check "userinfo with valid token -> 200" "200" "$STATUS"
STATUS=$(curl -s -o /dev/null -w '%{http_code}' "$BASE_URL/api/oauth/userinfo")
check "userinfo without token -> 401" "401" "$STATUS"

echo
echo "== OAuth2: client_credentials grant =="
CLIENT_JSON=$(curl -s -X POST "$BASE_URL/api/oauth/token" -H 'Content-Type: application/json' \
  -d '{"grant_type":"client_credentials","client_id":"client_test_app","client_secret":"test-secret-do-not-use-in-production"}')
CLIENT_TOKEN=$(echo "$CLIENT_JSON" | jf access_token)
check "client_credentials grant returns access_token" "1" "$([ -n "$CLIENT_TOKEN" ] && echo 1 || echo 0)"

echo
echo "== OAuth2: refresh_token grant (rotates the token) =="
REFRESH_JSON=$(curl -s -X POST "$BASE_URL/api/oauth/token" -H 'Content-Type: application/json' \
  -d "{\"grant_type\":\"refresh_token\",\"refresh_token\":\"$REFRESH_TOKEN\"}")
NEW_ACCESS=$(echo "$REFRESH_JSON" | jf access_token)
check "refresh_token grant returns a new access_token" "1" "$([ -n "$NEW_ACCESS" ] && echo 1 || echo 0)"
STATUS=$(curl -s -o /dev/null -w '%{http_code}' -X POST "$BASE_URL/api/oauth/token" -H 'Content-Type: application/json' \
  -d "{\"grant_type\":\"refresh_token\",\"refresh_token\":\"$REFRESH_TOKEN\"}")
check "reusing rotated refresh_token -> 401" "401" "$STATUS"

echo
echo "== Auth: register =="
STATUS=$(curl -s -o /dev/null -w '%{http_code}' -X POST "$BASE_URL/api/auth/register" -H 'Content-Type: application/json' \
  -d "{\"email\":\"smoke-$$-$(date +%s)@dojo.api\",\"password\":\"Password1\",\"name\":\"Smoke Test\"}")
check "register new user -> 201" "201" "$STATUS"

echo
echo "== Public reads =="
STATUS=$(curl -s -o /dev/null -w '%{http_code}' "$BASE_URL/api/courses?page=1&limit=2")
check "GET /api/courses -> 200" "200" "$STATUS"
STATUS=$(curl -s -o /dev/null -w '%{http_code}' "$BASE_URL/api/courses/course_ts")
check "GET /api/courses/course_ts -> 200" "200" "$STATUS"
STATUS=$(curl -s -o /dev/null -w '%{http_code}' "$BASE_URL/api/categories")
check "GET /api/categories -> 200" "200" "$STATUS"
STATUS=$(curl -s -o /dev/null -w '%{http_code}' "$BASE_URL/api/posts")
check "GET /api/posts -> 200" "200" "$STATUS"

echo
echo "== Admin-only writes (create -> patch -> delete, self-cleaning) =="
STATUS=$(curl -s -o /dev/null -w '%{http_code}' -X POST "$BASE_URL/api/courses" \
  -H 'Content-Type: application/json' -d '{"title":"Smoke Test Course"}')
check "create course without token -> 401" "401" "$STATUS"

STATUS=$(curl -s -o /dev/null -w '%{http_code}' -X POST "$BASE_URL/api/courses" \
  -H "Authorization: Bearer $USER_TOKEN" -H 'Content-Type: application/json' -d '{"title":"Smoke Test Course"}')
check "create course as non-admin -> 403" "403" "$STATUS"

CREATE_JSON=$(curl -s -X POST "$BASE_URL/api/courses" \
  -H "Authorization: Bearer $ADMIN_TOKEN" -H 'Content-Type: application/json' -d '{"title":"Smoke Test Course"}')
COURSE_ID=$(echo "$CREATE_JSON" | jf id)
check "create course as admin returns an id" "1" "$([ -n "$COURSE_ID" ] && echo 1 || echo 0)"

STATUS=$(curl -s -o /dev/null -w '%{http_code}' -X PATCH "$BASE_URL/api/courses/$COURSE_ID" \
  -H "Authorization: Bearer $ADMIN_TOKEN" -H 'Content-Type: application/json' -d '{"price":9.99}')
check "patch course as admin -> 200" "200" "$STATUS"

STATUS=$(curl -s -o /dev/null -w '%{http_code}' -X DELETE "$BASE_URL/api/courses/$COURSE_ID" \
  -H "Authorization: Bearer $ADMIN_TOKEN")
check "delete course as admin -> 200" "200" "$STATUS"

STATUS=$(curl -s -o /dev/null -w '%{http_code}' "$BASE_URL/api/courses/$COURSE_ID" \
  -H "Authorization: Bearer $ADMIN_TOKEN")
check "deleted course now 404" "404" "$STATUS"

echo
echo "== Docs =="
STATUS=$(curl -s -o /dev/null -w '%{http_code}' "$BASE_URL/api/docs")
check "GET /api/docs (Scalar UI) -> 200" "200" "$STATUS"
STATUS=$(curl -s -o /dev/null -w '%{http_code}' "$BASE_URL/api/docs/spec")
check "GET /api/docs/spec (openapi.json) -> 200" "200" "$STATUS"

echo
echo "== Results: $PASS passed, $FAIL failed =="
[ "$FAIL" -eq 0 ]
