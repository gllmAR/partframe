// SPDX-FileCopyrightText: 2026 partframe contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdtemp, readFile, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

const exec = promisify(execFile);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const cliArgument = process.argv.indexOf("--cli");
const cli = cliArgument >= 0 ? process.argv[cliArgument + 1] : process.env.SOLIDCRAFT_CLI ?? "solidcraft-cli";
if (!cli) throw new Error("--cli requires a SolidCraft CLI path");
const expected = new Map([
  ["drawing_m2.json", "9689dd802a59d753d457d229e8b18e0c5775d2bb73ef36199e128be69c5eb9a3"],
  ["bracket.json", "79dfc10932c808dc95888c5b001bdab440f7507e0c2ddcba0502cf521241785d"],
]);
const temporary = await mkdtemp(path.join(tmpdir(), "partframe-upstream-"));

async function run(args) {
  const { stdout } = await exec(cli, args, { cwd: root, encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
  return stdout;
}

try {
  console.log((await run(["--version"])).trim());
  for (const [script, sha256] of expected) {
    const source = path.join(root, "examples/upstream", script);
    assert.equal(createHash("sha256").update(await readFile(source)).digest("hex"), sha256, `${script} drifted from upstream`);
    const design = path.join(temporary, `${path.basename(script, ".json")}.sc.json`);
    await run(["run", source, "--save", design, "--quiet"]);
    const evaluation = path.join(temporary, `${path.basename(script, ".json")}-evaluation.json`);
    await run(["eval", design, "--json-out", evaluation, "--quiet"]);
    assert.ok((await stat(evaluation)).size > 100);
    if (script === "drawing_m2.json") {
      const drawing = path.join(temporary, "drawing.commands.json");
      const svg = path.join(temporary, "sheet.svg");
      const pdf = path.join(temporary, "sheet.pdf");
      await writeFile(drawing, JSON.stringify({ commands: [
        { command: "drawing.open", params: { drawing: "Untitled" } },
        { command: "drawing.export", params: { sheet: "Sheet 1", format: "svg", path: svg } },
        { command: "drawing.export", params: { sheet: "Sheet 1", format: "pdf", path: pdf } },
      ] }));
      await run(["run", drawing, "--in", design, "--quiet"]);
      assert.ok((await stat(svg)).size > 1000);
      assert.ok((await stat(pdf)).size > 1000);
    }
    console.log(`${script}: checksum, native .sc.json build, evaluation${script === "drawing_m2.json" ? ", SVG and PDF" : ""} passed`);
  }
} finally {
  await rm(temporary, { recursive: true, force: true });
}
