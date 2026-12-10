# @partframe/element

The `<part-frame>` configurator, bundled with its GLB preview renderer.
Supports SolidCraft `>=0.57.0 <0.60.0`.

```html
<script type="module" src="packages/element/dist/index.js"></script>
<part-frame src="examples/parts/plate/plate.sc.json" params="length width"></part-frame>
```

No paths to configure: `partframe update` writes `partframe.web.json` beside
the page, and the element reads the installed build from it; a design's baked
assets are found in its own `out/` (`bakedDir`). The `solidcraft` and `baked`
attributes still override both for a one-off page. Falls back to
`solidcraft/` beside the page when no manifest is served.

Opening a design ends with `view.fit`, so the part is framed whatever camera
the editor saved. The baked preview is the viewer until SolidCraft opens: it orbits and zooms with
the pointer or the keyboard (focus the stage; arrows orbit, `+`/`-` zoom, Home
resets), and a small chip in the corner (`Open in SolidCraft`, or a spinner
while it loads, `Retry SolidCraft` after a failure) is the only overlay. The
ribbon is folded by default (`chrome="folded"`, and `minimal` in `view` mode,
which also hides the Browser, History bar and navigation bar); `chrome="full"`
brings the whole ribbon back. The embed cannot remove the ribbon itself. Supports `visible`, `eager`, and `interaction` loading; namespaced URL state;
presets and coalesced parameter edits; hash-checked previews; native JSON
Commit; and `pf-ready`, `pf-change`, `pf-error`, and `pf-commit` events.
Live export bytes require upstream #15274; baked downloads work directly.

The shell follows the page: `--pf-bg`, `--pf-ink`, `--pf-accent` (focus rings),
`--pf-error` and `--pf-radius` are read from the embedding page, with light and
dark defaults.

License: AGPL-3.0-or-later. `<model-viewer>` retains its upstream license.
