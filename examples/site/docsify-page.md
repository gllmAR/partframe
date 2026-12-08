# docsify example

The same design and the same self-hosted SolidCraft build as the plain page,
reached from a fence instead of a hand-written element. The configured state
stays in the URL fragment, so this page and `index.html` can be open side by
side without sharing state.

```part-frame
src=../parts/plate/plate.sc.json preset="Small" params="length width bore_d" loading=visible
```

A fence carries exactly the attributes of `<part-frame>`: `src`,
`solidcraft`, `baked`, `preset`, `params`, `loading`, `mode`, `chrome` and `id`.
Values containing spaces keep their quotes (`preset="VESA 100"`); everything
else can be bare. The defaults are the element's: the web build from the site's
`partframe.web.json` (else `solidcraft/` beside the page), previews from the
design's own `out/`, `loading=visible`, `mode=configure`, `id=part`.

## Ordinary Markdown links

- [Native plate design](../parts/plate/plate.sc.json)
- [Baked plate GLB](../parts/plate/out/default.glb)
- [Baked Small STEP](../parts/plate/out/presets/small.step)
- [Baked Small STL](../parts/plate/out/presets/small.stl)
- [Baked Small 3MF](../parts/plate/out/presets/small.3mf)
- [Plate drawing SVG](../parts/plate/out/sheets/sheet-1.svg)
- [Plate drawing PDF](../parts/plate/out/sheets/sheet-1.pdf)

`solidcraft` and `baked` are left out on purpose: the element reads the build
from the site's `partframe.web.json` and the previews from the design's own
`out/`. Falling back needs no configuration either (`solidcraft/` beside the
page).

This page is what the WP8 browser test loads: it asserts that the fence mounts
one element per code block, that the element ends up holding the same design as
`index.html`, and that the fragment written by one page is applied on load by
the other.
