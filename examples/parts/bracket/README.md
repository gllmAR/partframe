# bracket

An L-bracket: a profile extruded across its width, a filleted outer corner,
two Ø8 mounting holes and an optional gusset. The reference part for a
suppression column, a driven dimension and a drawing stored beside the design.

**Exercises:** a suppression column, a driven dimension, a linked `.scdwg`
drawing, a `parameter_range` rule and two presets.

## Files

| File | What it is |
| --- | --- |
| `bracket.sc.json` | Canonical native SolidCraft JSON design, written by SolidCraft |
| `bracket.scdwg` | Linked drawing, hashed into the baked manifest |
| `build.commands.json` | Optional phase-1 recipe: model, configuration table, rules and views |
| `annotate.commands.json` | Optional phase-2 recipe: dimensions and `drawing.save_file` |

```sh
node examples/parts/build.mjs bracket
```

## Model

| Feature | What it does |
| --- | --- |
| `Profile` (sketch on XZ) | six lines: a 40 × 30 L with 6 mm arms; dimensions bind `arm`, `thickness` and `arm - thickness` |
| `Body` (extrude negative) | the profile extruded by `width` into `Bracket` |
| fillet | R2 on the outer corner `[40, -30, -6]` |
| `Holes` (sketch on XY) | two Ø`hole_d` circles at (25, −15) and (25, −45), cut by `thickness` |
| `Gusset` (sketch on XZ + join extrude) | a 14 × 14 triangular rib across the width, joined to the body |

| Parameter | Default | Comment in the design |
| --- | --- | --- |
| `width` | `60 mm` | Width across the bracket (favourite) |
| `arm` | `40 mm` | Length of the horizontal arm (favourite) |
| `thickness` | `6 mm` | Arm thickness |
| `hole_d` | `8 mm` | Mounting hole diameter |
| `arm_measured` | *(driven)* | Read-only: what the profile actually measures |

### The driven dimension

The profile carries a fourth sketch dimension placed as a reference:

```json
{"command": "sketch.dimension", "params": {
  "entities": ["a.start", "a.end"], "orientation": "horizontal",
  "type": "distance", "driven": true, "name": "arm_measured"}}
```

It constrains nothing, and SolidCraft exposes it as a read-only parameter
(`expression: "(driven)"`, `read_only: true`, `source: "driven"`). The panel
shows it as a live readout, never as a control: `parameters.change` on it is
refused. It is the only way to check that a readout is visibly a readout and
not a disabled field.

## Configuration table

Columns: `param:width`, `param:thickness`, `param:hole_d`, `param:arm`,
`suppress:Gusset`.

| Row | width | Gusset |
| --- | ---: | --- |
| `Default` | 60 mm | on |
| `Plain` | 60 mm | **suppressed** |
| `Gusseted` | 80 mm | on |

The other three parameters keep the design's values in every row. Rule
`width-range` ("Bracket width", condition `always`) restricts `width` to
40–120 mm.

A row that suppresses `Gusset` and one that keeps it both have to rebuild:
the rule validator replays every row when the rule is added, so a row that
would break the timeline fails at build time rather than at the reader's
click.

## The linked drawing

`annotate.commands.json` ends with:

```json
{"command": "drawing.save_file", "params": {"path": "bracket.scdwg"}}
```

That writes the drawing into its own file beside the design and leaves it out
of `bracket.sc.json` from then on — the arrangement the SDD describes for drawings
that should diff and version separately. `drawing.list` on the saved design
returns no in-design drawings; the sheet is reached with
`drawing.open_file`.

The drawing is A3 landscape with a front view (1:1 at 140, 175 mm) and a
right view (1:1 at 140, 70 mm), part number `PF-BRACKET`, and three model
dimensions added by the second phase (`arm`, `thickness`, and one from the
right view).

```sh
solidcraft-cli run - --in examples/parts/bracket/bracket.sc.json <<'EOF'
{"commands": [
  {"command": "drawing.open_file", "params": {"path": "bracket.scdwg"}},
  {"command": "drawing.status", "params": {}},
  {"command": "drawing.export", "params": {"sheet": "Sheet 1", "format": "svg", "path": "/tmp/bracket.svg"}}
]}
EOF
```

`partframe bake` finds the same file by listing `.scdwg` siblings of the
design and opens it with `drawing.open_file`, hashing it into the manifest's
`source.linked` map (R10).

## Checking it

```sh
solidcraft-cli eval examples/parts/bracket/bracket.sc.json
# total.volume_mm3 ≈ 28265.3 with the gusset, ≈ 22385.3 without it

solidcraft-cli run - --in examples/parts/bracket/bracket.sc.json <<'EOF'
{"commands": [
  {"command": "parameters.list", "params": {"filter": "driven"}},
  {"command": "config.table", "params": {}},
  {"command": "config.activate", "params": {"row": "Plain"}}
]}
EOF
```

The reason `build.mjs` resolves view ids for this part: the drawing's views
are created inside the same build, and SolidCraft assigns their ids at
creation, so `annotate.commands.json` can only name them through a placeholder.

## Licence

partframe's own (AGPL-3.0-or-later). The profile and hole positions follow
SolidCraft's own bracket example, copied unchanged to
[`../../upstream/bracket.json`](../../upstream/bracket.json)
(MIT OR Apache-2.0).
