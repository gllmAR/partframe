# @partframe/panel

Builds native controls from `parameters.list`, `config.table`, and
`config.rules`; no partframe-specific parameter schema. Supports SolidCraft
`>=0.57.0 <0.59.0`.

- configuration columns, favourites, then all-user fallbacks;
- ranges, allowed choices, text values and unit-aware expressions;
- presets, suppression switches and driven readouts;
- page narrowing that can never widen the design's exposed parameters.

Use `buildPanelModel` for data and `mountPanel` for accessible native controls.
Validation remains in SolidCraft. License: AGPL-3.0-or-later.
