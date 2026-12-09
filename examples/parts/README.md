# Reference parts

`plate`, `standoff`, and `bracket` exercise every parameter and drawing feature
partframe exposes. Their canonical designs are native, UI-openable
**`<part>.sc.json`** files written by SolidCraft itself. Optional command
recipes make the fixtures reproducible; they are not a second design format.

```text
parts/
  build.mjs                 # reproducible fixture driver
  plate/
    plate.sc.json           # canonical native design
    build.commands.json     # model/configuration/drawing recipe
    annotate.commands.json  # generated-view-id annotation recipe
  standoff/
    standoff.sc.json
    build.commands.json
  bracket/
    bracket.sc.json         # canonical native design
    bracket.scdwg           # linked drawing, hashed by partframe bake
    build.commands.json
    annotate.commands.json
```

## Build and verify

Requirements: a local `solidcraft-cli` (the fixtures are pinned to 0.58.x).

```sh
SOLIDCRAFT_CLI=/path/to/solidcraft-cli node examples/parts/build.mjs
SOLIDCRAFT_CLI=/path/to/solidcraft-cli node examples/parts/build.mjs plate
node examples/verify-parts.mjs --cli /path/to/solidcraft-cli
node examples/verify-upstream.mjs --cli /path/to/solidcraft-cli
```

The driver prints the CLI version, runs each recipe, and measures the result.
It never writes design JSON itself. `verify-parts.mjs` performs a native
read/save/reopen round trip and compares parameters, configurations, rules,
and geometry measurements (apart from rebuild timings).
`verify-upstream.mjs` independently checks and runs SolidCraft's own examples.

## Two recipe phases

SolidCraft generates opaque drawing and view IDs at creation time. The first
recipe therefore creates the model, configuration table, rules, drawing, and
views. The optional annotation recipe contains placeholders such as
`{{view:top}}`; `build.mjs` resolves those to real IDs using `drawing.status`
and `drawing.view.inspect`, then runs `drawing.dimension.*` and
`drawing.save_file` commands. No generated ID is hard-coded.

After an intentional regeneration, `.sc.json` is again the canonical file.
Subsequent editing happens in SolidCraft or through MCP/commands against that
file; do not independently hand-edit both the design and its old recipe.

## Coverage

| Part | Presets | Rules | Other contracts | Drawing |
| --- | --- | --- | --- | --- |
| `plate` | Small, Large | length range | second-bore suppression | embedded, two views, four dimensions |
| `standoff` | M3, M4, M5 | allowed bores and height range | `thread` text parameter | — |
| `bracket` | Plain, Gusseted | width range | gusset suppression, `arm_measured` driven readout | linked `.scdwg`, three dimensions |

Default volumes on SolidCraft 0.59.0 are 94,115.0 mm³, 687.2 mm³, and
28,265.3 mm³ respectively. Compare those values, not screenshots, when
checking regressions.

## License and provenance

The recipes and driver are AGPL-3.0-or-later. The plate follows SolidCraft's
acceptance case 84 and the bracket follows SolidCraft's bracket example;
unchanged upstream copies and hashes are in [`../upstream/`](../upstream/).
