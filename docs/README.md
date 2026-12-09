# Documentation

The normative documents and the results behind them:

| Document | Holds |
| --- | --- |
| [SDD](SDD.md) | Requirements R1–R10, interfaces, work packages, risks |
| [Implementation handoff](IMPLEMENTATION.md) | Verified state, upstream contracts that gate v1, remaining work in order |
| [Upstream spikes](spikes.md) | S1–S6 results on the released SolidCraft builds, recorded measurements |
| [Authoring a part](authoring.md) | The convention behind the panel: parameters, configuration columns, range and allowed-values rules, drawings, baked outputs |
| [CI on GitHub](ci.md) | The workflows, the reusable bake workflow and action, and the scheduled update pull request |

This page also runs live configurators, because the documentation site loads
`docsify-partframe`: the same `<part-frame>` element and the same self-hosted
SolidCraft build as the [sample site](/examples/site/), reached from a fence.

## A live configurator

A code fence tagged `part-frame` mounts one element. Nothing else is needed —
the plugin is one classic `<script>` include in the site's `index.html`:

````markdown
```part-frame
src=examples/parts/plate/plate.sc.json preset="Small" params="length width thickness bore_d" id=docs-plate
```
````

```part-frame
src=examples/parts/plate/plate.sc.json preset="Small" params="length width thickness bore_d" id=docs-plate
```

That fence is the whole configuration: `partframe update` wrote
`partframe.web.json` beside this site, and the element found the installed
SolidCraft build and each design's baked folder from it. No page declares a
path, a version or a folder, so the docs, the [sample site](/examples/site/)
and the packaged examples all behave the same way.

The plate carries a length range rule (60–150 mm) and two presets, `Small` and
`Large`. Move a slider: SolidCraft rebuilds its own body, the panel checks the
new value against the rule before it is sent, and the configured state lands in
this page's URL. `params` narrows the panel to four controls; `preset` starts on
one row.

Until SolidCraft opens, the baked preview is the viewer: drag to orbit, scroll
or pinch to zoom, or focus the stage and use the arrow keys (`+`/`-` zoom, Home
resets); the small chip in the corner opens the editor. The ribbon
starts folded — `chrome` defaults to `folded`, and a `mode="view"` element
starts with `minimal` (tabs only, no Browser or History) — so a page shows the
model, not a toolbar.

Loading is on visibility (`loading="visible"`) so the 95 MB web build is fetched
only when the part scrolls into view. `loading="interaction"` waits for a click
instead, which is what a page with many parts should use:

```part-frame
src=examples/parts/standoff/standoff.sc.json preset="M4" loading=interaction id=docs-standoff
```

The standoff has an allowed-values rule on `bore_d`, so its control is a
dropdown: `3.4 mm`, `4.5 mm`, `5.5 mm`. A value outside that list is refused
rather than rebuilt. `mode="view"` drops the panel and leaves the viewport:

```part-frame
src=examples/parts/bracket/bracket.sc.json mode=view loading=interaction chrome=minimal id=docs-bracket
```

## Fence attributes

A fence carries the element's own attributes; the plugin allow-lists them and
drops anything else.

| Attribute | Values | Default |
| --- | --- | --- |
| `src` | URL of the design (required — a fence without it fails loudly) | — |
| `solidcraft` | URL of the self-hosted web build | the site manifest's build, else `solidcraft/` |
| `baked` | URL of the baked folder | the design's own `out/` (the manifest's `bakedDir`) |
| `preset` | Configuration row name | the design's active row |
| `params` | Space-separated parameter names to show | all exposed parameters |
| `loading` | `visible`, `eager`, `interaction` | `visible` |
| `mode` | `configure`, `view` | `configure` |
| `chrome` | `full`, `folded`, `minimal` | `folded`, and `minimal` in `view` mode |
| `id` | Namespace for URL state | `part` |

Quote values containing spaces (`preset="VESA 100"`, `params="length width"`);
everything else can be bare.

**Paths are resolved against the site root, not the page.** docsify's hash
router keeps the document base at `index.html`, so `src=examples/parts/plate/plate.sc.json`
means the same thing on every page. The web build must be same-origin: the
editor embed does not work across origins, which is why the site hosts its own
copy rather than pointing at a CDN. That is the one thing a site cannot leave
to defaults — and it is why `partframe update` writes the manifest for it.

**The fragment carries both the route and the state.** On a routed page the
element writes `#/docs/?docs-plate.row=Small&docs-plate.length=70%20mm`,
keeping docsify's path in front of its own namespaced parameters. The `id`
attribute is what namespaces them, so several configurators on one page never
collide, and a shared or reloaded URL restores them all.

## Giving the model the screen

SolidCraft cannot remove its ribbon. `?embed=editor` keeps it on purpose (the
release's own shell test is named *embed_editor_keeps_the_ribbon*), the launch
parser accepts only `open` and `embed`, and no release to date has a
`ribbon_hidden` preference or a `view.ribbon` command. The bracket above shows
what is left to take: its `chrome="minimal"` folds the ribbon to its tab row —
117 px becomes 31 px, and a tab click opens its panels over the view without
moving anything below — then hides the Browser, the History bar and the
navigation bar.

````markdown
```part-frame
src=examples/parts/bracket/bracket.sc.json mode=view loading=interaction chrome=minimal
```
````

A site can set the same choice for upgraded links, without touching a fence:
`window.$docsify.partframe = { chrome: "minimal" }` (beside `solidcraft`,
`loading` and `baked`, all optional).

`chrome="folded"` runs `view.ribbon_tabs_only`; `chrome="minimal"` also runs
`view.browser`, `view.timeline` and `view.navigation_bar` with `visible: false`.
Both run once the design is open, use only registered SolidCraft commands, and
are cosmetic: a release without one of them still opens the part. For a page
that must be pure viewing, SolidCraft's read-only embed (`?embed&open=<url>`)
has no ribbon at all — only a 26 px header — but it is a different mode from the
editing embed this element drives.

## Ordinary Markdown links

Links to designs, models and drawings are upgraded in place, so a page can
offer the same part as a download without writing a fence. No options are
needed: a linked design resolves the same build and baked folder as a fence,
and mounts on interaction so a page full of links does not boot SolidCraft
until a reader asks for it.

| Link | Becomes |
| --- | --- |
| `plate.sc.json`, `bracket.scdwg` | a `<part-frame>` (`configure` for a design, `view` for a drawing) |
| `default.glb` | a `<model-viewer>` |
| `sheet-1.svg`, `sheet-1.pdf` | an `<object>` with a download link |
| `preset.step`, `preset.stl`, `preset.3mf` | a `<part-frame mode="view">` |

- [Plate design](examples/parts/plate/plate.sc.json)
- [Plate GLB](examples/parts/plate/out/default.glb)
- [Small preset STEP](examples/parts/plate/out/presets/small.step)
- [Small preset 3MF](examples/parts/plate/out/presets/small.3mf)
- [Sheet SVG](examples/parts/plate/out/sheets/sheet-1.svg)
- [Sheet PDF](examples/parts/plate/out/sheets/sheet-1.pdf)

## What the page needs to work

1. the plugin bundled at `packages/docsify/dist/index.js` (`pnpm build`), which
   also bundles the element and its panel;
2. a design under `examples/parts/` (`pnpm build:parts`);
3. `partframe.web.json`, the self-hosted web build and the baked folders —
   all written by `npx partframe update --to 0.59.0` (or the CI steps in
   `.github/workflows/pages.yml`). Without the manifest the element falls back
   to `solidcraft/` beside the page, and to each design's `out/`.

Missing 1 leaves the fences as literal markup; missing 2 or 3 leaves the
element's placeholder, or its "Load SolidCraft" button, in place. Neither is
silent: the element emits `pf-error` with a code and a message.

## Testing it

`packages/element/test/browser/docs.spec.ts` loads `/#/docs/` from the
repository-root server and asserts that this page mounts three configurators
with the attributes above, that the plate opens on its preset, and that the
fragment keeps `/docs/` in front of the state — reloading the captured URL
renders this page again instead of a docsify 404.

```sh
pnpm exec playwright install chromium            # once
pnpm --filter @partframe/element exec playwright test docs.spec
```

The browser matrix runs in CI (`.github/workflows/release.yml`) after
`partframe update` has installed the pinned SolidCraft build, in Chromium and,
with `PF_FIREFOX=1`, in Firefox.
