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
<script src="/packages/docsify/dist/index.js"></script>
```

The classic-script bundle registers `part-frame` fences and upgrades ordinary
Markdown links. It includes the GLB renderer and needs no separate module
import or other partframe script.

````md
```part-frame
src=parts/plate/plate.sc.json solidcraft=/solidcraft/0.58.0/ loading=visible
```

[Plate](parts/plate/plate.sc.json)
[GLB preview](parts/plate/out/default.glb)
[STEP](parts/plate/out/presets/small.step)
[STL](parts/plate/out/presets/small.stl)
[Drawing](parts/plate/out/sheets/sheet-1.pdf)
````

Native designs open a configurator; STEP/STL/3MF/OBJ/IGES open SolidCraft in
view mode; GLB uses `<model-viewer>`; SVG/PDF open drawing documents. Every
embed keeps a download link. Configure it beside `$docsify`:

```js
window.$docsify.partframe = {
  solidcraft: "/solidcraft/0.58.0/",
  loading: "interaction",
};
```

Docsh's `filelist` generator creates these ordinary Markdown links from real
fixture files. Run `./docsh/docsh.sh run` after changing examples.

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
npx partframe update --to 0.58.0
npx partframe bake
npx partframe doctor
```

Updates verify `SHA256SUMS.txt`, stage the web build and CLI, rebake, run a real
editor-embed smoke test, then commit atomically. A checksum or smoke failure
leaves the previous installation live.

## Development

Requirements: Node.js 22 LTS, pnpm 10, `unzip`, and a pinned SolidCraft CLI.

```sh
pnpm install
pnpm build
pnpm test
SOLIDCRAFT_CLI=/path/to/solidcraft-cli pnpm build:parts
node examples/verify-parts.mjs --cli /path/to/solidcraft-cli
node examples/verify-upstream.mjs --cli /path/to/solidcraft-cli
node packages/cli/dist/cli.js update --to 0.58.0
node packages/cli/dist/cli.js doctor
PARTFRAME_CHROMIUM=/path/to/chromium pnpm test:browser
reuse lint
```

The three reference parts cover presets, ranges, allowed values, text,
suppression, driven dimensions, embedded and linked drawings. The upstream
verifier also checks and runs SolidCraft's own example scripts.

## Documentation and releases

- [SDD and requirements](docs/SDD.md)
- [Upstream spike results](docs/spikes.md)
- [Implementation handoff](docs/IMPLEMENTATION.md)
- [Examples](examples/README.md)

Every green push to `main` creates a prerelease with browser bundles, package
archives, and the VSIX. Failed checks publish nothing.

## License

partframe's own code is AGPL-3.0-or-later. SolidCraft and its dependencies
retain their upstream licenses and notices.
