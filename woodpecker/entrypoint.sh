#!/usr/bin/env bash
# SPDX-FileCopyrightText: 2026 partframe contributors
# SPDX-License-Identifier: AGPL-3.0-or-later
#
# Woodpecker step entrypoint.
#
#   bake    default: writes the baked folder of every design (previews, presets,
#           sheets, manifest) with the lock's SolidCraft CLI.
#   update  installs the latest supported release transactionally, rebakes, runs
#           the embed smoke test. With PR=true it commits the new lock and the
#           rebaked assets to a branch and opens one pull request (Forgejo /
#           Codeberg API), so merging it is the whole update.
#   doctor  reports versions, drift and stale baked assets; exits 1 on drift.
#
# The step is the first argument, or the plugin setting `step` (Woodpecker
# exposes `settings:` as PLUGIN_<NAME> environment variables). Other settings
# likewise: `pr`, `channel`, `to`, `solidcraft_cli`; CI_REPO, CI_FORGE_URL and
# CI_REPO_DEFAULT_BRANCH are set by Woodpecker itself.

set -euo pipefail

readonly cli=/partframe/packages/cli/dist/cli.js
readonly command="${1:-${PLUGIN_STEP:-bake}}"
[ "$#" -gt 0 ] && shift

# A plugin setting and its manual equivalent share one shape: `--flag value`.
flag() {
  local name="$1" key="$2"
  local value
  value="$(printenv "PLUGIN_${key}" || true)"
  [ -n "$value" ] && printf '%s\n%s\n' "$name" "$value"
  return 0
}
mapfile -t settings < <(
  flag --channel CHANNEL
  flag --to TO
)
if [ -n "${PLUGIN_SOLIDCRAFT_CLI:-}" ]; then export SOLIDCRAFT_CLI="${PLUGIN_SOLIDCRAFT_CLI}"; fi
readonly pr="${PLUGIN_PR:-${PR:-false}}"

log() { printf 'partframe-plugin: %s\n' "$*" >&2; }

open_pull_request() {
  local token="${PLUGIN_FORGEJO_TOKEN:-${FORGEJO_TOKEN:-}}"
  : "${token:?pr=true needs FORGEJO_TOKEN}"
  : "${CI_REPO:?PR=true needs CI_REPO (owner/repo)}"
  local forge="${CI_FORGE_URL:-https://codeberg.org}"
  local branch="partframe/update-$(date -u +%Y%m%d-%H%M%S)"
  local version
  version="$(jq -r .solidcraft partframe.lock)"

  git config user.name "partframe"
  git config user.email "partframe@users.noreply.github.com"
  git checkout -b "$branch"
  # The lock, the page manifest and everything the bake wrote.
  git add -A partframe.lock partframe.web.json out examples 2>/dev/null || true
  if git diff --cached --quiet; then
    log "no change to publish for SolidCraft $version"
    return 0
  fi
  git commit -m "chore: update SolidCraft to $version"
  git push "https://oauth2:${token}@${forge#https://}/${CI_REPO}.git" "$branch"

  local body
  body="$(jq -n \
    --arg title "chore: update SolidCraft to $version" \
    --arg head "$branch" \
    --arg base "${CI_REPO_DEFAULT_BRANCH:-main}" \
    --arg body "partframe update installed SolidCraft $version, rebaked every design and passed the editor-embed smoke test. Merging this pull request moves the site and CI to the new release." \
    '{title: $title, head: $head, base: $base, body: $body}')"
  curl -fsS -X POST -H "Authorization: token ${token}" \
    -H "Content-Type: application/json" \
    "${forge}/api/v1/repos/${CI_REPO}/pulls" -d "$body" >/dev/null
  log "opened a pull request for SolidCraft $version ($branch)"
}

case "$command" in
  bake) exec node "$cli" bake "$@" ;;
  doctor) exec node "$cli" doctor "$@" ;;
  update)
    node "$cli" update "${settings[@]}" "$@"
    if [ "$pr" = "true" ]; then open_pull_request; fi
    ;;
  *)
    log "unknown step '$command' (bake, update, doctor)"
    exit 2
    ;;
esac
