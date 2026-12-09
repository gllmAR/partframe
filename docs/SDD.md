# partframe — SDD: SolidCraft configurators for web, docs and editor

## Summary

**partframe** (working name) packages what SolidCraft already ships so a parametric design can be shown, configured and exported live in a web page, a docs site and the VSCodium editor. It writes no CAD code: every geometry, drawing and file operation is SolidCraft's own, used unmodified.

- **Upstream does the work.** SolidCraft's web build in its embed modes renders and edits the design; `solidcraft-cli` exports and bakes in CI; the desktop app is the authoring GUI.
- **partframe adds the packaging.** A one-command install and update of the verified upstream web build for same-origin hosting; a small host library and `<part-frame>` element; a parameter panel built from the design's configuration table; a docsify plugin; a VSCodium extension; a CI step.
- **Parametric first.** The panel exposes the author's configuration parameters, ranges, allowed values and presets, all read from the design. When SolidCraft ships design forms or configuration inputs, the panel renders those instead.
- **Web-first, never stale.** Pages work from static hosting with the configured state in the URL. SolidCraft loads when the element becomes visible; a baked preview may fill that gap only if its recorded source hash matches the current design. The editor never shows previews.
- **Upstream-first.** Anything partframe needs that SolidCraft lacks is proposed upstream before it is built here.

> **For implementing agents.** Build from **Interfaces** and **Implementation plan**, one work package at a time, in dependency order. Requirements R1–R10 are acceptance tests, not guidance. Start with WP0: names marked † are unconfirmed until spike S1 passes. When this doc and SolidCraft disagree, SolidCraft wins: record the difference in `docs/spikes.md` and fix the doc. Never write geometry, drawing or file-format code; open an upstream issue instead (R7).

## SolidCraft in brief

SolidCraft is the CAD application whose files, commands and engine partframe packages. solidcore is the kernel inside it.

- **SolidCraft** is written in pure Rust: desktop (egui + wgpu), a browser app (wasm, WebGPU or WebGL2), a headless CLI, an MCP server and sandboxed WebAssembly plugins. Every user action is a command with JSON parameters; `solidcraft-cli commands --schemas` dumps their schemas. MIT OR Apache-2.0. Latest release 0.57.0 (6 December 2026); its README calls it early but usable for simple parts.
- **Embed modes in the web app.** `?embed&open=<url>` shows a design read-only, without the ribbon or saving. `?embed=editor` runs the modelling UI in a frame whose host keeps the files and drives it through `frame.contentWindow.solidcraft`, on the same origin. Proposals extend this: a viewport-only embed for host apps (#8517) and a slim server-side viewer (#24393).
- **Files.** A `.sc` design is a ZIP container or plain JSON, tagged `solidcraft/N`. Drawings live inside the design or in linked `.scdwg` files.
- **Parametric model.** User and model parameters with unit-aware expressions, a configuration table with rules, preview without side effects, sweeps and variants (details under Parameters).
- **Drawings** since 0.45 with PDF, DXF, SVG and PNG export since 0.46.
- **solidcore** has been the kernel since 0.40: a safe-Rust port of NVIDIA's SMLib, Apache-2.0.

## Goals and requirements

A reader moves a slider on a docs page and the part changes; an author saves in SolidCraft and every page, editor and CI build follows. partframe is only the packaging between them.

**Requirements**

| # | Requirement | Checked by |
| --- | --- | --- |
| R1 | **Upstream, unmodified.** SolidCraft's web build, CLI and desktop app are used as released; partframe never patches or forks them | Installed files match the release's SHA256SUMS.txt |
| R2 | **SolidCraft files and commands only.** Designs are read and written only by SolidCraft; every action is a registered command | Command names validated against `commands --schemas` of the pinned release |
| R3 | **SolidCraft's parametric model only.** Exposed parameters, ranges, choices and presets come from the design | A design with no partframe metadata still gets a full panel |
| R4 | **Pinned and verifiable.** Each partframe release names one SolidCraft release; every installed upstream file is recorded with its checksum and license (REUSE-compliant) | CI: checksum and `reuse lint` |
| R5 | **Web-first.** Works from static hosting with no server, keeps the configured state in the URL, and loads SolidCraft only when the element is visible (by default) | Sample docs site checked in CI |
| R6 | **No accidental writes.** Previewing, dragging and exporting never change the design; only an explicit Commit does | File hashes unchanged after a preview session |
| R7 | **Upstream-first.** A missing capability is proposed upstream before partframe builds it, and partframe's version is removed when upstream ships one | Each workaround links its upstream issue |
| R8 | Complete components only. A package is released only when its whole feature set works end to end on the reference parts; no degraded or partial releases | Release checklist per package; browser and extension tests on the reference parts |
| R9 | One-command update. A site, repo or editor moves to the latest SolidCraft release with one command or one merged pull request | CI runs partframe update on a fixture site and its tests |
| R10 | Never stale. A baked preview is shown only if the SHA-256 of the design (and linked drawings) it was baked from equals the current file's; otherwise it is skipped. The editor never shows baked previews | Browser test: change the design without rebaking; the preview is not shown |

**Non-goals**

- Any CAD engine, viewer, kernel or file format of our own.
- A fork of SolidCraft or its web build.
- Features SolidCraft has deferred (CAM, simulation).

## Architecture

&#91;embedded content: partframe architecture · hosts, packaging, SolidCraft upstream, design\]

Every box that touches geometry is SolidCraft's. partframe's packages are thin: they host, configure, bake and distribute.

**Upstream building blocks (used unmodified)**

| Upstream piece | partframe uses it for | Status |
| --- | --- | --- |
| `solidcraft-web-<version>.zip` release asset | The web build to self-host, verified against the release's `SHA256SUMS.txt` | Published with each release since at least 0.50 |
| `?embed&open=<url>` | Read-only viewer | Shipped (#6252) |
| `?embed=editor` + `window.solidcraft.request` (`document.export`, `document.import`, `document.saved`), plus `solidcraft.execute` and `solidcraft.inspect` | Live parameter changes and Commit | Merged into main on 4 November 2026 (PR #11273); confirm it is in 0.57.0 (S1) |
| `solidcraft-cli` (`run`, `eval`, `file.export`, `drawing.export`, `--param`) | Baking previews, presets and sheets in CI; exports | Shipped |
| SolidCraft desktop app + control channel | Authoring; "Edit in SolidCraft" from the editor | Shipped |
| Configuration table and rules (`config.table`, `config.rules`, `config.preview`) | Parameter panel data | Shipped |
| Design forms (#15100), configuration inputs (#18810) | Panel data when they ship | Open RFCs |

**partframe packages**

| Package | Role |
| --- | --- |
| `partframe` CLI (`update`, `bake`, `doctor`) | Fetches and verifies the latest SolidCraft web build and CLI, rebakes parts, runs the smoke test, writes `partframe.lock` |
| `@partframe/host` | Frames the self-hosted web build, speaks `window.solidcraft`, owns loading policy, hash-checked preview, URL state and origin allow-list |
| `@partframe/panel` | Parameter panel model and UI from the configuration table; offered upstream as a design-forms renderer |
| `<part-frame>` | Web component combining embed, panel and optional preview |
| `docsify-partframe` | Fence syntax that mounts `<part-frame>` |
| `partframe` (Open VSX) | VSCodium / VS Code extension: custom editor hosting the same web build from extension storage |
| `partframe` Woodpecker plugin | CI step that runs `partframe bake`, and a scheduled job that runs `partframe update` and opens a pull request |

## Part file

A part is a SolidCraft design and nothing else. Everything partframe shows (parameters, presets, sheets, materials) is read from it.

**Canonical source format.** Native, UI-openable designs use `<part>.sc.json`: SolidCraft's own deterministic plain-JSON serialization, written and read only by SolidCraft. This is the default source of truth for parts without substantial imported binary payloads. Command recipes use `.commands.json` and are never presented to SolidCraft as designs. ZIP-container `.sc` files remain supported for binary-heavy designs (embedded STEP, meshes or images) and as generated distribution output, with `solidcraft-cli textconv` for local diffs. partframe defines no design schema or serializer.

```text
parts/rpi-vesa75/
  rpi-vesa75.sc.json   # native SolidCraft JSON design: timeline, parameters, configuration table, components
  rpi-vesa75.scdwg     # SolidCraft drawing linked to the design (optional; can live inside the .sc.json)
  scripts/*.commands.json # SolidCraft command recipes (optional; not UI-openable designs)
  out/                 # generated by partframe bake (optional): previews, presets, sheets, exports, manifest
```

**The design (`.sc.json`).** Created and edited in SolidCraft (desktop or browser), by agents through MCP, or from command recipes. SolidCraft detects JSON versus ZIP content on open and keeps JSON on subsequent saves. `.sc` containers are the exception for binary-heavy designs and distribution.

**Drawings (`.scdwg`).** Inside the design, or in their own file beside it (`drawing.save_file`), holding a relative path to the design.

**Everything partframe shows comes from the design.** Title and number from SolidCraft's design properties and title-block fields; exposed parameters from the configuration table's parameter columns; ranges and choices from configuration rules; presets from configuration rows. A page can narrow that view (one preset, three parameters) in its own markup, never widen it.

**Diffs in git.** Plain `.sc.json` saves diff directly and deterministically. Also set `*.sc diff=solidcraft`, `*.sc.json diff=solidcraft` and `*.scdwg diff=solidcraft` in `.gitattributes`, with `solidcraft-cli textconv` as the diff driver. SolidCraft recommends containers for designs with substantial STEP imports.

**Command recipes (`*.commands.json`).** SolidCraft's instruction format: `{ "commands": [ { "command": "...", "params": { ... } } ] }`. A recipe builds or edits a design but is not itself UI-openable. The editor previews recipes live and validates them against `commands --schemas`; it never treats them as native `.sc.json` designs.

## Parameters (parametric design)

SolidCraft already has a complete parametric model; partframe reads it and draws controls for it, with no schema of its own (R3).

**How SolidCraft models it**

| Concept | What it holds | Commands |
| --- | --- | --- |
| User parameter | Name, expression, unit, comment, favourite flag. Units: length, angle, mass, volume, area, text | `parameters.add`, `parameters.change`, `parameters.list`, `parameters.favorite` |
| Expression | Unit-aware math (`+ - * / ^ %`), functions (`sqrt`, `min`, `max`, `sin`, `if`), comparisons (`if(gt(width, 30 mm), 2 mm, 1 mm)`), references to other parameters; cycles refused | `expr.evaluate`, `parameters.graph`, `parameters.users` |
| Model parameter | `d1`, `d2`… one per dimension or feature input; any input can name itself inline (`height = 12`) | `parameters.rename` |
| Driven dimension | A named reference dimension: read-only, reports what it measures | `parameters.list` |
| Configuration row | A named variant: parameter values, suppressed features, materials, appearances | `config.row`, `config.activate`, `config.table` |
| Configuration rule | Ordered condition → effect: drive a parameter, restrict to a range (inclusive), restrict to allowed values, suppress | `config.rule`, `config.rules` |
| Preview | Rebuilds a scratch copy and reports effective expressions and matched rules; changes nothing | `config.preview` |
| Sweep and variants | Rebuild across a range, or compare up to 12 named variants; report failures; change nothing | `inspect.parameter_sweep`, `inspect.parameter_variants` |

**What partframe exposes**

| Panel element | Taken from | Control |
| --- | --- | --- |
| Exposed parameters | Parameter columns of the configuration table (the author's declared variables); else favourites; else all user parameters | Number field with unit; slider when a range exists |
| Range | `parameter_range` rule for that parameter | Slider bounds; out-of-range values refused |
| Choices | Allowed-values rule | Dropdown |
| Presets | Configuration rows | Preset menu, marked "modified" once a control departs from the row |
| Feature on/off | Suppression columns of the configuration table | Switch |
| Text parameter | Unit `text` | Text field |
| Live readouts | Driven dimensions and mass properties | Read-only values |
| Labels and help | Parameter name and comment | Label and tooltip |

Values are typed and shown in SolidCraft's own syntax (`32 mm`, `1 in`, `2,5 mm`). Each change is checked with `expr.evaluate` and the rules before it reaches the rebuild, and errors show at the control. Slider step is not stored in SolidCraft today, so it comes from the unit (0.1 mm, 1°) or from the page's markup.

**Ready for what SolidCraft is designing next.** Two open RFCs would make exposure explicit: typed configuration inputs (number, choice, switch or text, each with default, minimum and maximum; #18810) and design forms (a JSON form saved in the design, read with `form.describe`; #15100). When either lands, the panel reads it first and falls back to the model above.

## Live editing loop

Live editing runs inside SolidCraft's own web build; partframe only sends requests and never touches the file.

1. **Load.** By default the element loads SolidCraft when it scrolls into view (`loading="visible"`); `eager` loads at once, `interaction` waits for a click. While it boots, a baked preview is shown only if its recorded hash matches the current design (R10); otherwise a neutral placeholder is shown.
2. **Open.** `@partframe/host` loads the self-hosted web build in `?embed=editor` mode and hands it the design with `document.import`; the SolidCraft viewport replaces the placeholder or preview, and URL state is applied.
3. **Apply.** Each control change becomes a SolidCraft command through `solidcraft.execute` (`parameters.change`, or `config.activate` for a preset), coalesced to one call per frame. The embedded design is a working copy (R6).
4. **Rebuild and draw.** SolidCraft rebuilds from the first changed feature and redraws its own viewport, with its own edges, picking and sections.
5. **Fail soft.** A refused value or failed rebuild is shown at the control; `config.preview` checks rule-bound values first.
6. **Commit (explicit).** The host calls `document.export`, writes the returned design, and confirms with `document.saved {revision}`. In the editor this writes the file; on the web it downloads it, or copies the change as a command script.

**Known upstream limits** (from PR #11273 and issues #21627 and #15274): exported text is capped at 16 MiB; linked `.scdwg` files travel as paths, not content; `document.import` runs on the window thread, so very large designs block it; a design holding images cannot be exported yet; Insert STEP needs a file picker the embed lacks; binary export bytes cannot be read by the host (#15274), so `file.export` reporting success does not itself produce a host download. Live exports wait for upstream `readFile` and raise `UPSTREAM_FILE_BYTES` meanwhile. `document.export` returns plain JSON, so committing a ZIP-container design needs a conversion step (`solidcraft-cli run --in <file>.json --save <file>.sc`) until upstream keeps the container. Each limit is tracked upstream (R7).

## Packaging and updates

Every component ships complete and working (R8), and moving to the latest SolidCraft is one command or one merged pull request (R9). Upstream already publishes what is needed: each release carries `solidcraft-web-<version>.zip`, a static site to host yourself, and `SHA256SUMS.txt`.

**What a user installs**

| Who | Installs | Gets |
| --- | --- | --- |
| A site or docs repo | `npx partframe init` | `<part-frame>`, the docsify plugin if wanted, the verified SolidCraft web build in `solidcraft/`, a `partframe.lock`, and a CI file |
| An editor user | The `partframe` extension from Open VSX | Custom editor; downloads and verifies the web build into extension storage on first use |
| A CI pipeline | The `partframe` Woodpecker plugin | `bake` on every push, `update` on a schedule |

**One-command update**

```sh
npx partframe update            # latest stable SolidCraft release
npx partframe update --check    # report only
npx partframe update --to 0.57.0
npx partframe update --channel edge   # upstream pre-releases
```

`update` does, in order and all-or-nothing:

1. Reads the latest release (or the requested one) and downloads `solidcraft-web-<version>.zip`, `SHA256SUMS.txt` and the matching `solidcraft-cli` archive.
2. Verifies every file against `SHA256SUMS.txt`; stops on any mismatch.
3. Unpacks the web build into the site's `solidcraft/` folder next to the previous one, and points the site at the new folder only after step 5 passes.
4. Re-bakes every part with the new CLI (previews, presets, sheets, manifest, source hashes).
5. Runs the smoke test: each reference part opens in the embed, one parameter changes, one export runs.
6. Writes `partframe.lock` (SolidCraft version, file names, SHA-256), and updates the REUSE manifest with upstream licenses.

A failed step leaves the site on its previous version. `partframe doctor` prints the versions in use and any drift from the lock.

**Staying current automatically.** The Woodpecker plugin's scheduled job runs `partframe update` and opens a pull request with the new lock and re-baked assets when a SolidCraft release appears. Merging it is the whole update. The editor extension does the same for its own copy and asks before switching.

**Channels.** `stable` (default) follows SolidCraft releases; `edge` follows pre-releases for testing upcoming changes. partframe's own packages update through npm and Open VSX as usual; each partframe release states the SolidCraft range it supports, and `update` refuses a SolidCraft version outside it with a message naming the partframe release that supports it.

**Same-origin hosting.** The editor embed only works when the page and the web build share an origin, which is why `update` installs the build into the site itself rather than pointing at a CDN.

## Baked assets

Baked assets are optional: they speed up first paint and offer downloads without loading SolidCraft, and every one is bound to the exact design it came from (R10). `partframe bake` runs `solidcraft-cli` once per design.

| Output | From | Used for |
| --- | --- | --- |
| Preview GLB for the default state and each configuration row | `file.export` (GLB) | Shown while SolidCraft boots, only if its source hash matches |
| Sheet SVG and PDF | `drawing.export` | Sheet view before SolidCraft loads; PDF download |
| STEP, STL (`lay_on_print_faces`), 3MF per preset | `file.export` | Downloads without loading SolidCraft |
| `manifest.json` | `parameters.list`, `config.table`, `config.rules`, `drawing.check` | Panel and sheet list before SolidCraft loads |

The manifest records the SHA-256 of the design and of each linked `.scdwg` it was baked from. Before showing any baked asset, the element computes the current design's hash (fetching the `.sc`, which it needs anyway) and compares. A mismatch skips the baked assets silently and lets SolidCraft render. Baked assets are output, never edited.

## Drawings

Drawings are SolidCraft's. partframe bakes and shows them; it computes no views or dimensions itself.

**What SolidCraft provides (0.45 to 0.57)**

- ISO or ANSI sheets with templates and title blocks.
- Base, projected, auxiliary, detail, section (full, half, offset, aligned) and sheet-metal flat-pattern views. Exploded, configuration and assembly-position views come through commands.
- Dimensions, notes with leaders and fields, balloons, parts lists and revision tables.
- True-scale vector PDF (one or several sheets), layered DXF, SVG and PNG, plus printing.
- `drawing.check` reports each view as current, out of date, placeholder or failed, with the reason. `drawing.export` writes a sheet and returns the same per-view status, plus anything that falls outside the paper.

**How partframe uses them**

1. **Bake.** `partframe bake` exports each sheet as SVG and PDF with `drawing.export`, and records `drawing.check` status in the manifest.
2. **Show.** The sheet view displays the baked SVG; "Open in SolidCraft" opens the drawing in the embed or the app.
3. **Follow the parameters.** Once the editor embed is live, sheets re-export from the working copy so dimensions follow the sliders (depends on S1).

**Gaps belong upstream.** A review of 0.45 noted that centre marks and geometric tolerances could not be entered yet, and SolidCraft's drawing RFC tracks GD&T and hole notes. Needed features are contributed to SolidCraft, not drawn by partframe.

## Exports and STEP

All exchange is SolidCraft's, so what partframe offers for download is what the GUI would export.

| Use | Path |
| --- | --- |
| Download a preset | Baked by `partframe bake` with `file.export`: STEP AP242, STL, 3MF |
| Download a live configuration | The embed's own `file.export`, then host byte retrieval through upstream `readFile` (#15274); blocked until that API ships. Baked downloads remain available |
| Open a `.step` to look at it | Open it in the SolidCraft embed or app (STEP import is SolidCraft's) |

## Hosts

The same `<part-frame>` element and the same self-hosted SolidCraft web build run in every host.

| Host | What partframe adds |
| --- | --- |
| Any web page | `<part-frame>` with embed, panel, URL state and hash-checked preview |
| docsify | `docsify-partframe` fence mounting the element |
| VSCodium / VS Code / code-server | Custom editor for `.sc` and `.scdwg`; refresh on save; Commit writes through the embed's save; "Edit in SolidCraft" launches the desktop app; never shows baked previews (R10) |
| CI (Woodpecker on Codeberg) | `partframe bake` step: previews, presets, sheets, manifest; fixtures and browser tests |

**Round trip with the desktop app.** "Edit in SolidCraft" opens the file in the desktop app. SolidCraft saves atomically; the extension watches `.sc` and `.scdwg` files and refreshes. The control channel (localhost, per-launch token) can later sync selection and parameters; the file round trip never depends on it.

## Web embedding

```html
<script type="module" src="/partframe/part-frame.js"></script>
<part-frame id="vesa" src="parts/rpi-vesa75/rpi-vesa75.sc.json" preset="VESA 100" params="thickness width"></part-frame>
```

- **No page configuration.** `partframe update` writes `partframe.web.json` beside the pages it serves, and every host reads that one record: the element takes the web build's folder and the baked folder's name (`out/`) from it. A site without the manifest still works — the build is looked for at `solidcraft/` beside the page and previews in each design's `out/`.
- **Loading.** `visible` (default), `eager` or `interaction`; baked previews only fill the wait and only when their hash matches (R10), and only for a design source.
- **Framing.** Once the design, preset and URL values are applied, the element runs `view.fit` so the part fills the viewport; the editor's saved camera is not the reader's.
- **Chrome.** SolidCraft's editing embed keeps its ribbon: no release accepts a flag, preference or command that hides it, and `?embed=editor` keeps it deliberately. `chrome="folded"` folds it to its 30 px tab row (`view.ribbon_tabs_only`); `chrome="minimal"` also hides the Browser, the History bar and the navigation bar (`view.browser`, `view.timeline`, `view.navigation_bar`). The page never patches the build to get more room; the read-only embed (`?embed&open=<url>`) has no ribbon at all but is a different mode.
- **Narrowing.** `params` and `preset` only narrow what the design offers (R3).
- **Shareable state** in the URL fragment, namespaced by element id so several parts can share a page: `#vesa.row=VESA%20100&vesa.thickness=4%20mm`, values in SolidCraft's unit syntax.
- **Safety.** Parts load only from an allow-list of origins (default: same origin); designs carrying plugins open with plugins off; a size cap applies (default 16 MiB, the embed's own limit).
- **docsify.** One classic `<script src>` bundle — and no other configuration — mounts fenced blocks with the same attributes and upgrades ordinary Markdown links to native designs (`.sc`, `.sc.json`, `.solidcraft`, `.scprt`, `.scasm`, `.scdwg`), exchange models (STEP/STP, STL, 3MF, OBJ, IGES/IGS), GLB and drawing documents (SVG, PDF). Every embed retains a download link. docsh `filelist` tags generate those links from actual files.

**Tests.** Browser tests on the sample site (loading modes, preview hash check, slider, preset, download, URL state); R6 file-hash checks in the extension; checksum and `reuse lint` on every release.

## Interfaces

These contracts are what agents implement and test against. S1 confirmed the SolidCraft 0.57.0 editor API on 2026-12-08; its results and the S2 editor-hosting correction are recorded in `docs/spikes.md`.

### `<part-frame>` element

| Attribute | Values | Default |
| --- | --- | --- |
| `src` | URL of the `.sc` (required) | — |
| `solidcraft` | URL of the self-hosted web build | the site manifest's build, else `solidcraft/` |
| `baked` | URL of the baked folder (optional) | the design's own `out/` |
| `preset` | Configuration row name | design's active row |
| `params` | Space-separated parameter names to show | all exposed parameters |
| `loading` | `visible`, `eager`, `interaction` | `visible` |
| `mode` | `configure` (panel + viewport), `view` (viewport only) | `configure` |
| `chrome` | `full`, `folded` (ribbon tabs only), `minimal` (also hides Browser, History and navigation bar) | `folded`, and `minimal` in `view` mode |
| `id` | Namespace for URL state | `part` |

| Event | Detail |
| --- | --- |
| `pf-ready` | `{ name, revision, solidcraft }` once the design is open in the embed |
| `pf-change` | `{ values, row, modified }` after each applied change |
| `pf-error` | `{ code, message, parameter? }` for refused values, failed rebuilds, load errors |
| `pf-commit` | `{ name, revision, text }` after a Commit export |

Methods: `setValues(values)`, `activatePreset(name)`, `exportFile("step" | "stl" | "3mf" | "glb")`, `commit()`.

### `@partframe/host`

```ts
export interface FrameOptions {
  src: string;                 // native .sc.json URL (binary-heavy .sc also accepted)
  solidcraftBase: string;      // self-hosted web build, same origin
  allowOrigins?: string[];     // default: [location.origin]
  maxBytes?: number;           // default: 16 MiB
}
export interface SolidCraftFrame {
  open(): Promise<{ name: string; revision: number }>;           // ?embed=editor&open=<url>; SolidCraft loads JSON or containers
  execute(command: string, params: object): Promise<unknown>;      // solidcraft.execute†
  inspect(params?: object): Promise<unknown>;                     // solidcraft.inspect; one optional parameter object
  exportDesign(): Promise<{ name: string; revision: number; dirty: boolean; text: string }>; // document.export†
  markSaved(revision: number): Promise<void>;                       // document.saved†
  dispose(): void;
}
export function mountFrame(container: HTMLElement, opts: FrameOptions): SolidCraftFrame;
```

### `@partframe/panel` model

```ts
export interface PanelModel {
  source: "design-form" | "config-inputs" | "config-table" | "favourites" | "all";
  parameters: { name: string; unit: string; expression: string; value: string;
                comment?: string; range?: { min: string; max: string }; choices?: string[]; step: string }[];
  presets: { name: string; active: boolean }[];
  switches: { feature: string; on: boolean }[];
  readouts: { name: string; value: string }[];
}
export function buildPanelModel(params: unknown, table: unknown, rules: unknown): PanelModel; // from parameters.list, config.table, config.rules
```

### `manifest.json` (written by `partframe bake`)

```json
{
  "schema": "partframe.manifest/1",
  "solidcraft": "0.57.0",
  "source": { "path": "rpi-vesa75.sc.json", "sha256": "…", "linked": { "rpi-vesa75.scdwg": "…" } },
  "panel": { "source": "config-table", "parameters": [], "presets": [], "switches": [], "readouts": [] },
  "default": { "glb": "default.glb" },
  "presets": { "VESA 100": { "glb": "presets/vesa-100.glb", "step": "presets/vesa-100.step", "stl": "presets/vesa-100.stl", "3mf": "presets/vesa-100.3mf" } },
  "sheets": [ { "drawing": "rpi-vesa75.scdwg", "sheet": "Sheet 1", "svg": "sheets/sheet-1.svg", "pdf": "sheets/sheet-1.pdf", "status": "current" } ]
}
```

### `partframe.json` (project config) and `partframe.lock`

```json
{ "parts": ["parts/**/*.sc.json"], "webRoot": "docs/", "solidcraftDir": "docs/solidcraft/",
  "bakedDir": "out/", "channel": "stable", "allowOrigins": ["self"] }
```

```json
{ "schema": "partframe.lock/1", "solidcraft": "0.57.0", "channel": "stable", "installed": "docs/solidcraft/0.57.0/",
  "files": [ { "name": "solidcraft-web-0.57.0.zip", "sha256": "…" },
             { "name": "solidcraft-cli-0.57.0-linux-x86_64.tar.gz", "sha256": "…" } ] }
```

### `partframe` CLI

| Command | Does | Exit codes |
| --- | --- | --- |
| `init` | Writes `partframe.json`, a GitHub Actions workflow that calls the reusable bake workflow, and `.gitattributes`, then runs `update` and `bake` | 0, 1 |
| `update [--check] [--to <v>] [--channel stable\|edge]` | The all-or-nothing update described under Packaging | 0 ok, 1 failure, 2 checksum mismatch, 3 version outside the supported range |
| `bake [paths…]` | Writes the baked folder and `manifest.json` for each design | 0, 1 |
| `doctor` | Prints versions in use, drift from the lock, stale baked assets | 0 healthy, 1 drift found |

### Editor extension

- Custom editor `partframe.design` for `*.sc.json`, binary-heavy `*.sc`, `*.commands.json` recipes and `*.scdwg`; the web build is served from the extension's global storage through webview resource URIs. S2 showed that a nested resource iframe is cross-origin, so the upstream `index.html` instead becomes the custom editor's top-level webview document, with a resource `<base>` and partframe's webview-message bridge in that containing document. Upstream files remain unmodified.
- Commands: `partframe.commit`, `partframe.export`, `partframe.editInSolidCraft`, `partframe.update`.
- Settings: `partframe.solidcraftApp` (desktop app path), `partframe.channel`.
- Commit: `document.export`, then write the file; for a ZIP-container design, convert with `solidcraft-cli run --in <tmp>.json --save <file>.sc`; then `document.saved`.

### docsify fence

````md
```part-frame
src=parts/rpi-vesa75/rpi-vesa75.sc.json preset="VESA 100" params="thickness width"
```
````

## Licensing

Redistributing SolidCraft is allowed by its licenses, provided the notices travel with it.

| Component | License | What partframe must do |
| --- | --- | --- |
| SolidCraft web build and CLI | MIT OR Apache-2.0 | Ship both license texts and upstream notices with every copy; REUSE manifest |
| solidcore (inside the web build) | Apache-2.0 | Keep its NOTICE file |
| `<model-viewer>` or three.js, Pupitre UI | Apache-2.0 / MIT | Notices in the web bundle |

partframe's own code can be MIT or AGPL-3.0-or-later. Anything proposed upstream (the panel as a design-forms renderer, embed fixes) must be MIT OR Apache-2.0 and follow SolidCraft's clean-room rules.

## Implementation plan

Agents work in one monorepo, in the order of the work packages below, each closing only when its "Done when" passes in CI.

**Repository and conventions**

```text
codeberg.org/gllm/partframe
  packages/cli        # partframe init | update | bake | doctor
  packages/host       # @partframe/host
  packages/panel      # @partframe/panel
  packages/element    # <part-frame>
  packages/docsify    # docsify-partframe
  packages/vscode     # Open VSX extension
  woodpecker/         # plugin image: bake step + scheduled update job
  examples/parts/     # reference parts: build.commands.json + annotate.commands.json → <part>.sc.json (+ .scdwg)
  examples/site/      # sample docs site used by browser tests
  docs/spikes.md      # P0 results; Interfaces corrected from them
```

- TypeScript (strict, ESM), Node 22 LTS, pnpm workspaces; one version for all packages.
- Tests: Vitest for units, Playwright (Chromium and Firefox) for the element, docsify site and extension webview.
- CI: Woodpecker on Codeberg; every pipeline runs `reuse lint`, unit tests, browser tests against the pinned SolidCraft, and the R-checks below.
- Every SolidCraft-facing call goes through `@partframe/host` or the CLI's `solidcraft-cli` wrapper, never directly from other packages.
- No code that computes geometry, drawings or file formats (non-goals). If a task seems to need it, it becomes an upstream issue (R7).

**Reference parts.** Agents cannot use the GUI, so each reference part has a SolidCraft command recipe (`build.commands.json`, with optional `annotate.commands.json` for generated view ids) which SolidCraft turns into the canonical `<part>.sc.json` design. Recipes are optional regeneration inputs, not a second source of truth. Together they must exercise: at least two configuration rows, a `parameter_range` rule, an allowed-values rule, a suppression column, a text parameter, a driven dimension and one drawing sheet.

| Part | Exercises |
| --- | --- |
| `plate` | Two presets, range rule, drawing with dimensions |
| `standoff` | Allowed-values rule (thread size), text parameter |
| `bracket` | Suppression column (optional rib), driven dimension, linked `.scdwg` |

**Work packages**

| WP | Delivers | Depends on | Done when |
| --- | --- | --- | --- |
| WP0 | Spikes S1–S6, `docs/spikes.md`, corrected Interfaces | — | Every pass condition recorded; † names confirmed |
| WP1 | Monorepo scaffold, CI, REUSE, release config | — | Empty packages build; `reuse lint` passes |
| WP2 | Reference parts | WP0 | `solidcraft-cli` builds all three; table, rules and drawing present |
| WP3 | CLI `init`, `update`, `doctor`, `partframe.lock` | WP1 | Fixture site updates; fault injection (bad checksum, failed smoke test) leaves it unchanged; R1, R4, R9 |
| WP4 | CLI `bake`, `manifest.json` | WP2, WP3 | Manifest validates against its schema; hashes match sources; all outputs present |
| WP5 | `@partframe/host` | WP0, WP3 | Opens, executes, exports and marks saved on all three parts; allow-list and size cap enforced |
| WP6 | `@partframe/panel` | WP4, WP5 | Model built from table and rules for all three parts; fallbacks tested; unit syntax validated |
| WP7 | `<part-frame>` | WP5, WP6 | R3, R5, R6, R10 browser tests; URL state round trip with two elements on one page; downloads |
| WP8 | `docsify-partframe` and the sample site | WP7 | Sample site passes all browser tests in CI |
| WP9 | Editor extension | WP3, WP7 | Custom editor, refresh on save, Commit incl. container conversion, no previews; R6 file-hash test |
| WP10 | Woodpecker plugin | WP3, WP4 | Scheduled job opens an update pull request on a fixture repo |
| WP11 | Docs and v1.0 release | all | README per package, authoring guide (configuration columns + range rules), R8 checklist signed off |

**Definition of done for every package (R8).** Its whole feature set works on the three reference parts with the pinned SolidCraft; unit and browser tests pass; REUSE headers present; README states install, use and the supported SolidCraft range; no placeholder or TODO paths in shipped code.

## Phased roadmap

&#91;embedded content: phased roadmap · P0 to P3 make v1.0; P4 and P5 wait on SolidCraft releases\]

v1.0 ships complete: live sliders and Commit are in it, because the editor embed is merged upstream. If S1 shows it missing from the pinned release, v1.0 waits for the release that contains it rather than shipping without it (R8).

## Risks and open questions

The largest risks are upstream API stability and the weight of the full web build. Both are mitigated by pinning and by showing baked assets first.

| Risk | Mitigation |
| --- | --- |
| The `window.solidcraft` embed API changes between releases | Pin one release; all calls go through `@partframe/host`; release only when S1 passes on the pinned release (R8) |
| The full web build is heavy for a docs page | Load on visibility, hash-checked previews while it boots, interaction loading for pages with many parts; measure in S3; track the slim viewer proposal (#24393) |
| Same-origin requirement blocks CDN use | `partframe update` installs the build into the site; self-hosting is the only supported setup |
| Redistribution drifts from upstream or misses notices | Checksums in `partframe.lock`; byte-for-byte copy; `reuse lint` gate |
| SolidCraft ships its own configurator (design forms) | That is the goal: switch the panel to render it, and drop ours (R7) |
| Few designs declare configuration columns, so panels are long or unbounded | Fallbacks in the panel; document the authoring convention (configuration columns plus range rules) |
| SolidCraft is early and complex parts fail to rebuild | Fail soft to the last good state; report upstream with the design |

**Spikes (P0)**

| # | Question | Pass condition |
| --- | --- | --- |
| S1 | Is `?embed=editor` with `frame.contentWindow.solidcraft` (merged in PR #11273) in the pinned release, and can it, through solidcraft.request / execute / inspect, run `parameters.change`, `config.activate`, `file.export` and save? | All four work in a self-hosted frame on the pinned release; the † names in Interfaces are confirmed or corrected |
| S2 | Can the web build be self-hosted from static files, and inside a VSCodium webview? | Reference parts open in both. Passed on 2026-12-08; the editor uses SolidCraft as the top-level webview document, not a nested resource iframe (see `docs/spikes.md`) |
| S3 | Size and time of the web build: download, start, open, first rebuild | Recorded; sets the default loading mode and whether previews are worth baking |
| S4 | Does `solidcraft-cli` produce previews (GLB), sheets (SVG, PDF) and exports headless for the reference parts? | `partframe bake` output complete |
| S5 | Do `parameters.list`, `config.table` and `config.rules` give the panel what it needs? | Panel built with no extra data |
| S6 | Does partframe update move a fixture site from 0.57.0 to the next release cleanly? | `partframe.lock` written; rebake and smoke test pass in CI |

**Decisions taken for implementation** (change before the first publish if needed)

| Question | Default for agents |
| --- | --- |
| Name | `partframe` everywhere (npm scope `@partframe`, Open VSX `partframe`, repo `codeberg.org/gllm/partframe`); renaming before first publish is a search-and-replace |
| License of partframe's own code | AGPL-3.0-or-later with REUSE headers; code meant for upstream lives in separate MIT OR Apache-2.0 files |
| Commit on the web | Download the updated `.sc`; command-script snippet later |
| Preview images | Optional, hash-checked (R10); never in the editor |

**Questions for the SolidCraft maintainers** (not blocking)

- [ ] Take the verify-and-install step upstream (for example `solidcraft-cli web install`)?
- [ ] Take the parameter panel upstream as the design-forms renderer (#15100)?
- [ ] Keep the ZIP container through `document.export`, and export designs holding images (#21627)?

## Sources

- [SolidCraft README](https://github.com/tangency-labs/solidcraft), [architecture.md](https://github.com/tangency-labs/solidcraft/blob/main/docs/architecture.md) and [layers.md](https://github.com/tangency-labs/solidcraft/blob/main/docs/layers.md)
- [SolidCraft file-format skill](https://www.skills.sh/tangency-labs/solidcraft/solidcraft-file-formats)
- [solidcraft-cli reference](https://linuxcommandlibrary.com/man/solidcraft-cli)
- [Using SolidCraft with AI (parameters, control channel, exports)](https://flaviocopes.com/solidcraft/)
- [SolidCraft command scripts and file versions](https://explainx.ai/blog/solidcraft-open-source-rust-parametric-cad-mcp-agents-2026)
- [SolidCraft on AlternativeTo (platforms, wasm)](https://alternativeto.net/software/solidcraft/about/)
- [3D Printing Industry on SolidCraft and solidcore](https://3dprintingindustry.com/news/vibecoded-clones-of-solidworks-and-autocad-released-as-open-source-255770/)
- [solidcore README](https://github.com/tangency-labs/solidcore)
- [SolidCraft docs: import, export and the .sc container](https://docs.solidcraft.io/guide/files.html)
- [SolidCraft command reference](https://docs.solidcraft.io/reference/commands.html)
- [4Additive on SolidCraft 0.46.2 drawings and plugins](https://www.4additive.com/en/solidcraft-v0-41-webassembly-plugins-and-improved-fillet/)
- [SolidCraft 2D drawings and the solidcore switch (note.com)](https://note.com/teruemon/n/ne1679ab843f6?hl=en)
- [SolidCraft site](https://solidcraft.io/) and [drawings RFC #860](https://github.com/tangency-labs/solidcraft/issues/860)
- [SolidCraft review: standalone CLI archives, mcp --structured, commands --schemas](https://solidcraft.pro/review/)
- [SolidCraft docs: parameters and expressions](https://docs.solidcraft.io/guide/parameters.html)
- [SolidCraft configurations (rows, rules, preview)](https://github.com/tangency-labs/solidcraft/blob/main/docs/configurations.md)
- [SolidCraft features: parameters.\* commands](https://github.com/tangency-labs/solidcraft/blob/main/docs/features.md)
- [RFC #18810: configuration inputs](https://github.com/tangency-labs/solidcraft/issues/18810)
- [RFC #15100: design forms](https://github.com/tangency-labs/solidcraft/issues/15100)
- [SolidCraft embed: slim viewer proposal and embed modes (#24393)](https://github.com/tangency-labs/solidcraft/issues/24393)
- [SolidCraft editor embed (PR #11273)](https://github.com/tangency-labs/solidcraft/pull/11273) and [host-app embed (#8517)](https://github.com/tangency-labs/solidcraft/issues/8517)
- [Backplane: SolidCraft as a desktop CAD pane](https://github.com/BackplaneWorks/Backplane/pull/1715)
- [SolidCraft plugins documentation](https://github.com/tangency-labs/solidcraft/blob/main/docs/plugins.md)
- [SolidCraft v0.50.0 release notes: self-hostable web zip and SHA256SUMS](https://newreleases.io/project/github/tangency-labs/solidcraft/release/v0.50.0)
