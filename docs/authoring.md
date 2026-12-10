# Authoring a part for partframe

A partframe page shows what its SolidCraft design declares: no partframe
metadata, no side file, no schema of ours. This guide is the authoring
convention the reference parts follow, so a design gets a useful panel, a
readable URL and complete baked outputs on the first build.

Everything here is done in SolidCraft — the desktop app, the browser editor, a
command script, or MCP. partframe never edits a design (SDD R2, R3).

## 1. Parameters: the panel's controls

| Want | Do this in SolidCraft |
| --- | --- |
| A control | Add a user parameter with a comment; the comment becomes its tooltip |
| Closed-up control set | Put the parameter in a configuration column (`config.configure {params: […]}`) |
| Favourites | `parameters.add {favorite: true}` — used only when there are no configuration columns |
| A live readout | A sketch dimension with `driven: true` and a `name` (or `parameters.name_driven`) |
| Free text | `parameters.add {unit: "text", expression: "M4"}` |
| Units | Leave the parameter in its own unit; the panel prints SolidCraft's syntax (`32 mm`, `1 in`, `2,5 mm`) |

```json
{"command": "parameters.add", "params": {"name": "thickness", "expression": "6 mm", "comment": "Arm thickness"}},
{"command": "parameters.add", "params": {"name": "thread", "expression": "M4", "unit": "text", "comment": "Screw this part fits"}},
{"command": "sketch.dimension", "params": {"entities": ["a.start", "a.end"], "driven": true, "name": "arm_measured"}}
```

Three rules of thumb:

- **Every value that drives geometry must be a parameter.** A literal `6` in
  `solid.extrude` cannot be configured, ranged or preset.
- **Name for the reader.** `length`, `bore_d`, `thickness` read well in a URL
  (`#plate.length=120%20mm`); `d1` and `d2` do not, so rename model parameters
  that a page will expose.
- **A feature and its sketch cannot share a name.** `sketch.create {name:
  "Gusset"}` followed by an extrude named `Gusset` makes the timeline fail to
  rebuild, and the row that suppresses it fails validation. Name the sketch
  `GussetSketch`.

The panel derives its controls in this order: configuration columns, else
favourites, else all user parameters. A page can narrow that set with `params`,
never widen it.

## 2. Configuration columns: presets and switches

```json
{"command": "config.configure", "params": {"params": ["width", "arm"], "features": ["Gusset"]}},
{"command": "config.row", "params": {"name": "Plain", "values": {"param:width": "60 mm", "suppress:Gusset": true}, "reply": "short"}},
{"command": "config.row", "params": {"name": "Gusseted", "values": {"param:width": "80 mm", "suppress:Gusset": false}, "reply": "short"}}
```

- **Parameter columns** become number fields (and sliders when a range rule
  exists); their key is `param:<name>`.
- **Suppression columns** (`features`, or `joints`/`folders`) become switches;
  their key is `suppress:<FeatureName>`.
- **Rows** become the preset menu. Name them for the buyer (`M4`, `Plain`,
  `Large`), not for the model (`Row 3`). A row whose values a reader has changed
  is marked "modified" and offers one click back to it (`Reset to <row>`).
- A row is validated when it is created: a row that would not rebuild — a
  missing sketch, an impossible value — is refused instead of saved broken.
- Material and appearance columns exist in SolidCraft (`materials`,
  `appearances`); the panel currently renders parameters, suppression, choices,
  readouts and presets. Do not rely on styles for a control.

## 3. Rules: ranges and allowed values

Rules are ordered, typed, and evaluated on activation and preview. The panel
takes slider bounds and dropdown choices from them.

```json
{"command": "config.rule", "params": {"rule": {"id": "length-range", "name": "Stock length", "condition": {"type": "always"},
  "effect": {"type": "parameter_range", "parameter": "length", "minimum": "60 mm", "maximum": "150 mm"}}}},
{"command": "config.rule", "params": {"rule": {"id": "bore-choices", "name": "Clearance bores", "condition": {"type": "always"},
  "effect": {"type": "allow_parameter_values", "parameter": "bore_d", "expressions": ["3.4 mm", "4.5 mm", "5.5 mm"]}}}}
```

- **Ranges are inclusive** on both ends, and a value outside one is refused
  before SolidCraft rebuilds.
- **Allowed values compare numbers with units**, so `1 cm` equals `10 mm`.
  They cannot target a **text** parameter: the rule validator only resolves
  numeric design parameters, and a text target fails with `rule … references
  missing parameter`. A text column is a text field, not a dropdown.
- **Conditions** can be `always`, `all`/`any`/`not`, `parameter` comparisons
  (`eq ne lt le gt ge`) and suppression state. Effects can drive a parameter
  (`drive_parameter`), drive suppression (`drive_suppression`, by feature id),
  restrict a range or list allowed values.
- **Order matters.** Rules run in list order; a later drive sees an earlier
  one. Restrictions from every matched rule apply to the final value.
- Renaming a parameter rewrites rule targets and expressions; deleting a
  parameter that a rule mentions is refused until the rule goes.

Keep a design's rules independent of row names: a rule that reads `preset =
"Large"` cannot exist, because rows are not parameters.

## 4. Drawings

Bake exports every sheet SolidCraft reports; the authoring decisions are where
the drawing lives and what the title block says.

| Choice | Effect on partframe |
| --- | --- |
| Drawing inside the design | `drawing.list` finds it; the design is one file to manage |
| Drawing saved beside it (`drawing.save_file`, `.scdwg`) | Treated as a linked drawing: its bytes are hashed into the manifest and, if they change, the baked sheet is refused until rebaked |
| Title-block cells from design properties | `drawing.properties.set` fills part number, description, material, finish |
| A sheet with empty component cells | Normal for a part without a material assignment or component name; not a drawing error |

Two views and the model's own dimensions are enough for a readable sheet:
`drawing.create`, `drawing.view.base` per direction, then
`drawing.dimension.from_model {view: <id>}`. A view's id is assigned when it is
created, so annotate in a second pass (see
[`examples/parts/README.md`](../examples/parts/README.md)).

## 5. Bake and publish

```sh
npx partframe bake examples/parts/plate/plate.sc.json   # writes out/ beside it
npx partframe doctor                                    # versions, drift, stale assets
```

The baked folder holds `manifest.json` plus each preset's GLB/STEP/STL/3MF and
each sheet's SVG/PDF. The manifest records the SHA-256 of the design and of every
linked drawing: a page shows a preview only while those hashes still match, so
the design and its previews cannot drift apart (R10). Baked assets are output —
never edit them, and never treat them as a source.

Check the panel's input before publishing; these two replies are exactly what
the element consumes:

```sh
solidcraft-cli run - --in part.sc.json <<'EOF'
{"commands": [
  {"command": "parameters.list", "params": {}},
  {"command": "config.table", "params": {}},
  {"command": "config.rules", "params": {}}
]}
EOF
```

## 6. Put it on a page

Both a fence and an ordinary link mount the same element; neither needs a path
to the web build or to the baked folder (see [Documentation](README.md)).

````markdown
```part-frame
src=examples/parts/plate/plate.sc.json preset="Small" params="length width thickness bore_d" chrome=minimal
```

[Plate](examples/parts/plate/plate.sc.json)
````

| Attribute | Use it when |
| --- | --- |
| `preset` | A page should open on one configuration row |
| `params` | A page should show three controls, not ten |
| `mode` | `view` for an embedded picture; `configure` for a configurator |
| `chrome` | `folded` or `minimal` to give the view the ribbon's room |
| `loading` | `interaction` on pages with many parts; `visible` (default) otherwise |

A page never has to encode a design's parameter names: the design is the
contract. When a design changes, the page follows without an edit — and if it
should not, that is what `preset` and `params` are for.

## Checklist

- [ ] Every geometry-driving value is a parameter, with a comment a stranger can read.
- [ ] Configuration columns cover the controls; rows are named for the buyer.
- [ ] A range rule bounds each continuous parameter; an allowed-values rule lists each discrete one.
- [ ] One driven dimension exposes a measurement the panel shows as a readout.
- [ ] No sketch shares a name with the feature it builds.
- [ ] Every configuration row rebuilds (`config.activate` per row, no errors).
- [ ] A drawing exists, with views and model dimensions, and the title block names the part.
- [ ] `partframe bake` writes presets, sheets and a manifest whose hashes match the sources.
- [ ] `partframe doctor` reports no drift, and the page's fence carries only `src` plus what the page narrows.
