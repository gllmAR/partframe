# standoff

A round standoff with a clearance bore: one circle, one extrude, one hole.
The smallest reference part, and the one that carries the two rule kinds the
panel needs besides a range.

**Exercises:** an allowed-values rule, a `parameter_range` rule, and a text
parameter.

## Files

| File | What it is |
| --- | --- |
| `standoff.sc.json` | Canonical native SolidCraft JSON design, written by SolidCraft |
| `build.commands.json` | Optional recipe: parameters, sketch, extrude, hole, configuration table and rules |

There is no `annotate.commands.json`: the part has no drawing, because a standoff's
useful output is the mass and the bore, not a sheet. Sheet coverage comes
from `plate` and `bracket`.

```sh
node examples/parts/build.mjs standoff
```

## Model

A circle on XY whose diameter is `outer_d`, extruded by `height` into
`Standoff`, then drilled through by a `solid.hole` of `bore_d` from the top
face (`position` z is the `height` expression, so the hole always starts on
the top face).

| Parameter | Default | Unit | Comment in the design |
| --- | --- | --- | --- |
| `height` | `20 mm` | mm | Overall height (favourite) |
| `outer_d` | `8 mm` | mm | Outside diameter |
| `bore_d` | `4.5 mm` | mm | Clearance bore for the screw |
| `thread` | `M4` | **text** | Thread this standoff fits (label only) |

`thread` is a text parameter: `parameters.add` with `unit: "text"` and the
text as its expression. It has no effect on geometry — it names the screw the
row is for, and it is what the panel renders as a text field. A text
parameter also exercises the panel's display path: SolidCraft reports it with
unit `text`, no numeric value, and `parameters.change` accepts text without
quoting.

## Configuration table

Columns: `param:height`, `param:outer_d`, `param:bore_d`, `param:thread`.

| Row | height | outer_d | bore_d | thread |
| --- | ---: | ---: | ---: | --- |
| `Default` | 20 mm | 8 mm | 4.5 mm | M4 |
| `M3` | 15 mm | 6 mm | 3.4 mm | M3 |
| `M4` | 20 mm | 8 mm | 4.5 mm | M4 |
| `M5` | 25 mm | 10 mm | 5.5 mm | M5 |

Rules, in order:

1. `bore-choices` — "Clearance bores", condition `always`, effect
   `allow_parameter_values` on `bore_d` with `3.4 mm`, `4.5 mm` and `5.5 mm`.
   The panel offers a dropdown from this rule, and a row outside the list is
   refused rather than rebuilt.
2. `height-range` — "Standoff height", condition `always`, effect
   `parameter_range` on `height` from `10 mm` to `40 mm`.

Check that the allowed values really bite — this fails on purpose:

```sh
solidcraft-cli run - --in examples/parts/standoff/standoff.sc.json <<'EOF'
{"commands": [{"command": "config.row", "params": {"name": "Bogus", "values": {"param:bore_d": "6 mm"}, "reply": "short"}}]}
EOF
# error: step 1 (config.row): invalid parameters for `config.row`: invalid parameters for
# `config.activate`: configuration rules: rule `Clearance bores` restricts the final value
```

## A limit worth knowing

An allowed-values rule cannot target a **text** parameter: the rule validator
resolves its targets among numeric design parameters and reports
`rule … references missing parameter` for a text one. That is why `thread`
is a plain configured column, while the choice list sits on the numeric
`bore_d` beside it. The panel must therefore not assume that every dropdown
comes from an allowed-values rule: a configured text column with no rule is a
text field, and a numeric column with an allowed-values rule is a dropdown.
Recorded with the spike results in [`../../../docs/spikes.md`](../../../docs/spikes.md).

## Checking it

```sh
solidcraft-cli eval examples/parts/standoff/standoff.sc.json
# total.volume_mm3 ≈ 687.2 at Default (Ø8 × 20 cylinder minus a Ø4.5 bore)

solidcraft-cli run - --in examples/parts/standoff/standoff.sc.json <<'EOF'
{"commands": [
  {"command": "parameters.list", "params": {}},
  {"command": "config.table", "params": {}},
  {"command": "config.rules", "params": {}}
]}
EOF
```

`parameters.list` returns `thread` with unit `text`; `config.rules` returns
the two rules in the order above, with the allowed-values list intact.

## Licence

partframe's own, AGPL-3.0-or-later. The geometry is written for this project;
nothing is derived from an upstream fixture.
