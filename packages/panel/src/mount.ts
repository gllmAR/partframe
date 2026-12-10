// SPDX-FileCopyrightText: 2026 partframe contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

import type { PanelModel, PanelParameter } from "./model.js";

export interface PanelHandlers {
  onParameter(name: string, expression: string): void;
  onPreset(name: string): void;
  onSwitch(feature: string, on: boolean): void;
}

export interface PanelController {
  update(model: PanelModel, state?: { row?: string; modified?: boolean }): void;
  setError(message?: string, parameter?: string): void;
  dispose(): void;
}

function element<K extends keyof HTMLElementTagNameMap>(tag: K, className?: string): HTMLElementTagNameMap[K] {
  const result = document.createElement(tag);
  if (className) result.className = className;
  return result;
}

function numeric(value: string): number {
  const match = /^[\s]*([+-]?(?:\d+(?:[.,]\d*)?|[.,]\d+))/.exec(value);
  return match?.[1] ? Number(match[1].replace(",", ".")) : Number.NaN;
}

function unitSuffix(value: string, fallback: string): string {
  const match = /^[\s]*[+-]?(?:\d+(?:[.,]\d*)?|[.,]\d+)(?:e[+-]?\d+)?\s*(.*)$/i.exec(value.trim());
  return match?.[1] || (fallback === "text" || fallback === "number" ? "" : fallback);
}

function labelledField(parameter: PanelParameter, input: HTMLElement, error: HTMLElement): HTMLElement {
  const field = element("label", "pf-parameter");
  field.dataset.parameter = parameter.name;
  const title = element("span", "pf-parameter-label");
  title.textContent = parameter.name;
  if (parameter.comment) title.title = parameter.comment;
  const unit = element("span", "pf-unit");
  unit.textContent = parameter.unit;
  title.append(unit);
  field.append(title, input, error);
  return field;
}

function parameterInput(parameter: PanelParameter, handlers: PanelHandlers, error: HTMLElement): HTMLElement {
  const wrap = element("div", "pf-input");
  const report = () => {
    error.textContent = "";
    return true;
  };
  if (parameter.choices) {
    const select = element("select");
    select.name = parameter.name;
    const values = parameter.choices.includes(parameter.value) ? parameter.choices : [parameter.value, ...parameter.choices];
    for (const choice of values) {
      const option = element("option");
      option.value = choice;
      option.textContent = choice;
      option.selected = choice === parameter.value;
      select.append(option);
    }
    select.addEventListener("change", () => report() && handlers.onParameter(parameter.name, select.value));
    wrap.append(select);
    return wrap;
  }

  const input = element("input");
  input.name = parameter.name;
  input.type = "text";
  input.value = parameter.value;
  input.autocomplete = "off";
  input.spellcheck = false;
  input.addEventListener("change", () => report() && handlers.onParameter(parameter.name, input.value));
  wrap.append(input);
  if (parameter.range) {
    const current = numeric(parameter.value);
    const minimum = numeric(parameter.range.min);
    const maximum = numeric(parameter.range.max);
    const increment = Math.abs(numeric(parameter.step)) || 1;
    if ([current, minimum, maximum].every(Number.isFinite)) {
      const slider = element("input");
      slider.type = "range";
      slider.min = String(minimum);
      slider.max = String(maximum);
      slider.step = String(increment);
      slider.value = String(current);
      slider.setAttribute("aria-label", `${parameter.name} slider`);
      slider.addEventListener("input", () => {
        const value = Number(slider.value);
        input.value = `${value}${unitSuffix(parameter.range!.min, parameter.unit) ? ` ${unitSuffix(parameter.range!.min, parameter.unit)}` : ""}`;
        report();
        handlers.onParameter(parameter.name, input.value);
      });
      wrap.append(slider);
    }
  }
  return wrap;
}

/** Render native controls from SolidCraft's model; all validation remains upstream. */
export function mountPanel(container: HTMLElement, initial: PanelModel, handlers: PanelHandlers): PanelController {
  const root = element("form", "pf-panel");
  root.addEventListener("submit", event => event.preventDefault());
  container.replaceChildren(root);
  let disposed = false;
  let currentModel = initial;
  let currentRow = initial.presets.find(preset => preset.active)?.name;
  let currentModified = false;

  const render = () => {
    if (disposed) return;
    root.replaceChildren();
    if (currentModel.presets.length > 0) {
      const error = element("span", "pf-control-error");
      const select = element("select");
      select.setAttribute("aria-label", "Configuration preset");
      for (const preset of currentModel.presets) {
        const option = element("option");
        option.value = preset.name;
        option.textContent = preset.name;
        option.selected = preset.name === currentRow;
        select.append(option);
      }
      select.addEventListener("change", () => {
        currentRow = select.value;
        currentModified = false;
        handlers.onPreset(select.value);
      });
      const label = element("label", "pf-preset");
      const title = element("span");
      title.textContent = `Preset${currentModified ? " (modified)" : ""}`;
      label.append(title, select);
      if (currentModified && currentRow) {
        // One click puts every control back on the active row; the element
        // confirms with `pf-change` (`modified: false`).
        const row = currentRow;
        const reset = element("button", "pf-reset");
        reset.type = "button";
        reset.textContent = `Reset to ${row}`;
        reset.setAttribute("aria-label", `Reset every control to the ${row} preset`);
        reset.addEventListener("click", event => {
          event.preventDefault();
          handlers.onPreset(row);
        });
        label.append(reset);
      }
      label.append(error);
      root.append(label);
    }

    for (const parameter of currentModel.parameters) {
      const error = element("span", "pf-control-error");
      error.setAttribute("role", "alert");
      root.append(labelledField(parameter, parameterInput(parameter, handlers, error), error));
    }
    for (const item of currentModel.switches) {
      const label = element("label", "pf-switch");
      const input = element("input");
      input.type = "checkbox";
      input.checked = item.on;
      input.addEventListener("change", () => handlers.onSwitch(item.feature, input.checked));
      const text = element("span");
      text.textContent = item.feature;
      label.append(input, text);
      root.append(label);
    }
    if (currentModel.readouts.length > 0) {
      const readouts = element("dl", "pf-readouts");
      for (const readout of currentModel.readouts) {
        const name = element("dt");
        name.textContent = readout.name;
        const value = element("dd");
        value.textContent = readout.value;
        readouts.append(name, value);
      }
      root.append(readouts);
    }
  };

  return {
    update(model, state = {}) {
      currentModel = model;
      currentRow = state.row ?? model.presets.find(preset => preset.active)?.name ?? currentRow;
      currentModified = state.modified ?? false;
      render();
    },
    setError(message = "", parameter) {
      for (const field of root.querySelectorAll<HTMLElement>("[data-parameter]")) {
        const error = field.querySelector<HTMLElement>(".pf-control-error");
        if (error) error.textContent = field.dataset.parameter === parameter ? message : "";
      }
      if (!parameter) {
        let error = root.querySelector<HTMLElement>(".pf-panel-error");
        if (!error && message) {
          error = element("div", "pf-panel-error");
          error.setAttribute("role", "alert");
          root.prepend(error);
        }
        if (error) {
          error.textContent = message;
          if (!message) error.remove();
        }
      }
    },
    dispose() {
      disposed = true;
      root.remove();
    },
  };
}

export function narrowPanelModel(model: PanelModel, names?: string[]): PanelModel {
  if (!names || names.length === 0) return model;
  const missing = names.filter(name => !model.parameters.some(parameter => parameter.name === name));
  if (missing.length > 0) throw new Error(`Page asks for parameters not exposed by the design: ${missing.join(", ")}`);
  const allowed = new Set(names);
  return { ...model, parameters: model.parameters.filter(parameter => allowed.has(parameter.name)) };
}
