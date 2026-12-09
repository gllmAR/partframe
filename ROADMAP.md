# partframe roadmap

This roadmap is the coordination point for contributors. Requirements R1–R10 in
[`docs/SDD.md`](docs/SDD.md) are normative. The implementation history and
upstream evidence are in [`docs/spikes.md`](docs/spikes.md); the detailed
handoff is in [`docs/IMPLEMENTATION.md`](docs/IMPLEMENTATION.md).

**Release rule:** a claim of “working” means the named acceptance checks pass
on the pinned SolidCraft release, not merely that code exists or a package
builds. A failed required check publishes nothing.

## Current baseline (2026-12-08)

### Verified locally

- Native `.sc.json` designs round-trip through SolidCraft with unchanged
  parameters, configuration tables, rules, and geometry measurements.
- Transactional update, bake, doctor, checksum rollback, and failed-smoke
  rollback pass.
- Three reference parts bake all presets and embedded/linked drawing sheets.
- Both upstream example scripts pass checksum/build/eval; the drawing example
  exports SVG and PDF.
- Chromium and Firefox element/docsify suites pass locally, including R10
  stale-preview rejection.
- The docsify bundle mounts fences and ordinary Markdown links with one
  classic script include.
- VSCodium opens native `.sc.json`, edits without writing, Commits explicitly,
  and the result reopens in the CLI. The VSIX includes its updater.
- REUSE lint and docsh generation pass.

### Active blockers

1. **Generated documentation artifacts are not reliably deployed.** A raw
   Jekyll deployment can overwrite the custom artifact. On the affected site,
   `partframe.web.json`, `packages/docsify/dist/index.js`, and the SolidCraft
   web index return 404. This is the first task, not a cosmetic follow-up.
2. **Release CI still fails required browser checks.** Capture the exact failed
   assertion and preserve traces. Do not call the release green or create a
   release job success from skipped tests.
3. **Live export bytes are unavailable upstream.** SolidCraft #15274 blocks
   host-side STEP/STL/3MF/GLB downloads and complete linked `.scdwg` Commit.
   Baked downloads and native `.sc.json` Commit work.
4. **Cross-platform locks require validation on every OS.** A lock written on
   one OS must trigger installation of the appropriate CLI on another.

## P0 — One trustworthy deployment and one green release

**Owner:** Release agent. **Depends on:** nothing. **Parallel with:** P1
research only, not new features.

### P0.1 Make deployment deterministic

- Use exactly one deployment path: the custom `upload-pages-artifact` /
  `deploy-pages` workflow. Disable the repository’s built-in Jekyll deployment
  in repository settings (requires an admin). Do not leave two deployment
  systems racing for `github-pages`.
- Keep generated artifacts out of the raw source branch: `partframe.web.json`,
  browser bundles, native designs, baked outputs, and SolidCraft belong in the
  assembled static artifact.
- Preserve the static allow-list. Never publish `node_modules`, `.partframe`,
  test output, `.git`, or downloaded update staging directories.
- If repository settings cannot be changed, stop and document the required
  admin action instead of hiding the failure or deleting the other workflow
  blindly.

**Accept when:**

- The workflow and repository settings deploy only the custom artifact.
- These URLs return 200 on the deployed site:
  `/partframe.web.json`, `/packages/docsify/dist/index.js`,
  `/examples/site/solidcraft/0.59.0/index.html`, and
  `/examples/parts/plate/plate.sc.json`.
- A production browser check finds `customElements.get("part-frame")` and opens
  the plate configurator on `Small`.

### P0.2 Make CI diagnosable and green

- Retain separate update/doctor/native verification and browser scenarios.
- On failure, upload Playwright trace, console log, current URL, and assertion
  summary. Use those artifacts for the next fix; do not repeatedly split tests
  just to guess at errors.
- Keep bounded downloads and Xvfb software graphics. Do not weaken assertions
  or drop Firefox to make the pipeline pass.
- Run the full unit, native fixture, Chromium, Firefox, VSCodium, REUSE, docsh,
  and packaging sequence on the same commit.

**Accept when:** the release test job is green on GitHub Actions, the VSCodium
integration is green, and the release job creates a prerelease containing both
browser bundles, package archives, and the VSIX.

## P1 — Complete native editor and browser distribution

**Owner:** Editor agent (C), with release agent available for CI.

### P1.1 Container and lifecycle coverage

- Test `.sc` container Commit with CLI conversion and evaluation.
- Test external-save refresh and confirm no baked preview ever appears in the
  editor.
- Test update rollback in global storage against a local fake release server.
- Install the packaged VSIX into a clean VSCodium profile and repeat native
  open/edit/Commit. This proves no monorepo-only dependency remains.
- Add a browser context fixture for a lock written on a different OS and verify
  that installation and `doctor` select the current platform’s CLI.

**Accept when:** all tests pass on Linux and macOS, and clean-profile VSIX
installation performs the native round trip.

### P1.2 Browser downloads and host API

- Add direct baked GLB/STEP/STL/3MF download assertions.
- Add SVG/PDF drawing-link assertions and a direct download fallback test.
- Keep `UPSTREAM_FILE_BYTES` explicit for live export until #15274 ships.
- When the pinned release exposes `readFile`, replace the upstream-error test
  with export → byte read → host download → CLI verification.

**Accept when:** direct downloads pass in both browsers and live exports pass
  as soon as the upstream byte API is available. No alternate CAD exporter is
  introduced.

## P2 — Linked drawings and recipe editing

**Owner:** Upstream integration agent. **Depends on:** #15274 or a native
SolidCraft drawing-export API.

- Add `.scdwg` open, parameter edit, drawing edit, Commit, and external refresh.
- Use SolidCraft for native drawing serialization; partframe must not parse or
  write drawing ZIP containers.
- Add `.commands.json` recipe preview and validation against the pinned
  `commands --schemas`. Recipe files are not native designs and must not use
  the native design custom editor.
- If no upstream write path exists, keep `.scdwg` out of the advertised
  complete feature set and document the blocker (R8).

**Accept when:** a linked drawing round trip preserves drawing content and the
  source design hash does not change before Commit.

## P3 — Woodpecker and coordinated releases

**Owner:** CI agent. **Depends on:** P0.

- Add the Woodpecker bake image and scheduled update job.
- Run update + fixture tests, then open one PR with the lock and rebaked assets.
- A failed checksum or smoke test leaves no changed PR.
- Produce Codeberg and GitHub artifacts from the same commit and compare their
  SHA-256 values.
- Add npm/Open VSX publishing only when their secrets exist; GitHub prereleases
  remain the required baseline on every green push.

**Accept when:** merging one scheduled update PR moves the fixture site and CI
  to the new supported SolidCraft release with no manual bake.

## P4 — v1.0 sign-off

**Owner:** Maintainers and all workstream owners. **Depends on:** P0–P3.

- Every package README covers installation, full usage, and supported range.
- All R1–R10 checks pass on the three reference parts in both browsers and in
  a clean VSCodium profile.
- No upstream-blocked feature is presented as complete.
- Each workaround links its upstream issue and is removed when upstream ships
  the capability.
- Review the docsh-generated diff, notices, licenses, and artifact hashes.
- Tag the first non-prerelease only after the complete checklist is signed.

## Parallel contribution lanes

| Lane | Safe to work now | Must coordinate with |
| --- | --- | --- |
| Release/deployment | P0 deployment and release CI | Everyone; owns tags/artifacts |
| Editor | P1 container, refresh, clean-profile VSIX | Release agent for new CI jobs |
| Browser/CLI | P1 direct downloads and platform locks | Release agent; do not change #15274 behavior without a spike |
| Upstream/drawings | Research and upstream proposals only | Editor owner before `.scdwg` code |
| Documentation | README, authoring guide, docsh links | Release agent for generated/static changes |

## Contribution protocol

1. Read `AGENTS.md`, the SDD, and the relevant spike before editing.
2. Choose one lane and record the acceptance check in your change description.
3. Keep native `.sc.json` canonical and `.commands.json` recipes separate.
4. Run focused tests, then the full required matrix for the affected lane.
5. Run `pnpm build`, `pnpm test`, both upstream verifiers, `doctor`, and REUSE.
6. Run `./docsh/docsh.sh run` after fixture/docs changes and review generated
   links. Use `./docsh/docsh.sh vendor` when external runtime assets change.
7. Commit and push only a reviewed green change. The release workflow creates
   the prerelease for that push; no manual release is needed.
