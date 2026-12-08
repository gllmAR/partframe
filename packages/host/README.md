# @partframe/host

Same-origin lifecycle for the unmodified SolidCraft editor build. Supports
SolidCraft `>=0.57.0 <0.59.0`.

```ts
import { mountFrame } from "@partframe/host";
const frame = mountFrame(container, {
  src: "/parts/plate/plate.sc.json",
  solidcraftBase: "/solidcraft/0.58.0/",
});
await frame.open();
await frame.execute("parameters.change", { name: "length", expression: "110 mm" });
const exported = await frame.exportDesign();
await frame.markSaved(exported.revision);
frame.dispose();
```

The host enforces origin allow-lists and the 16 MiB cap, and checks commands
against the pinned release's registry. `mountFrame` takes the web build
explicitly; higher layers resolve it from the site manifest the CLI writes —
`WEB_MANIFEST_NAME`, `parseWebManifest`, `DEFAULT_SOLIDCRAFT_DIR` and
`DEFAULT_BAKED_DIR` are exported for that. Live export bytes require upstream
[#15274](https://github.com/tangency-labs/solidcraft/issues/15274).

License: AGPL-3.0-or-later.
