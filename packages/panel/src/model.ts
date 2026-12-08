// SPDX-FileCopyrightText: 2026 partframe contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

export interface PanelModel {
  source: "design-form" | "config-inputs" | "config-table" | "favourites" | "all";
  parameters: PanelParameter[];
  presets: Array<{ name: string; active: boolean }>;
  switches: Array<{ feature: string; on: boolean }>;
  readouts: Array<{ name: string; value: string }>;
}

export interface PanelParameter {
  name: string;
  unit: string;
  expression: string;
  value: string;
  comment?: string;
  range?: { min: string; max: string };
  choices?: string[];
  step: string;
}

interface ParameterRecord {
  name?: unknown;
  unit?: unknown;
  expression?: unknown;
  value?: unknown;
  display_value?: unknown;
  comment?: unknown;
  favorite?: unknown;
  source?: unknown;
}

interface RuleRecord {
  enabled?: unknown;
  effect?: {
    type?: unknown;
    parameter?: unknown;
    minimum?: unknown;
    maximum?: unknown;
    values?: unknown;
    expressions?: unknown;
  };
}

interface ConfigurationRow {
  name?: unknown;
  values?: unknown;
}

export interface ConfigurationTable {
  active?: unknown;
  columns?: unknown;
  rows?: unknown;
  rules?: unknown;
}

function object(value: unknown): Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? value as Record<string, unknown>
    : {};
}

function text(value: unknown, fallback = ""): string {
  return typeof value === "string" ? value : fallback;
}

function parameterValue(parameter: ParameterRecord): string {
  if (typeof parameter.expression === "string") return parameter.expression;
  if (typeof parameter.display_value === "string") return parameter.display_value;
  if (typeof parameter.display_value === "number") return String(parameter.display_value);
  if (typeof parameter.value === "string") return parameter.value;
  if (typeof parameter.value === "number") return String(parameter.value);
  return "";
}

function unitStep(unit: string): string {
  if (unit === "mm") return "0.1 mm";
  if (unit === "deg" || unit === "°") return "1°";
  return "1";
}

function suppressionOff(value: unknown): boolean {
  if (typeof value === "boolean") return value;
  if (typeof value === "number") return value !== 0;
  return ["true", "yes", "1"].includes(String(value).trim().toLowerCase());
}

/** Build controls only from SolidCraft's parameter and configuration replies. */
export function buildPanelModel(params: unknown, tableInput: unknown, rulesInput: unknown): PanelModel {
  const parameterReply = object(params);
  const records = Array.isArray(parameterReply.parameters) ? parameterReply.parameters.map(object) : [];
  const table = object(tableInput) as ConfigurationTable;
  const ruleReply = object(rulesInput);
  const columns = Array.isArray(table.columns) ? table.columns.filter((column): column is string => typeof column === "string") : [];
  const configuredNames = columns.filter(column => column.startsWith("param:")).map(column => column.slice(6));
  const favourites = records.filter(record => record.source === "user" && record.favorite === true).map(record => text(record.name));
  const source: PanelModel["source"] = configuredNames.length > 0 ? "config-table" : favourites.length > 0 ? "favourites" : "all";
  const exposedNames = source === "config-table" ? configuredNames : source === "favourites" ? favourites : records.filter(record => record.source === "user").map(record => text(record.name));
  const rules = (Array.isArray(ruleReply.rules) ? ruleReply.rules : Array.isArray(table.rules) ? table.rules : []).map(object) as RuleRecord[];

  const parameters = exposedNames.map(name => {
    const record = records.find(candidate => text(candidate.name) === name) ?? {};
    const unit = text(record.unit);
    const parameter: PanelParameter = {
      name,
      unit,
      expression: text(record.expression, parameterValue(record)),
      value: parameterValue(record),
      step: unitStep(unit),
    };
    const comment = text(record.comment);
    if (comment) parameter.comment = comment;
    for (const rule of rules) {
      if (rule.enabled === false) continue;
      const effect = rule.effect;
      if (!effect || effect.parameter !== name) continue;
      if (effect.type === "parameter_range" && typeof effect.minimum === "string" && typeof effect.maximum === "string") {
        parameter.range = { min: effect.minimum, max: effect.maximum };
      }
      const values = effect.values ?? effect.expressions;
      if ((effect.type === "allow_parameter_values" || effect.type === "allowed_values") && Array.isArray(values) && values.every(value => typeof value === "string")) {
        parameter.choices = [...values];
      }
    }
    return parameter;
  });

  const rows = Array.isArray(table.rows) ? table.rows.map(object) as ConfigurationRow[] : [];
  const activeName = text(table.active);
  const activeRow = rows.find(row => row.name === activeName) ?? rows[0];
  const activeValues = object(activeRow?.values);
  const presets = rows.map(row => ({ name: text(row.name), active: row.name === activeName })).filter(row => row.name.length > 0);
  const switches = columns.filter(column => column.startsWith("suppress:")).map(column => {
    const feature = column.slice(9);
    return { feature, on: !suppressionOff(activeValues[column]) };
  });
  const readouts = records.filter(record => record.source === "driven").map(record => ({
    name: text(record.name),
    value: parameterValue(record),
  })).filter(readout => readout.name.length > 0);

  return { source, parameters, presets, switches, readouts };
}
