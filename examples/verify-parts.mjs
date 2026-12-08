// SPDX-FileCopyrightText: 2026 partframe contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

const exec = promisify(execFile);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const cliArgument = process.argv.indexOf("--cli");
const cli = cliArgument >= 0 ? process.argv[cliArgument + 1] : process.env.SOLIDCRAFT_CLI ?? "solidcraft-cli";
if (!cli) throw new Error("--cli requires a SolidCraft CLI path");

async function run(args, cwd = root) {
  try {
    const { stdout } = await exec(cli, args, { cwd, encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
    return stdout;
  } catch (error) {
    throw new Error(`${cli} ${args.join(" ")} failed:\n${error.stderr || error.message}`, { cause: error });
  }
}

function withoutTimings(value) {
  if (Array.isArray(value)) return value.map(withoutTimings);
  if (typeof value === "object" && value !== null) {
    return Object.fromEntries(Object.entries(value).filter(([key]) => key !== "ms").map(([key, item]) => [key, withoutTimings(item)]));
  }
  return value;
}

for (const name of ["plate", "standoff", "bracket"]) {
  const directory = path.join(root, "examples", "parts", name);
  const source = path.join(directory, `${name}.sc.json`);
  const temporary = await mkdtemp(path.join(tmpdir(), `partframe-verify-${name}-`));
  try {
    const identification = JSON.parse(await run(["textconv", source], directory));
    assert.equal(typeof identification.name, "string");
    assert.ok(identification.name.length > 0);
    assert.match(identification.format, /^solidcraft\/\d+$/);

    const roundtrip = path.join(temporary, "roundtrip.sc.json");
    await run(["run", "--in", source, "--save", roundtrip, "--quiet"], directory);
    const metadataScript = path.join(temporary, "metadata.commands.json");
    await writeFile(metadataScript, JSON.stringify({ commands: [
      { command: "parameters.list", params: {} },
      { command: "config.table", params: {} },
      { command: "config.rules", params: {} },
    ] }));
    for (const [label, design] of [["source", source], ["roundtrip", roundtrip]]) {
      const metadataOutput = path.join(temporary, `${label}-metadata.json`);
      const evaluationOutput = path.join(temporary, `${label}-evaluation.json`);
      await run(["run", metadataScript, "--in", design, "--results", "--json-out", metadataOutput, "--quiet"], directory);
      await run(["eval", design, "--json-out", evaluationOutput, "--quiet"], directory);
    }
    const sourceMetadata = JSON.parse(await readFile(path.join(temporary, "source-metadata.json"), "utf8"));
    const roundtripMetadata = JSON.parse(await readFile(path.join(temporary, "roundtrip-metadata.json"), "utf8"));
    assert.deepEqual(roundtripMetadata, sourceMetadata, `${name}: parameters or configurations changed on save`);
    const sourceEvaluation = JSON.parse(await readFile(path.join(temporary, "source-evaluation.json"), "utf8"));
    const roundtripEvaluation = JSON.parse(await readFile(path.join(temporary, "roundtrip-evaluation.json"), "utf8"));
    assert.deepEqual(withoutTimings(roundtripEvaluation), withoutTimings(sourceEvaluation), `${name}: geometry measurements changed on save`);
    console.log(`${name}: ${identification.format} ${JSON.stringify(identification.name)} read/write round trip passed`);
  } finally {
    await rm(temporary, { recursive: true, force: true });
  }
}
