# docsify-partframe

One classic script include for Docsify 5. Supports SolidCraft
`>=0.57.0 <0.59.0`.

```html
<script src="packages/docsify/dist/index.js"></script>
```

The bundle mounts `part-frame` fences and upgrades ordinary Markdown links to
`.sc`, `.sc.json`, `.solidcraft`, `.scprt`, `.scasm`, `.scdwg`, STEP/STP,
STL, 3MF, OBJ, IGES/IGS, GLB, SVG, and PDF. GLB renders directly; drawing
formats open as documents; other CAD files open SolidCraft in view mode.
Download captions remain available.

That is the whole setup. Fences and links resolve the site's installed build
from `partframe.web.json` (written by `partframe update`) and each design's
baked folder from its own `out/`; no `$docsify.partframe` options are needed.
The options exist for a one-off page (`{ solidcraft, loading, chrome, baked }`):
`chrome` is `full`, `folded` or `minimal` for link-mounted elements, `baked` maps
a link to its baked folder. `window.$docsify.partframe` is left unset on the
documentation site itself.
Use docsh `filelist` tags to generate links from actual files. No module
import or second partframe script is required.

License: AGPL-3.0-or-later. Bundled dependencies retain their licenses.
