# CI on GitHub

This repository ships on GitHub Actions. Three workflows and one action do the
work. A Woodpecker image still exists in `woodpecker/` because the SDD targets
Codeberg as well; nothing here depends on it, and it is excluded from the
documentation site.

| File | Trigger | Does |
| --- | --- | --- |
| `.github/workflows/release.yml` | every push to `main` | Unit tests, REUSE, upstream verifiers, transactional update, Chromium + Firefox browser matrix, VSCodium integration, packaging, per-push prerelease |
| `.github/workflows/pages.yml` | every push to `main` | Installs the pinned SolidCraft, rebakes, runs `docsh`, assembles the static allow-list and deploys Pages |
| `.github/workflows/update.yml` | daily `04:17` UTC, or manual | `partframe update`, `doctor`, then one pull request with the new lock |
| `.github/workflows/partframe-site.yml` | reusable (`workflow_call`) | Bakes a *site* repository's designs; optional artifact upload |
| `.github/actions/partframe/action.yml` | used by workflows | Runs `bake`, `update` or `doctor` from a chosen partframe ref |

## Running it in a site repository

A site keeps `partframe.json` and its designs in Git. This bakes them on every
push and uploads the result:

```yaml
# .github/workflows/site.yml in the site repository
name: bake
on: [push]
permissions:
  contents: read
jobs:
  bake:
    uses: gllmAR/partframe/.github/workflows/partframe-site.yml@main
    with:
      artifact-name: baked
```

`npx partframe init` writes exactly that workflow (`.github/workflows/partframe.yml`)
unless one already exists; add the action call yourself when the workflow needs
more control:

```yaml
      - uses: actions/checkout@v4
      - uses: gllmAR/partframe/.github/actions/partframe@main
        with:
          step: bake          # bake | update | doctor
```

The action fetches partframe at `ref` into `$RUNNER_TEMP` and builds it there —
partframe is not on npm yet, so nothing is installed from a registry. `update`
adds a Chromium download (`playwright install --with-deps chromium`) because its
acceptance check is the same-origin editor embed; `bake` and `doctor` do not.

The step needs a `solidcraft-cli` and the web build. On a fresh runner both are
missing, so a site's first pipeline should run `update` (which verifies and
installs them and bakes), or cache what it installs:

```yaml
      - uses: actions/cache@v4
        with:
          path: |
            .partframe
            solidcraft
          key: solidcraft-${{ hashFiles('partframe.lock') }}
```

`partframe.lock` is committed; `.partframe/`, `solidcraft/`, `partframe.web.json`
and every `out/` are generated and stay out of Git.

## The scheduled update

`update.yml` is the R9 loop on GitHub: it installs the latest supported
SolidCraft release transactionally, rebakes every design, runs the smoke test,
runs `doctor`, and — only if `partframe.lock` (or the notices `update` rewrites)
changed — pushes `partframe/update-<version>` and opens one pull request.
Merging that pull request is the whole update; a failed checksum, rebake or smoke
test leaves the previous release live and opens nothing.

It needs no secrets: `permissions: contents: write` and `pull-requests: write`
let the default `GITHUB_TOKEN` push the branch and open the pull request.

Two consequences worth knowing:

- A pull request opened with `GITHUB_TOKEN` does not trigger other workflows, so
  the PR itself shows no `release` run. The `update` job's own `doctor` is the
  gate; a maintainer can re-run the release workflow on the branch if wanted.
- The job exits successfully when nothing changed ("SolidCraft X changes no
  tracked file"), so a daily no-op is not a red build.

## What has been verified

- The action's command path — `node packages/cli/dist/cli.js bake` inside a
  consumer workspace with an installed CLI — was run natively against a scratch
  copy of the reference parts: three designs baked, `manifest.json` naming
  `plate.sc.json`, its presets and its sheet.
- The pull-request step was run against a throwaway Git repository with a stub
  `gh`: with no tracked change it printed `changes no tracked file` and exited
  0; with the lock's version bumped it created `partframe/update-0.59.0`,
  committed, pushed and called `gh pr create` with the right base, head and
  title.
- All workflow and action files parse as YAML.
- The same steps run inside the Woodpecker image on Docker: a real
  `update --to 0.59.0` and `doctor` both pass there (its own README records the
  commands).

**Not verified:** an actual GitHub Actions run of `update.yml` or
`partframe-site.yml` (that needs a push to this repository with Actions enabled),
and the Pages deployment race with the built-in Jekyll deployment (roadmap P0.1,
an administrator setting).
