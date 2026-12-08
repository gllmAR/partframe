# docsify example

The same design and the same self-hosted SolidCraft build as the plain page,
reached from a fence instead of a hand-written element. The configured state
stays in the URL fragment, so this page and `index.html` can be open side by
side without sharing state.

```part-frame
src=../parts/plate/plate.sc.json solidcraft=../site/solidcraft/0.58.0/ baked=../parts/plate/out/ preset="Small" params="length width bore_d" loading=visible
```

A fence carries exactly the attributes of `<part-frame>`: `src`,
`solidcraft`, `baked`, `preset`, `params`, `loading`, `mode` and `id`. Values
containing spaces keep their quotes (`preset="VESA 100"`); everything else can
be bare. Per element and per fence the defaults are the same as the element's:
`solidcraft=/solidcraft/`, `loading=visible`, `mode=configure`, `id=part`.

## Ordinary Markdown links

- [Native plate design](../parts/plate/plate.sc.json)
- [Baked plate GLB](../parts/plate/out/default.glb)
- [Baked Small STEP](../parts/plate/out/presets/small.step)
- [Baked Small STL](../parts/plate/out/presets/small.stl)
- [Plate drawing SVG](../parts/plate/out/sheets/sheet-1.svg)
- [Plate drawing PDF](../parts/plate/out/sheets/sheet-1.pdf)

This page is what the WP8 browser test loads: it asserts that the fence mounts
one element per code block, that the element ends up holding the same design as
`index.html`, and that the fragment written by one page is applied on load by
the other.
