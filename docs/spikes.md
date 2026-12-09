# WP0 upstream spikes

Spikes were run on 8 December 2026 on macOS arm64 with the released,
SHA256-verified SolidCraft 0.57.0 assets. Test binaries and outputs stayed in a
temporary directory; they are not partframe source or redistributed fixtures.

## Artifact verification

| Asset | Bytes | SHA-256 |
| --- | ---: | --- |
| `solidcraft-web-0.57.0.zip` | 95,605,123 | `e97cb08faae4238505e661677e68ca5911fa71ff3f8745cc231fe78ffc151a77` |
| `solidcraft-cli-0.57.0-macos-universal.zip` | 240,405,245 | `88435cb1df0749a213df28efeae0d949cb9ad7c3fc9b931f747a22fb4291bb66` |

Both hashes matched the release's `SHA256SUMS.txt`. `solidcraft-cli --version`
reported `solidcraft-cli 0.57.0`; the web `build.json` reported
`0.57.0-057d7197985b319f`.

The spike design was built by the released CLI from upstream's
`examples/acceptance/drawing_m2.json`, then changed only with registered
SolidCraft commands. It contained four timeline features, three configuration
rows (`Default`, `Small`, `Large`), and an always-active `length` range of
50–150 mm.

## S1 — editor embed and control API: PASS

A static HTTP server hosted the unmodified web archive and a same-origin host
page. Headless Chromium opened `?embed=editor` in an iframe and drove
`frame.contentWindow.solidcraft`.

Verified end to end:

- `solidcraft.request("document.import", {text, name})` imported the spike
  design: four features, one body, zero errors.
- `solidcraft.execute("parameters.change", {name: "length", expression: "110 mm"})`
  rebuilt four features with no errors and marked the active row modified.
- `solidcraft.execute("config.activate", {row: "Small"})` activated the row and
  evaluated its range rule.
- `solidcraft.execute("file.export", {path: "/upload/spike.glb", format: "glb"})`
  exported 21,380 bytes in the browser's virtual filesystem.
- `document.export` returned `format: "json"`, design text, `revision`, and
  `dirty`; `document.saved {revision}` changed `dirty` to false; a subsequent
  `document.import` reopened the exported design with zero errors.
- The editing embed left both local storage and the origin-private filesystem
  empty in this session.

Confirmed interface consequences:

- `solidcraft.inspect(params?)` takes one optional parameter object. It does
  **not** take `(query, params)`. Arbitrary inspection commands go through
  `execute(command, params)`.
- `document.import` returns `{name, features, errors, revision}`.
- `document.export` additionally returns `document_id` and `format`.
- `document.saved` returns `{revision, dirty}`.
- The 16 MiB JSON-request limit and same-origin iframe requirement are real.

## S2 — static hosting and VSCodium: PASS, with corrected editor architecture

Static hosting passed as part of S1. VSCodium 1.143.17232 also passed using a
temporary extension and the same released design: import, parameter change,
export, and save acknowledgement all completed with zero design errors.

The first, SDD-proposed nested resource iframe did not work. The outer webview
and `asWebviewUri` resource iframe have different origins, so the host cannot
read `frame.contentWindow.solidcraft`. The working arrangement is:

1. Use the upstream `index.html` as the custom editor's top-level webview
   document, adding a resource `<base>`, a suitable CSP, and partframe's bridge
   script in the containing document. Upstream files remain byte-for-byte
   unchanged on disk.
2. Add `embed=editor` to the current webview URL without discarding VS Code's
   own query parameters.
3. Call `window.solidcraft` in that same top-level document and exchange results
   with the extension through `acquireVsCodeApi().postMessage`.

The successful VSCodium run took 17.32 seconds from starting its polling bridge
to completion. This was a cold, instrumented development-extension run and is
not a performance benchmark.

Local test-environment note: Chromium's async DNS resolver rejected the `+` in
VSCodium's `file+.vscode-resource.vscode-cdn.net` resource host. The spike used
Chromium's `host-resolver-rules` to map that existing host to its DNS address.
This was only a test-launch workaround; no upstream or partframe runtime patch
is required by this result.

## S3 — web-build size and timings: PASS

| Measurement | Result |
| --- | ---: |
| Compressed web archive | 95.61 MB |
| Unpacked web directory | 237 MB |
| Main uncompressed wasm | 214,300,668 bytes |
| Navigation to `window.solidcraft` ready | 3.562 s |
| `document.import` of spike design | 0.880 s |
| First `parameters.change` rebuild | 0.171 s |

These are one local Chromium run, not cross-device percentiles. The default
`visible` loading policy remains appropriate. Hash-checked previews are useful
on slower connections because the wasm payload is large.

## S4 — headless baking: PASS

The released CLI produced non-empty GLB, STEP, STL, 3MF, SVG, and PDF outputs.
It also exported a changed-parameter GLB. `drawing.export` required the drawing
to be opened first with `drawing.open {drawing}`; `drawing.list` alone does not
make drawing commands available.

`drawing.check` worked and reported six empty title-block fields in the minimal
spike design. Those authoring findings did not prevent SVG or PDF export.

## S5 — panel data: PASS

`solidcraft-cli run <script> --in <design> --results --json-out <file>` returned:

- `parameters.list`: names, expressions, numeric/display values, units, source,
  favourites, comments, errors, dependencies, and feature/input ownership.
- `config.table`: parameter columns, row names/ids/values, active row, whether
  values still match, targets, and ordered rules.
- `config.rules`: the same ordered typed rule data needed by the panel.

The panel needs no partframe-specific metadata for parameters, presets, or
range restrictions. `config.table` already includes rules, so a host may make
one table call rather than a redundant rules call.

**Two limits found while building the reference parts** (same release):

- An allowed-values rule cannot target a **text** parameter. `config.rule`
  with `allow_parameter_values` on a `unit: "text"` parameter fails with
  `rule … references missing parameter`, because rule validation resolves
  targets among numeric design parameters. An allowed-values list therefore
  always lands on a numeric column: the panel must not infer a dropdown from
  the target's type, and a text column is always a text field.
- Drawing, sheet and view ids are assigned at creation and are opaque
  (`5x3bjab92y6w9`), different on every build. `drawing.dimension.*` and
  `drawing.save_file` take ids or existing names, so one script cannot
  annotate a view it has just created. `examples/parts/build.mjs` therefore
  builds in two phases and resolves `{{view:top}}` from `drawing.status` +
  `drawing.view.inspect` (`direction.named`) between them. Any tool that
  annotates a drawing after building it needs the same read-back; `bake`
  itself only exports the sheets it finds.

## S6 — clean release update: PASS

A fixture locked to 0.57.0 was updated with `partframe update --to 0.58.0`.
The updater downloaded and verified both 0.58.0 archives, rebaked the design,
passed the same-origin editor smoke test (import, numeric parameter change and
GLB export), and only then replaced the live files. `partframe doctor` verified
all 11 files listed by upstream's `build.json`, the 0.58.0 CLI, upstream notices,
and baked source hashes.

The resulting lock names `solidcraft-web-0.58.0.zip` with SHA-256
`dbe8ce5a5e09e1f4cb52e49ffbeee5b8b429dcf7070f5f9acb90fe9b677eecbf` and
`solidcraft-cli-0.58.0-macos-aarch64.zip` with SHA-256
`269f2a52c7649265e405808f4be9ecfb0120cf4799d97efbcc94f9076047cf63`.
Earlier fault runs (an asset-name mismatch, an extractor failure and a smoke
staging error) all left the fixture at 0.57.0.

With S1–S6 passing, WP0 is complete.

## Follow-up — native `.sc.json` and live exports

The canonical fixtures are native `solidcraft/81` `.sc.json` files emitted by
SolidCraft 0.58.0. All three pass a CLI read/save/reopen round trip with the
same parameters, configuration tables, rules, and geometry measurements
(performance timings excluded). All three also open through the web editor's
`open=` loader and export back to JSON; the exported files reopen in the CLI
with identical parameter/configuration metadata. `build.commands.json` and
`annotate.commands.json` remain recipes, not UI-openable designs.

A separate browser check found that `file.export` to `/downloads/test.step`
returns `{bytes, format, path}` but emits no browser download through the
editor API. This is exactly upstream issue
[#15274](https://github.com/tangency-labs/solidcraft/issues/15274): the host
cannot read the in-memory file. partframe therefore uses the proposed
`readFile` only when present and raises `UPSTREAM_FILE_BYTES` otherwise.
This also blocks complete linked `.scdwg` Commit in the extension.

`examples/verify-upstream.mjs` independently verifies the two unchanged
SolidCraft example scripts by SHA-256, builds native `.sc.json` designs,
evaluates them, and exports the acceptance drawing to SVG and PDF.

## S7 — editor embed chrome: the ribbon cannot be removed

Searched the 0.58.0 sources (`apps/solidcraft-web`, `crates/ui-egui`), the
0.58.0 command registry and the shipped wasm, then measured the pinned web
build in headless Chromium at 1400 × 900.

- **No hide.** `?embed=editor` keeps the ribbon on purpose — the shell test is
  `embed_editor_keeps_the_ribbon_and_leaves_files_to_the_host`. `Launch::parse`
  reads only `open` and `embed[=editor]`, so no query flag is honoured; there is
  no `ribbon_hidden` preference and no `view.ribbon` command. Hiding every tab
  (`hidden_toolbar_tabs`) leaves the tab row with its `+` and a hint.
- **Fold.** `view.ribbon_tabs_only {on:true}` folds the ribbon to its tab row:
  `RIBBON_HEIGHT` 117 px (30 tab row + 86 groups + 1) becomes 31 px, and a tab
  click opens that tab's panels over the view without moving anything below.
- **Hide the rest.** In the same session, `view.browser {visible:false}`,
  `view.timeline {visible:false}` and `view.navigation_bar {visible:false}`
  remove the 250 px Browser, the 30 px History bar and the view's bottom strip.
  `view.parts_library` and `view.review` take the same `visible` parameter. All
  are window UI state, never saved into the design, and the embed persists no
  preferences.
- **Measured.** Usable viewport goes from 1150 × 753 to 1400 × 869 CSS px
  (≈ +40 % area) with the default chrome, and `ui.handles` loses every
  `ribbon:section:*`, `browser:*` and `history:timeline-expand` handle — which
  is how the browser test asserts it.
- **Read-only embed.** `?embed&open=<url>` has no ribbon at all, only a 26 px
  header, but keeps the Browser and History bar and is a different mode from the
  editing embed partframe drives. A viewport-only embed is still
  [upstream #8517](https://github.com/tangency-labs/solidcraft/issues/8517);
  partframe asks for a `view.ribbon` / `&ribbon=0` flag upstream rather than
  patching the build (R7).

partframe exposes what exists as `chrome="folded" | "minimal"` on
`<part-frame>` (WP7): registered commands only, applied after the design opens,
best-effort so a release without one still opens the part.

## S8 — 0.58.0 → 0.59.0 update: PASS

Run on 9 December 2026 on the same macOS arm64 host, from the repository itself
(`node packages/cli/dist/cli.js update --to 0.59.0` after widening the supported
range to `>=0.57.0 <0.60.0`):

- Downloaded and verified `solidcraft-web-0.59.0.zip` (98,549,258 bytes) and
  `solidcraft-cli-0.59.0-macos-aarch64.zip` against the release's
  `SHA256SUMS.txt`.
- Rebaked the three reference designs with the 0.59.0 CLI, then passed the
  same-origin editor smoke test (the S1 API still opens a design and runs
  commands).
- The lock now names those two archives under `examples/site/solidcraft/0.59.0/`,
  and the page manifest follows it — no page declares a version.
- The full Playwright matrix passed on 0.59.0 in **both** browsers: 24/24
  (documentation, docsify sample, baked downloads, element workflow, R10
  stale-preview with the pinned CLI, host limits). No test was skipped or
  weakened for the release.
- Not re-run on 0.59.0: the VSCodium harness (recorded as unstable) and the
  upstream example verifier. `doctor` reports no drift with the new lock.

Keeping the range at `<0.59.0` would now make `partframe update --check` warn
that upstream is newer than this release supports, which is the intended signal
(see `update.yml`); the range was widened only after the checks above.
