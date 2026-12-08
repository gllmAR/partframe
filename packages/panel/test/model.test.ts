// SPDX-FileCopyrightText: 2026 partframe contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

import { describe, expect, it } from "vitest";
import { buildPanelModel } from "../src/model.js";

const parameters = {
  parameters: [
    { name: "length", source: "user", unit: "mm", expression: "100 mm", display_value: 100, value: 100, favorite: false, comment: "Stock length" },
    { name: "label", source: "user", unit: "text", expression: "Plate", value: "Plate", favorite: true, comment: "" },
    { name: "thread", source: "user", unit: "mm", expression: "3 mm", value: 3, favorite: false },
    { name: "overall", source: "driven", unit: "mm", expression: "length", value: 100, display_value: 100 },
    { name: "d1", source: "feature", unit: "mm", expression: "length", value: 100 },
  ],
};

const table = {
  active: "Default",
  columns: ["param:length", "param:thread", "suppress:Rib"],
  rows: [
    { name: "Default", values: { "param:length": "100 mm", "suppress:Rib": "no" } },
    { name: "Plain", values: { "param:length": "60 mm", "suppress:Rib": "true" } },
  ],
  rules: [
    { enabled: true, effect: { type: "parameter_range", parameter: "length", minimum: "50 mm", maximum: "150 mm" } },
    { enabled: true, effect: { type: "allow_parameter_values", parameter: "thread", expressions: ["3 mm", "4 mm", "6 mm"] } },
  ],
};

describe("buildPanelModel", () => {
  it("uses configured columns, rules, rows, switches and driven readouts", () => {
    const model = buildPanelModel(parameters, table, { rules: table.rules });
    expect(model.source).toBe("config-table");
    expect(model.parameters.map(parameter => parameter.name)).toEqual(["length", "thread"]);
    expect(model.parameters[0]).toMatchObject({ range: { min: "50 mm", max: "150 mm" }, step: "0.1 mm", comment: "Stock length" });
    expect(model.parameters[1]?.choices).toEqual(["3 mm", "4 mm", "6 mm"]);
    expect(model.presets).toEqual([{ name: "Default", active: true }, { name: "Plain", active: false }]);
    expect(model.switches).toEqual([{ feature: "Rib", on: true }]);
    expect(model.readouts).toEqual([{ name: "overall", value: "length" }]);
  });

  it("falls back to favourite user parameters", () => {
    const model = buildPanelModel(parameters, {}, {});
    expect(model.source).toBe("favourites");
    expect(model.parameters.map(parameter => parameter.name)).toEqual(["label"]);
    expect(model.parameters[0]?.step).toBe("1");
  });

  it("falls back to all user parameters without table metadata", () => {
    const withoutFavourites = { parameters: parameters.parameters.map(parameter => ({ ...parameter, favorite: false })) };
    const model = buildPanelModel(withoutFavourites, {}, {});
    expect(model.source).toBe("all");
    expect(model.parameters.map(parameter => parameter.name)).toEqual(["length", "label", "thread"]);
    expect(model.parameters.some(parameter => parameter.name === "d1")).toBe(false);
  });

  it("honours disabled rules and suppression spellings", () => {
    const disabled = { ...table, rules: table.rules.map(rule => ({ ...rule, enabled: false })), rows: [{ name: "Default", values: { "suppress:Rib": "YES" } }] };
    const model = buildPanelModel(parameters, disabled, disabled);
    expect(model.parameters.every(parameter => !parameter.range && !parameter.choices)).toBe(true);
    expect(model.switches).toEqual([{ feature: "Rib", on: false }]);
  });
});
