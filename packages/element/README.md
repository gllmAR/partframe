# @partframe/element

The `<part-frame>` configurator, bundled with its GLB preview renderer.
Supports SolidCraft `>=0.57.0 <0.59.0`.

```html
<script type="module" src="/packages/element/dist/index.js"></script>
<part-frame
  src="/parts/plate/plate.sc.json"
  solidcraft="/solidcraft/0.58.0/"
  baked="/parts/plate/out/"
  loading="visible"
  params="length width">
</part-frame>
```

Supports `visible`, `eager`, and `interaction` loading; namespaced URL state;
presets and coalesced parameter edits; hash-checked previews; native JSON
Commit; and `pf-ready`, `pf-change`, `pf-error`, and `pf-commit` events.
Live export bytes require upstream #15274; baked downloads work directly.

License: AGPL-3.0-or-later. `<model-viewer>` retains its upstream license.
