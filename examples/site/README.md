# Sample site

Two static pages that between them mount the same reference parts through the
element and through a docsify fence. They are what the browser tests load (R5,
R6, R10); nothing here is built or bundled by partframe.

| File | What it is |
| --- | --- |
| `index.html` | Plain page: two `<part-frame>` elements, `loading="eager"` and `loading="interaction"`, both writing shareable state to the URL fragment |
| `docsify.html` | docsify page (options, no theme of its own) |
| `docsify-page.md` | The fence the docsify page renders |

## What the page asks for

| Element | Design | Preset | Narrowed to | Loading |
| --- | --- | --- | --- | --- |
| `#plate` | `../parts/plate/plate.sc.json` | `Large` | `length width thickness bore_d` | `eager` |
| `#bracket` | `../parts/bracket/bracket.sc.json` | `Gusseted` | `width arm` | `interaction` |

Neither declares a web build or a baked folder: `partframe update` writes
`partframe.web.json` beside the site, and the element resolves
`solidcraft/0.58.0/` and each design's `out/` from it. The plate carries its
drawing inside the design; the
bracket's is a linked `bracket.scdwg`, which is why the bracket element also
proves that a `.scdwg` sibling is hashed into the baked manifest. The docsify
page also exercises ordinary Markdown links to native designs, GLB, STEP, STL,
SVG and PDF through one classic script include.

## Prerequisites

Three things have to be true before the pages do anything; each is a separate
step, and the pages say so in the event log when one is missing.

1. **Build the workspace** — `pnpm install && pnpm build`. The pages load
   `../../packages/element/dist/index.js` and, for docsify,
   `../../packages/docsify/dist/index.js`.
2. **Build the parts** — `node examples/parts/build.mjs`. Without a design the
   element has nothing to open.
3. **Run `node packages/cli/dist/cli.js update --to 0.58.0`** — it verifies,
   installs and bakes, and writes the two `partframe.web.json` records (project
   root and `examples/site/`) that tell every page where the web build is. The
   editor embed only works same-origin, so the unmodified
   `solidcraft-web-<version>.zip` is unpacked into the site, never fetched from
   a CDN. By hand, without the manifest and the bake:

   ```sh
   mkdir -p examples/site/solidcraft
   unzip solidcraft-web-0.58.0.zip -d examples/site/solidcraft/0.58.0
   ```

Baked previews and downloads come from the bake step, which writes `out/` beside
each design. Without them the element still works: it shows a neutral
placeholder while SolidCraft boots instead of a hash-checked preview.

## Serve it

Serve the **repository root**, not this folder: the element, the designs and
the SolidCraft build all live at paths above it, and the embed needs all of
them on one origin.

```sh
python3 -m http.server 8080      # then open http://localhost:8080/examples/site/
```

`file://` will not work at all — the element fetches the design and the web
build.

## What a test asserts

- the element upgrades and `pf-ready` fires with `{name, revision, solidcraft}`;
- the eager element has a SolidCraft frame before it is scrolled into view, and
  the interaction element waits for a click;
- a slider or preset change emits `pf-change`, updates the fragment
  (`#plate.length=120%20mm`), and survives a reload;
- two elements on one page keep separate namespaces in the same fragment;
- a baked preview is shown only while the manifest's `source.sha256` matches
  the design's current bytes: change the design and reload, and the preview is
  skipped (R10);
- `pf-commit` returns the exported text and leaves the file on disk unchanged
  until the host writes it (R6).

## Licence

partframe's own, AGPL-3.0-or-later. The SolidCraft build installed at
`solidcraft/` is upstream's, MIT OR Apache-2.0, copied byte-for-byte, and is
gitignored.
