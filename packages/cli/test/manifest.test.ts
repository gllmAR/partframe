// SPDX-FileCopyrightText: 2026 partframe contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

import { readFile } from "node:fs/promises";
import Ajv from "ajv/dist/2020.js";
import { describe, expect, it } from "vitest";

it("validates a complete manifest against partframe.manifest/1", async () => {
  const schema = JSON.parse(await readFile(new URL("../../../schemas/partframe-manifest.schema.json", import.meta.url), "utf8"));
  const validate = new Ajv({ allErrors: true, strict: true }).compile(schema);
  const manifest = {
    schema: "partframe.manifest/1",
    solidcraft: "0.59.0",
    source: { path: "part.sc.json", sha256: "a".repeat(64), linked: { "part.scdwg": "b".repeat(64) } },
    panel: {
      source: "config-table",
      parameters: [{ name: "length", unit: "mm", expression: "100 mm", value: "100 mm", range: { min: "50 mm", max: "150 mm" }, choices: ["100 mm"], step: "0.1 mm" }],
      presets: [{ name: "Default", active: true }], switches: [{ feature: "Rib", on: true }], readouts: [{ name: "overall", value: "100 mm" }],
    },
    default: { glb: "default.glb" },
    presets: { Default: { glb: "presets/default.glb", step: "presets/default.step", stl: "presets/default.stl", "3mf": "presets/default.3mf" } },
    sheets: [{ drawing: "part.scdwg", sheet: "Sheet 1", svg: "sheets/sheet-1.svg", pdf: "sheets/sheet-1.pdf", status: "current" }],
  };
  expect(validate(manifest), JSON.stringify(validate.errors)).toBe(true);
  const stalePath = structuredClone(manifest);
  stalePath.default.glb = "../other.glb";
  expect(validate(stalePath)).toBe(false);
});
