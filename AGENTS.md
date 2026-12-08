# AGENTS.md — contributor instructions

You are working on **partframe**, packaging for SolidCraft configurators on the
web, Docsify, VSCodium, and CI. Read [`ROADMAP.md`](ROADMAP.md) for current
priorities and [`docs/SDD.md`](docs/SDD.md) for normative requirements R1–R10.

## Non-negotiable rules

1. **Upstream does the CAD work.** Never add geometry, drawing, CAD viewing,
   kernel, or SolidCraft design/drawing format code. Every design action uses a
   registered SolidCraft command or the released CLI/web build, unmodified.
2. **Upstream first.** If a capability is missing, link an upstream issue before
   adding a workaround. Remove the workaround when upstream ships it.
3. **No custom design schema or serializer.** Do not parse or generate native
   SolidCraft design/drawing content. Hashing bytes is fine; interpreting the
   design format is not.
4. **Complete claims only.** Never describe a feature as complete based on a
   compile, scaffold, or happy-path placeholder. Cite the acceptance tests that
   actually passed. Do not hide failures or weaken tests to get a release.
5. **No accidental writes.** Preview, sliders, and exports do not change the
   design. Only explicit Commit writes/downloads it. Verify source hashes in
   the editor integration test.
6. **Never stale.** Baked previews require matching design and linked-drawing
   SHA-256 hashes. The editor never uses baked previews.
7. **Pinned and verified.** Upstream archives match `SHA256SUMS.txt`; update is
   staged and transactional. A failed checksum, rebake, or smoke test leaves
   the previous installation live.

## File formats and source of truth

- **Native `<part>.sc.json`** is the default canonical, UI-openable, diffable
  design. SolidCraft writes every required field.
- **`.commands.json`** is an optional instruction recipe, not a native design
  and not a second source of truth.
- **`.sc`** is a ZIP container for binary-heavy designs or generated
  distribution output. Use `solidcraft-cli textconv` for local container diffs.
- **`.scdwg`** stays a linked drawing when required. Its Commit depends on the
  upstream byte-transfer API; do not claim it works while only design JSON is
  available.

Edit designs through SolidCraft/MCP/commands. For a new part, a recipe may
build the initial native file. Later edits go to the native design, not to
independent edits of both files.

## Repository map

```text
packages/cli       update, bake, doctor, upstream checksum/install
packages/host      same-origin SolidCraft frame and command API
packages/panel     design-derived parameter model and controls
packages/element   <part-frame>, previews, URL state, Commit
packages/docsify   classic-script fence and Markdown-link integration
packages/vscode    native custom editor and verified global-storage install
examples/parts     native reference designs and optional recipes
examples/upstream  byte-identical SolidCraft fixtures and hashes
examples/site      plain/docsify sample and vendored Docsify runtime
docs               SDD, spikes, handoff, live documentation
vendor             docsh-vendored documentation runtime
woodpecker         scheduled CI packaging work
.github/workflows  tests, Pages artifact, per-push prereleases
```

Important generated/ignored content: `dist/`, `node_modules/`, `.partframe/`,
`out/`, `partframe.web.json`, SolidCraft web builds, Playwright output, VSIX,
and release staging. Do not commit upstream binaries or release artifacts.
`partframe.lock` is intentional and should be committed.

## Toolchain

- Node 22 LTS, pnpm 10.33, strict TypeScript ESM (CJS only for the VS Code
  extension bundle), Vitest, Playwright Chromium and Firefox.
- A pinned `solidcraft-cli` for fixture builds and integration tests.
- `unzip` for release archives; `xvfb`/`xauth` for Linux browser tests.
- Python with `reuse==6.2.0` and docsh installed from the submodule.

Useful commands:

```sh
pnpm install
pnpm build
pnpm test
SOLIDCRAFT_CLI=/path/to/solidcraft-cli pnpm build:parts
node examples/verify-parts.mjs --cli /path/to/solidcraft-cli
node examples/verify-upstream.mjs --cli /path/to/solidcraft-cli
node packages/cli/dist/cli.js update --to 0.58.0
node packages/cli/dist/cli.js doctor
PF_FIREFOX=1 pnpm test:browser
pnpm --filter partframe-vscode package
SOLIDCRAFT_CLI=/path/to/solidcraft-cli \
PARTFRAME_WEB=examples/site/solidcraft/0.58.0 \
  pnpm --filter partframe-vscode test:integration
reuse lint
./docsh/docsh.sh run
```

In Linux CI use Xvfb for browser tests. In local development use
`PARTFRAME_CHROMIUM=/path/to/chromium` when the Playwright browser is absent.
`SOLIDCRAFT_CLI` and `PARTFRAME_WEB` may point at an existing verified install.
`PARTFRAME_GITHUB_API` can target a release fixture server.

## Architecture contracts

### Native JSON and recipes

`build.commands.json` and optional `annotate.commands.json` are recipes.
`examples/parts/build.mjs` resolves generated drawing/view IDs through
SolidCraft and writes `<part>.sc.json`. Never treat a recipe as a design; a
`missing field name` error means it was opened in the wrong role.

### Host

SolidCraft opens native JSON and containers through
`?embed=editor&open=<url>`. Do not parse containers in partframe. The host
checks origin allow-lists and the 16 MiB cap, waits for the named design, and
validates commands against the release registry. `solidcraft.inspect` accepts
one optional params object, not `(query, params)`.

### Panel and element

Panel data comes only from `parameters.list`, `config.table`, and
`config.rules`: configuration columns first, then favourites, then all user
parameters. Ranges and allowed choices come from rules; presets from rows;
suppression from table columns; driven dimensions are readouts. Page narrowing
cannot widen this set. Expression/range validation uses SolidCraft.

URL state is namespaced by element ID. On docsify routes, preserve the route
and append the state query (`#/docs/?docs-plate.row=Small`).

### Docsify

The bundle is one classic `<script src>` include, with the element and GLB
renderer bundled. It mounts `part-frame` fences and upgrades ordinary Markdown
links for native designs, exchange models, GLB, SVG, and PDF. Download captions
remain available. Preserve original Markdown targets before docsify rewrites
links into router hashes. Favor docsh `filelist` for generated links and
`docsh vendor` for external runtime assets.

### VSCodium

Use SolidCraft as the **top-level webview document**, not a nested resource
iframe. Add a resource `<base>`, CSP, and the message bridge to the containing
HTML while leaving upstream files unchanged. The extension host performs only
explicit writes. Container Commit converts through the pinned CLI.

### Upstream limits

[SolidCraft #15274](https://github.com/tangency-labs/solidcraft/issues/15274)
means hosts cannot read export bytes. `file.export` reporting success is not a
host download. Use `readFile` only when present; otherwise emit
`UPSTREAM_FILE_BYTES`. This also blocks complete linked `.scdwg` Commit.
Baked downloads and native `.sc.json` Commit are unaffected.

## Testing expectations

Use the three native fixtures for ranges, allowed choices, text parameters,
suppression, driven dimensions, presets, embedded drawings, and linked
 drawings. Also run `examples/verify-upstream.mjs`: it independently verifies
SolidCraft’s own scripts by checksum, builds/evaluates them, and exports the
acceptance drawing.

Required R10 test changes the source **through SolidCraft** and proves the
previous preview disappears. Do not simulate staleness only by editing a
manifest.

For CI failures, preserve a Playwright trace, console log, current URL, and
assertion summary. Diagnose from those artifacts rather than making repeated
blind changes. Large SolidCraft/Wasm cold starts may need a bounded five-minute
budget; this is not permission to remove checks.

## Docs, licensing, and generated files

- Run `./docsh/docsh.sh run` after changing fixtures or documentation and
  review generated links/navigation.
- Run `./docsh/docsh.sh vendor` when external documentation runtime assets
  change. Commit the vendor output and manifest with appropriate REUSE
  annotations.
- Run `reuse lint` before every commit. Include third-party NOTICEs with
  browser bundles. Do not mark upstream scripts or vendored Docsify as AGPL.
- Keep the documentation’s static artifact allow-list free of `node_modules`,
  `.partframe`, test output, `.git`, and update staging.

## Deployment and releases

There must be only **one** deployment path for Pages. The intended path is the
custom static artifact (`upload-pages-artifact` → `deploy-pages`). A raw
Jekyll deployment can overwrite it and produce 404s for the manifest, plugin,
and SolidCraft index. An administrator must disable that duplicate built-in
deployment in repository settings; do not paper over the race.

Every green push to `main` creates a **prerelease** with both browser bundles,
package archives, and the VSIX. Failed required checks publish nothing. The
v1.0 release is blocked until the complete SDD checklist and upstream-gated
features pass.

## Before you commit and push

1. Read the roadmap lane you changed and its acceptance criteria.
2. Run focused tests and all affected integration tests, not just TypeScript.
3. Run `pnpm build`, `pnpm test`, both upstream verifiers, `doctor`, docsh, and
   `reuse lint` as applicable.
4. Review the diff for generated files, licenses, secrets, and upstream binary
   artifacts. Confirm `partframe.lock` and `pnpm-lock.yaml` are consistent.
5. State exactly what passed and what remains blocked in the change summary.
6. Commit and push. The release workflow creates the prerelease for that push.

If an upstream capability is missing, stop at that boundary and link the issue
in code, tests, and documentation rather than implementing a second CAD stack.
