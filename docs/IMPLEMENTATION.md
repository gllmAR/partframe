# Implementation and agent handoff

This is the executable plan for finishing partframe. The normative requirements
remain R1–R10 in [`SDD.md`](SDD.md); upstream results are in
[`spikes.md`](spikes.md). Do not add a CAD engine, viewer kernel, drawing
implementation, design parser, or design serializer. Native `.sc.json` is the
default source; `.commands.json` is only a recipe; `.sc` is for binary-heavy
sources and distribution.

## Current verified state

| Area | Verified |
| --- | --- |
| WP0 | S1–S6 passed with released, checksummed SolidCraft 0.57.0 and the 0.59.0 update |
| CLI | Transactional update, checksum fault rollback, failed-smoke rollback, bake, manifest schema, doctor |
| Native format | Three native `.sc.json` designs pass CLI read/save/reopen and metadata/geometry comparisons |
| Upstream examples | Both copied SolidCraft examples pass checksum/build/eval; upstream drawing exports SVG/PDF |
| Host | Same-origin open, origin allow-list, byte cap, command registry, export/save acknowledgement |
| Panel/element | Parameters, choices/ranges, text, switches, readouts, coalesced edits, URL state, Commit |
| R10 | A SolidCraft-written source change hides the previously valid GLB preview |
| docsify | One classic script include mounts a fence and six ordinary Markdown links (design, GLB, STEP, STL, SVG, PDF); the documentation site itself (`docs/README.md`) runs three configurators and five upgraded links, and keeps docsify's route in front of the element's URL state (`#/docs/?docs-plate.row=Small`); no per-site configuration — `partframe update` writes `partframe.web.json`, read by the element, the plugin, `doctor` and the pages |
| VSCodium | Native `.sc.json` and ZIP-container `.sc` open/edit/no-write-before-Commit/Commit/CLI round trip in installed VSCodium 1.143: the container Commit converts through the pinned CLI, stays a container, and the CLI reads the committed value and rebuilds |
| Editor document | `editorDocument()` is pure and unit-tested: upstream `index.html` plus `<base>`/CSP/`?embed=editor&open=` bootstrap, no baked preview, no `part-frame`, upstream manifest link removed |
| Cross-platform lock | `update` reinstalls the host CLI when the lock names another OS's archive (even with the locked path present), `--check` says so, `doctor` reports `CLI platform drift`; Vitest covers both |
| CI units | TypeScript builds, Vitest, REUSE lint |

## Upstream contracts that gate full v1

1. **Live export bytes — [SolidCraft #15274](https://github.com/tangency-labs/solidcraft/issues/15274).**
   `file.export` reports success, but the host cannot read those bytes and no
   download occurs from the editor API. The host detects `readFile` and uses it
   when available. Until then it raises `UPSTREAM_FILE_BYTES` and links the
   issue. Baked downloads are unaffected. Do not create an exporter here.
2. **Linked `.scdwg` writes — same byte-transfer boundary.**
   `document.export` contains design JSON, not the linked drawing bytes. The
   extension currently registers `.sc.json` and `.sc`, not `.scdwg`. Add linked
   drawing Commit only after the upstream read/write API supports it, or after
   an upstream native-drawing export method lands. A view-only `.scdwg` editor
   must not be presented as complete (R8).
3. **Container Commit.** `.sc` export is JSON, so the extension converts with
   the pinned CLI. Covered: `packages/vscode/test/integration.mjs` runs the
   native and the container session, and the container stays a ZIP with the
   committed value readable by the CLI.

Record new spikes in `docs/spikes.md` and correct the SDD when upstream differs.

## Remaining work, in order

### A. Release infrastructure (independent; do first)

- Add a GitHub Actions test job on every push to `main`: Node 22, pnpm locked
  install, unit tests, REUSE, both upstream verifiers, bake, transactional
  update/doctor, Chromium and Firefox browser tests, VSCodium integration, VSIX.
- Every job now carries a timeout (`release.yml` test 90 min, release 15; Pages
  60; scheduled update 60), so a wedged VSCodium or Chromium run cannot hold a
  runner for six hours. `pnpm verify` runs the local definition of done: build,
  unit tests, the packed-artifact check and the Pages allow-list check.
- Add a release job gated on that test job. Tag `v0.1.0-<run>-<attempt>` as a
  prerelease and attach CLI/npm archives, the two browser bundles and VSIX.
  Every green push gets a release; a failed test job publishes nothing.
- Keep docsh Pages separate. Build the native parts, baked files, browser
  bundles and SolidCraft before `docsh run`, or generated filelist links will
  point at missing artifacts. Package only the static allow-list, never
  `node_modules`, `.partframe`, test output or `.git`.
  `scripts/verify-pages-artifact.mjs` reads that copy list out of `pages.yml`,
  requires every needed path to exist, and refuses generated output or
  repository metadata; it runs as a step before assembly (18 paths locally).
- Add npm/Open VSX publishing only with the corresponding secrets. GitHub
  releases work without those secrets and are the required per-push baseline.

### B. Complete browser matrix

- Run all current Playwright tests with `PF_FIREFOX=1` in addition to Chromium.
  Local matrix on 2026-12-08: 24 tests across both browsers — 22 passed, the two
  R10 stale-preview tests skipped without `SOLIDCRAFT_CLI` and passing in
  **both** browsers with the pinned CLI. `downloads.spec.ts` runs in both.
- Keep `docs.spec.ts` green: it tests the shipped documentation page, not a
  fixture, so a docs edit that breaks a fence, a link or the route-query URL
  state fails the matrix.
- Do not weaken assertions for WebGL/WebGPU differences; use the software
  renderer only as the CI graphics backend.
- Baked downloads are covered by `packages/element/test/browser/downloads.spec.ts`:
  the caption of every upgraded link saves the file unchanged and the bytes are
  checked (GLB `glTF`, STEP `ISO-10303-21;`, 3MF `PK`, binary STL triangle
  table, SVG, PDF), with a fallback test that the design still downloads when
  no web build is served.
- Keep the current explicit upstream-error test for live exports. Replace it
  with a byte/download round trip only when #15274 is in the pinned release.
- A failure must be diagnosable from its artifact: Playwright records `trace`,
  `screenshot` and `video` with `retain-on-failure` (`preserveOutput:
  failures-only`, so a green run writes nothing), and `release.yml` uploads
  `packages/element/test-output` plus `test-results` as `browser-traces` on
  failure. Checked locally with an intentionally failing spec — it produced
  `trace.zip`, `test-failed-1.png` and `video.webm`; a passing run left the
  output directory empty.

### C. Finish VSCodium native formats

- ~~Duplicate the native integration fixture as a ZIP-container `.sc`~~ — done:
  `packages/vscode/test/integration.mjs` runs the native and the container
  scenario in turn and checks open → edit → hash unchanged → Commit → CLI
  conversion → `parameters.list`/`eval`, with the container still a ZIP.
- External save refresh: **open**. Attempted and reproduced as broken today: a
  design rewritten by `solidcraft-cli run --save` while the editor holds it did
  not reload the webview within 120 s, with the editor's plain `onDidChange`
  watcher. Adding `onDidCreate`/`onDidDelete` plus a boot gate (atomic-save
  shape) could not be verified because the VSCodium harness stops reaching
  `pf-ready` whenever the test grows diagnostic instrumentation — two green
  runs, three timeouts, no citable result. The check stays here until it passes
  without instrumentation; do not claim refresh works.
- Test `partframe.update` against a local fake release server, including a bad
  checksum, and verify the previous global-storage installation stays live.
- ~~Package with `vsce package --no-dependencies`~~ — `packages/vscode/test/vsix.mjs`
  packages the VSIX and checks what an editor will find in it: the custom editor
  and its four commands, the settings, the engine range, a six-file archive with
  readme/LICENSE, and a bundle that requires no workspace package and no
  `partframe` at run time (the CLI is bundled, so it is now a dev dependency).
  Wired into `release.yml`. The *clean-profile round trip* stays open: on macOS
  `codium --install-extension … --extensions-dir … --user-data-dir …` exits 0
  without installing while a VSCodium window is running, and the editor harness
  that would drive open/edit/Commit is unstable here (see B).
- Add `.scdwg` only after its write contract passes (above). Recipe preview
  (`.commands.json`) is a separate, non-design editor and must validate command
  names against the pinned `commands --schemas` output.

### D. CI packaging

GitHub is the shipping CI (see [`ci.md`](ci.md)): `.github/workflows/update.yml`
is the R9 loop (scheduled `update` + `doctor` + one pull request) and
`.github/workflows/partframe-site.yml` with `.github/actions/partframe` bakes a
site repository's designs, and `partframe init` writes a workflow that calls it
(covered by `packages/cli/test/init.test.ts`, which also proves the command keeps
an existing workflow, config and `.gitattributes` untouched). Its action command path and pull-request step are
verified in a probe; an actual Actions run is not, and the Pages/Jekyll race
stays P0.1.

The Woodpecker image is kept for Codeberg mirrors, as the SDD targets both:

- ~~Provide the bake image and scheduled update job described in WP10~~ — the
  image is `woodpecker/Dockerfile` with one entrypoint for `bake`, `update` and
  `doctor` (`woodpecker/entrypoint.sh`, settings as `PLUGIN_*`). Verified in the
  built image on Docker 29.5 (`linux/arm64`): a full `update --to 0.59.0` that
  downloaded and checksum-verified both Linux archives, rebaked the three
  designs and passed the editor-embed smoke test; `bake` reported three designs;
  `doctor` found no drift; and both dispatch paths (`PLUGIN_STEP`, positional
  argument) select the step. The pull-request path is **unverified** — it needs
  a live Forgejo project and token.
- The scheduled job runs update + full fixture tests, commits the new lock and
  rebaked outputs, and opens one PR. Failed checksum/smoke leaves no PR change.
- Keep GitHub per-push releases and Codeberg/Woodpecker releases on the same
  commit SHA and artifact hashes.

### E. Documentation and v1 sign-off

- Every package README: install, complete usage, supported SolidCraft range.
- Keep docsh `filelist` tags and generated links in `examples/README.md`; rerun
  `./docsh/docsh.sh run` after changing fixture files.
- Update the SDD only with verified contracts. Link each workaround to its
  upstream issue (R7).
- Release v1 only when all reference parts and the full matrix pass. Do not
  label the current prereleases v1 while #15274 or linked-drawing Commit is
  incomplete (R8).

## Commands for the next agent

```sh
pnpm install
pnpm build
pnpm test
SOLIDCRAFT_CLI=/path/to/solidcraft-cli pnpm build:parts
node examples/verify-parts.mjs --cli /path/to/solidcraft-cli
node examples/verify-upstream.mjs --cli /path/to/solidcraft-cli
node packages/cli/dist/cli.js update --to 0.59.0
node packages/cli/dist/cli.js doctor
PF_FIREFOX=1 pnpm test:browser
SOLIDCRAFT_CLI=/path/to/solidcraft-cli PARTFRAME_WEB=examples/site/solidcraft/0.59.0 \
  pnpm --filter partframe-vscode test:integration
./docsh/docsh.sh run
```

Release checklist: clean status, all commands green, REUSE clean, VSIX
installs, native and upstream fixtures pass, generated docsh diff reviewed,
then commit and push. The release job creates the prerelease for that push.
