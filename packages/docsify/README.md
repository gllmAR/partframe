# docsify-partframe

One classic script include for Docsify 5. Supports SolidCraft
`>=0.57.0 <0.59.0`.

```html
<script src="/packages/docsify/dist/index.js"></script>
```

The bundle mounts `part-frame` fences and upgrades ordinary Markdown links to
`.sc`, `.sc.json`, `.solidcraft`, `.scprt`, `.scasm`, `.scdwg`, STEP/STP,
STL, 3MF, OBJ, IGES/IGS, GLB, SVG, and PDF. GLB renders directly; drawing
formats open as documents; other CAD files open SolidCraft in view mode.
Download captions remain available.

Set `window.$docsify.partframe = { solidcraft: "/solidcraft/0.58.0/" }` before
loading Docsify. Use docsh `filelist` tags to generate links from actual files.
No module import or second partframe script is required.

License: AGPL-3.0-or-later. Bundled dependencies retain their licenses.
