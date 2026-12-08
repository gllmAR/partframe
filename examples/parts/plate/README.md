# plate

A 100 × 80 × 12 mm plate with two Ø10 bores and a dimensioned drawing. The
simplest reference part: one sketch, one extrude, two holes, a configuration
table and a sheet.

**Exercises:** two presets, a `parameter_range` rule, a suppression column,
and a drawing with dimensions.

## Files

| File | What it is |
| --- | --- |
| `plate.sc.json` | Canonical native SolidCraft JSON design, written by SolidCraft |
| `build.commands.json` | Optional phase-1 recipe: parameters, sketch, features, configuration table, rules and views |
| `annotate.commands.json` | Optional phase-2 recipe: model dimensions on the top view (`{{view:top}}` resolved by the driver) |

```sh
node examples/parts/build.mjs plate
```

## Model

The profile is drawn as a 100 × 80 rectangle on XY and constrained by two
sketch dimensions bound to `length` and `width`, so the rectangle follows the
parameters instead of the other way round. `Stock` extrudes it by
`thickness` into the body `Plate`; `Bore1` and `Bore2` drill `bore_d` through
the top face. Bores are `solid.hole` features, not sketch circles, which is
what makes them suppressive per configuration row.

| Parameter | Default | Comment in the design |
| --- | --- | --- |
| `length` | `100 mm` | Overall length (favourite) |
| `width` | `80 mm` | Overall width (favourite) |
| `thickness` | `12 mm` | Plate thickness |
| `bore_d` | `10 mm` | Bore diameter |

## Configuration table

Columns: `param:length`, `param:width`, `param:thickness`, `param:bore_d`,
`suppress:Bore2`.

| Row | length | width | thickness | bore_d | Bore2 |
| --- | ---: | ---: | ---: | ---: | --- |
| `Default` | 100 mm | 80 mm | 12 mm | 10 mm | on |
| `Small` | 70 mm | 60 mm | 8 mm | 8 mm | **suppressed** |
| `Large` | 130 mm | 100 mm | 16 mm | 12 mm | on |

Rules, in order:

1. `length-range` — "Stock length", condition `always`, effect
   `parameter_range` on `length` from `60 mm` to `150 mm` (endpoints
   included). A panel slider gets its bounds from this rule and refuses
   anything outside it.

`Small` is the row to use when testing a suppression switch: the panel shows
one switch for `Bore2`, already off, and flipping it rebuilds.

## Drawing

One drawing named `plate`, inside the design (not a linked `.scdwg`), ISO A3
landscape, sheet `Sheet 1`:

- top view, 1:2, centred at (140, 175) mm on paper;
- front view, 1:2, centred at (140, 70) mm;
- model dimensions brought onto the **top** view by `annotate.commands.json`:
  `length`, `width` and both bore diameters (four dimensions in total);
- design properties set for the title block: part number `PF-PLATE`,
  description, material `6061-T6`, finish `Anodised`.

The title block still reports empty cells for values that belong to a
component (mass, physical material, component name): a reference part has no
assembly or material assignment, and a missing cell is not a drawing error.

## Checking it

```sh
solidcraft-cli eval examples/parts/plate/plate.sc.json
# total.volume_mm3 ≈ 94115.0 at Default (100 × 80 × 12 minus two Ø10 bores)

solidcraft-cli run - --in examples/parts/plate/plate.sc.json <<'EOF'
{"commands": [
  {"command": "drawing.open", "params": {"drawing": "plate"}},
  {"command": "drawing.status", "params": {}},
  {"command": "drawing.export", "params": {"sheet": "Sheet 1", "format": "svg"}}
]}
EOF
```

`drawing.status` lists two base views and four `ok` dimensions;
`drawing.export` writes the sheet with those dimensions drawn. The views
report `out_of_date` until something redraws them: the first export (or
`partframe bake`) does that, and a baked sheet is always drawn after the
dimensions were added, never before.

## Licence

partframe's own (AGPL-3.0-or-later). The geometry follows SolidCraft's
acceptance case 84, copied unchanged to
[`../../upstream/drawing_m2.json`](../../upstream/drawing_m2.json)
(MIT OR Apache-2.0) — that upstream script drives the same plate with two
bores, and the drawing suite in the SolidCraft repository is built on it.
