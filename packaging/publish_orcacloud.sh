#!/usr/bin/env bash
# Publish plugin files to Orca Cloud from a GitHub Actions release run.
#
# Identity is a short-lived OIDC token signed by GitHub (audience "orcacloud"),
# so there is no secret to store, copy or rotate. The repository must be
# connected to this plugin under Edit plugin > GitHub publishing, otherwise the
# API answers 401.
#
#   PLUGIN_FILES="orcad_any.py" bash packaging/publish_orcacloud.sh
#
# Files must end in a supported target OS/arch suffix before .py/.whl, e.g.
# orcad_any.py, orcad_win_x86_64.py, orcad_linux_x86_64.py.
#
# The API only accepts OIDC tokens from release-event runs of the connected
# workflow: tokens from tag pushes and workflow_dispatch runs are rejected
# with 401 (verified against the live endpoint). That is why
# publish-orcacloud.yml triggers on release: [published] only, and why the
# GitHub release must be created with user credentials, not GITHUB_TOKEN
# (releases created by GITHUB_TOKEN do not trigger workflows at all).
set -euo pipefail

# The plugin-specific endpoint from Edit plugin > GitHub publishing. The generic
# /plugin-publish/releases endpoint only works after a connected repo has
# published successfully once; a reconnected plugin like ours must use this URL.
PLUGIN_ID="34116d80-1599-4b6c-a577-28d205457fcf"
RELEASE_URL="https://api.orcaslicer.com/api/v1/plugin-publish/plugins/$PLUGIN_ID/releases"

: "${PLUGIN_FILES:?set PLUGIN_FILES to the files to upload}"
: "${ACTIONS_ID_TOKEN_REQUEST_URL:?this script only runs inside GitHub Actions}"
: "${ACTIONS_ID_TOKEN_REQUEST_TOKEN:?this script only runs inside GitHub Actions}"

files=()
for file in $PLUGIN_FILES; do
  [ -f "$file" ] && files+=("$file")
done
if [ ${#files[@]} -eq 0 ]; then
  echo "No plugin files matched: $PLUGIN_FILES" >&2
  exit 1
fi

# Which version to publish: a tag push names it, a release event carries it, and
# a manual re-run falls back to the newest published release so a failed publish
# can be retried without cutting another tag.
tag=""
case "${GITHUB_REF_NAME:-}" in
  v[0-9]*) tag="$GITHUB_REF_NAME" ;;
esac
if [ -z "$tag" ]; then
  tag="$(TAG_EVENT="$GITHUB_EVENT_PATH" python3 - <<'PY'
import json
import os
import pathlib

event = json.loads(pathlib.Path(os.environ["TAG_EVENT"]).read_text(encoding="utf-8"))
print((event.get("release") or {}).get("tag_name") or "")
PY
)"
fi
if [ -z "$tag" ]; then
  auth_header=()
  [ -n "${GH_TOKEN:-}" ] && auth_header=(-H "Authorization: Bearer $GH_TOKEN")
  tag="$(curl -sS "${auth_header[@]}" "https://api.github.com/repos/$GITHUB_REPOSITORY/releases/latest" |
    python3 -c 'import json,sys; print(json.load(sys.stdin).get("tag_name") or "")')"
  if [ -z "$tag" ]; then
    echo "::error title=Orca Cloud::cannot tell which version to publish: no tag, no release event and no published release"
    exit 1
  fi
  echo "Re-publishing the newest release, $tag."
fi
version="${tag#v}"

# Build the metadata JSON and refuse a tag that disagrees with the plugin's own
# version, which the API would reject anyway with a less obvious message.
# A release event carries the notes in the event payload; a tag push does not,
# so fall back to the CHANGELOG.md section for this version.
changelog="$(python3 packaging/release_notes.py "$tag" 2>/dev/null || true)"
metadata="$(VERSION="$version" FILES="$PLUGIN_FILES" CHANGELOG="$changelog" python3 - <<'PY'
import json
import os
import pathlib
import re
import sys

version = os.environ["VERSION"]
event = json.loads(pathlib.Path(os.environ["GITHUB_EVENT_PATH"]).read_text(encoding="utf-8"))
changelog = (event.get("release", {}).get("body") or "").strip() or os.environ.get("CHANGELOG", "").strip()
changelog = changelog[:4000]

for name in os.environ["FILES"].split():
    text = pathlib.Path(name).read_text(encoding="utf-8", errors="replace")
    declared = re.search(r'^# version = "([^"]+)"', text, re.M)
    if declared and declared.group(1) != version:
        sys.exit(f"{name} declares version {declared.group(1)}, but the tag is {version}")

metadata = {"version": version}
if changelog:
    metadata["changelog"] = changelog
print(json.dumps(metadata))
PY
)"

oidc_response="$(curl -sS -H "Authorization: Bearer $ACTIONS_ID_TOKEN_REQUEST_TOKEN" \
  "${ACTIONS_ID_TOKEN_REQUEST_URL}&audience=orcacloud")" || {
  echo "::error title=Orca Cloud::could not request an OIDC token (is id-token: write granted?)"
  exit 1
}
oidc_token="$(printf '%s' "$oidc_response" | python3 -c 'import json,sys; print(json.load(sys.stdin)["value"])' 2>/dev/null)" || {
  echo "::error title=Orca Cloud::the OIDC token request returned no token: ${oidc_response:0:400}"
  exit 1
}

# --form-string, not -F: -F splits the value at ';' (form parameters), which
# truncated the metadata JSON at the first semicolon in the changelog.
args=(--form-string "metadata=$metadata")
for file in "${files[@]}"; do
  args+=(-F "files=@$file")
done
response="$(mktemp)"
trap 'rm -f "$response"' EXIT

status="$(curl -sS -o "$response" -w '%{http_code}' \
  -H "Authorization: Bearer $oidc_token" "${args[@]}" \
  "$RELEASE_URL")"
body="$(cat "$response")"
# A 401 means Orca Cloud did not accept the identity, so report the identity it
# was given: the token's public claims are safe to print (the signature is not),
# and repository_id is what the portal connection records at connect time.
if [ "$status" = "401" ]; then
  claims="$(OIDC_TOKEN="$oidc_token" python3 - <<'PY'
import base64
import json
import os

payload = os.environ["OIDC_TOKEN"].split(".")[1]
payload += "=" * (-len(payload) % 4)
claims = json.loads(base64.urlsafe_b64decode(payload))
print("; ".join(
    f"{key}={claims.get(key)}"
    for key in ("iss", "aud", "sub", "repository", "repository_id", "workflow_ref", "ref")
))
PY
)"
  echo "::notice title=Orca Cloud saw this identity::$claims"
fi
if [ "$status" != "201" ]; then
  case "$status" in
    401) reason="Orca Cloud rejected the identity from ${GITHUB_WORKFLOW_REF:-${GITHUB_WORKFLOW:-unknown}}: is $GITHUB_REPOSITORY connected to one of your plugins, and is that connection bound to this workflow?" ;;
    *)   reason="HTTP $status (a version error means the tag is not higher than the published one)" ;;
  esac
  echo "::error title=Orca Cloud publish failed::$reason: ${body:0:500}"
  echo "$reason" >&2
  exit 1
fi
# Success: print only the outcome. The full response holds check results meant
# only for the plugin owner (and this repository's logs are public).
printf '%s' "$body" | python3 -c 'import json,sys; d=json.load(sys.stdin); print("published:", json.dumps({"status": 201, "version": d.get("version"), "level": (d.get("security") or {}).get("level")}))'
echo "::notice title=Orca Cloud::published Mintplate $version"