# partframe Woodpecker plugin

One image, three steps: `bake` (default), `update`, `doctor`. It carries the
`partframe` CLI and a Chromium for `update`'s editor-embed smoke test; the
SolidCraft web build and CLI it downloads are verified against the release's
`SHA256SUMS.txt` and installed transactionally.

```sh
# from the repository root
docker build -f woodpecker/Dockerfile -t partframe/plugin .
```

## Steps

| Step | Command | Does |
| --- | --- | --- |
| `bake` | `partframe bake` | Writes the baked folder of every design: preset GLB/STEP/STL/3MF, sheet SVG/PDF, `manifest.json` with source hashes |
| `update` | `partframe update` | Installs the latest supported SolidCraft release, rebakes, runs the same-origin embed smoke test; all-or-nothing |
| `doctor` | `partframe doctor` | Prints versions and drift; exits 1 when anything is stale |

With `PR=true`, `update` also commits the new `partframe.lock`, the page
manifests and the rebaked assets to `partframe/update-<timestamp>` and opens one
pull request through the Forgejo/Codeberg API. Merging that pull request is the
whole update (R9).

## Pipeline

```yaml
# .woodpecker.yml — the site's own CI
steps:
  bake:
    image: partframe/plugin:0.1.0
    settings:
      step: bake

  # Scheduled pipeline, e.g. nightly
  update:
    image: partframe/plugin:0.1.0
    settings:
      step: update
      pr: true
    environment:
      FORGEJO_TOKEN:
        from_secret: partframe_forgejo_token
    when:
      - event: cron
```

Woodpecker passes `settings:` as `PLUGIN_<NAME>` environment variables; the
entrypoint reads those, and a manual `docker run` may pass the step as its first
argument instead.

| Setting | Environment | Meaning |
| --- | --- | --- |
| `step` | `PLUGIN_STEP` | `bake`, `update` or `doctor` (default `bake`) |
| `pr` | `PLUGIN_PR` | `true` opens the update pull request |
| `channel` | `PLUGIN_CHANNEL` | `stable` (default) or `edge` |
| `to` | `PLUGIN_TO` | A specific release, e.g. `0.58.0` |
| `solidcraft_cli` | `PLUGIN_SOLIDCRAFT_CLI` | Use this CLI instead of the lock's |
| `forgejo_token` | `PLUGIN_FORGEJO_TOKEN` or `FORGEJO_TOKEN` | Push and API token (`pr: true` only) |
| — | `CI_REPO`, `CI_FORGE_URL`, `CI_REPO_DEFAULT_BRANCH` | Set by Woodpecker; the URL defaults to `https://codeberg.org` |

A failed `update` leaves the previous installation and its baked assets
untouched: the CLI stages everything and commits only after the smoke test.

## What has been verified

Run on 2026-12-08 against a scratch copy of the reference parts, in the built
image (Docker 29.5, `linux/arm64`):

```sh
docker run --rm -v "$HOME/wp-fixture:/woodpecker" partframe/plugin update --to 0.58.0
# Downloading SolidCraft 0.58.0 … Verified both upstream archives against SHA256SUMS.txt
# Rebaking 3 design(s) … Running same-origin editor smoke test
# Installed SolidCraft 0.58.0; lockfile, baked assets, and REUSE metadata updated

docker run --rm -v "$HOME/wp-fixture:/woodpecker" partframe/plugin            # Baked 3 design(s)
docker run --rm -v "$HOME/wp-fixture:/woodpecker" partframe/plugin doctor     # No drift or stale baked assets found
docker run --rm -v "$HOME/wp-fixture:/woodpecker" -e PLUGIN_STEP=doctor partframe/plugin   # the plugin-setting path
docker run --rm -v "$HOME/wp-fixture:/woodpecker" -e PLUGIN_STEP=update -e PLUGIN_TO=0.58.0 partframe/plugin
```

The lock recorded the Linux archives, the three manifests named their linked
`bracket.scdwg`, and the web build landed at the site's `solidcraft/0.58.0/`.

**Not verified:** the pull-request path. It needs a live Forgejo/Codeberg
project and a token, so `PR=true` is documented but unproven; do not treat a
scheduled update as working until a real pipeline opens and merges that PR
(roadmap P3).

## Licensing

partframe's own code is AGPL-3.0-or-later. The image redistributes SolidCraft's
web build and CLI only as a *download at run time*, verified against the
release's checksums; it does not bundle them. SolidCraft's MIT OR Apache-2.0
notices travel with the installed copies.
