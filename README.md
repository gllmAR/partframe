# partframe

SolidCraft configurators for web pages, Docsify, VSCodium, and CI. partframe
packages SolidCraft's released web build and CLI without modifying them; it
does not implement CAD geometry, drawings, or design-file formats.

## Source format

- **`<part>.sc.json`** — canonical native SolidCraft design, readable in the
  UI and deterministic in Git. SolidCraft writes every required field.
- **`.commands.json`** — optional command recipe for an LLM or reproducible
  build. It is not a UI-openable design.
- **`.sc`** — ZIP-container source for binary-heavy designs, or generated
  distribution output. Use `solidcraft-cli textconv` for local container diffs.

Do not hand-maintain a native design and its old build recipe as competing
sources of truth. Edit through SolidCraft or its commands/MCP.

## Docsify: one script

```html
<script src="packages/docsify/dist/index.js"></script>
```

The classic-script bundle registers `part-frame` fences and upgrades ordinary
Markdown links. It includes the GLB renderer and needs no separate module
import or other partframe script. The path is relative to the site root: a
project site published under `/partframe/` cannot use a leading slash, and
docsify's hash router keeps the document base at `index.html` on every page.

````md
```part-frame
src=examples/parts/plate/plate.sc.json preset="Small"
```

[Plate](examples/parts/plate/plate.sc.json)
[GLB preview](examples/parts/plate/out/default.glb)
[STEP](examples/parts/plate/out/presets/small.step)
[STL](examples/parts/plate/out/presets/small.stl)
[Drawing](examples/parts/plate/out/sheets/sheet-1.pdf)
````

A longer fence quotes a fence without mounting it, so a page can document its
own syntax.

Native designs open a configurator; STEP/STL/3MF/OBJ/IGES open SolidCraft in
view mode; GLB uses `<model-viewer>`; SVG/PDF open drawing documents. Every
embed keeps a download link.

Nothing else is configured per site. `partframe update` writes
`partframe.web.json` beside the pages (`{"schema": "partframe.web/1",
"solidcraft": "0.59.0", "base": "solidcraft/0.59.0/", "baked": "out/"}`), and
the element, the plugin, `doctor` and the bake step all read that one record.
Without it a page still works: the web build is looked for at `solidcraft/`
beside the page, and every design's previews at its own `out/`. Fences and
links may override `solidcraft` and `baked`; the documentation never does.

On a routed page the element keeps the router's path and appends its own state
as that path's query (`#/docs/?docs-plate.row=Small&docs-plate.length=70%20mm`),
namespaced by the element's `id`, so several configurators share one URL.

Docsh's `filelist` generator creates these ordinary Markdown links from real
fixture files. Run `./docsh/docsh.sh run` after changing examples.

The documentation site itself runs the plugin: [Documentation](docs/README.md)
mounts three configurators from fences and five viewers from links, and
`packages/element/test/browser/docs.spec.ts` asserts exactly that — fences,
link upgrades, the preset, and the route-preserving URL state.

## VSCodium extension

`packages/vscode` provides the `partframe.design` custom editor for `.sc.json`
and `.sc`, with a verified first-use SolidCraft install, top-level SolidCraft
webview, external-save refresh, explicit Commit, and Edit in SolidCraft.
Previewing and parameter changes never write the file; Commit does.

Linked `.scdwg` writing and live export bytes depend on
[SolidCraft #15274](https://github.com/tangency-labs/solidcraft/issues/15274).
They are not advertised as complete. See the
[implementation handoff](docs/IMPLEMENTATION.md).

## CLI

```sh
npx partframe init
npx partframe update --to 0.59.0
npx partframe bake
npx partframe doctor
```

Updates verify `SHA256SUMS.txt`, stage the web build and CLI, rebake, run a real
editor-embed smoke test, then commit atomically. A checksum or smoke failure
leaves the previous installation live. The lock records the CLI archive it was
installed from, so a repository cloned on another OS (or in CI) reinstalls that
release's host archive; `update --check` and `doctor` name the mismatch instead
of pretending the lock is current.

## Development

Requirements: Node.js 22 LTS, pnpm 10, `unzip`, and a pinned SolidCraft CLI.

```sh
pnpm install
pnpm verify                 # build, unit tests, packed artifacts, Pages allow-list
SOLIDCRAFT_CLI=/path/to/solidcraft-cli pnpm build:parts
node examples/verify-parts.mjs --cli /path/to/solidcraft-cli
node scripts/verify-packages.mjs
node examples/verify-upstream.mjs --cli /path/to/solidcraft-cli
node packages/cli/dist/cli.js update --to 0.59.0
node packages/cli/dist/cli.js doctor
PARTFRAME_CHROMIUM=/path/to/chromium pnpm test:browser
reuse lint
```

`verify-packages.mjs` packs all five workspace packages, installs them into a
throwaway consumer (host and panel through overrides, because their workspace
versions are not on npm yet) and checks that the CLI prints its usage — through
its real path and through a symlink — that the element bundle defines
`<part-frame>`, and that the docsify bundle is the classic-script build.

The three reference parts cover presets, ranges, allowed values, text,
suppression, driven dimensions, embedded and linked drawings. The upstream
verifier also checks and runs SolidCraft's own example scripts.

## Documentation and releases

- [Roadmap](ROADMAP.md) — ordered workstreams, blockers, and acceptance criteria
- [Agent guide](AGENTS.md) — architecture, contracts, testing, and contribution rules
- [Documentation](docs/README.md) — live configurators, fence reference
- [Authoring a part](docs/authoring.md) — parameters, configuration columns, rules, drawings
- [CI on GitHub](docs/ci.md) — bake workflow, reusable site workflow, scheduled update PR
- [SDD and requirements](docs/SDD.md)
- [Upstream spike results](docs/spikes.md)
- [Implementation handoff](docs/IMPLEMENTATION.md)
- [Examples](examples/README.md)

Every green push to `main` creates a prerelease with browser bundles, package
archives, and the VSIX. Failed checks publish nothing.

## License

partframe's own code is AGPL-3.0-or-later. SolidCraft and its dependencies
retain their upstream licenses and notices.
