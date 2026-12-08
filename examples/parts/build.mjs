#!/usr/bin/env node
// SPDX-FileCopyrightText: 2026 partframe contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
//
// Builds the reference parts in examples/parts with a local SolidCraft CLI.
//
//   node examples/parts/build.mjs            # every part
//   node examples/parts/build.mjs plate      # one part
//
// Each part directory holds `build.commands.json`, an ordinary SolidCraft command
// script. Where a part also ships `annotate.commands.json`, this driver runs that
// script as a second phase on the saved design, resolving the view
// placeholders it cannot know in advance: SolidCraft assigns drawing and view
// ids when it creates them, so a script cannot name a view it has just made.
// `{{view:top}}` (or `front`, `right`, …) is replaced with the id of the saved
// base view in that direction.
//
// The driver writes canonical, readable `<part>.sc.json` and, for the bracket,
// `<part>.scdwg` beside the scripts. SolidCraft itself writes every design field.
// The command scripts are optional regeneration recipes, not UI-openable designs.
//
// Environment: SOLIDCRAFT_CLI (default `solidcraft-cli`).

import { execFileSync } from "node:child_process";
import { readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const cli = process.env.SOLIDCRAFT_CLI ?? (() => {
  try {
    const lock = JSON.parse(readFileSync(path.join(here, "../../partframe.lock"), "utf8"));
    return path.resolve(here, "../..", lock.cli);
  } catch {
    return "solidcraft-cli";
  }
})();
const PINNED = "0.58";

function fail(message) {
  console.error(`error: ${message}`);
  process.exit(1);
}

function cliVersion() {
  try {
    return execFileSync(cli, ["--version"], { encoding: "utf8" }).trim();
  } catch {
    fail(`cannot run ${cli}; install SolidCraft ${PINNED}.x or set SOLIDCRAFT_CLI`);
  }
}

function solidcraft(args, cwd) {
  try {
    return execFileSync(cli, args, { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
  } catch (error) {
    const stderr = (error.stderr ?? "").toString().trim();
    const stdout = (error.stdout ?? "").toString().trim();
    fail(`${path.basename(cwd)}: ${cli} ${args[0]} failed\n${stderr || stdout}`);
  }
}

// A command script must be a file for the CLI to run it, and any file path a
// command writes resolves against the working directory, so the script lives
// beside the part and is removed again afterwards.
function runCommands(commands, cwd, { input, save } = {}) {
  const script = path.join(cwd, ".build-phase.json");
  const out = path.join(cwd, ".build-phase.results.json");
  writeFileSync(script, `${JSON.stringify({ commands }, null, 2)}\n`);
  try {
    const args = ["run", script, "--results", "--json-out", out, "--quiet"];
    if (input) args.push("--in", input);
    if (save) args.push("--save", save);
    solidcraft(args, cwd);
    return JSON.parse(readFileSync(out, "utf8"));
  } finally {
    rmSync(script, { force: true });
    rmSync(out, { force: true });
  }
}

function results(value) {
  return Array.isArray(value) ? value : Array.isArray(value?.results) ? value.results : [];
}

// Base-view ids by direction (`top`, `front`, `right`, …), read back from the
// saved design: `drawing.status` lists the views, `drawing.view.inspect` names
// the direction each one looks in.
function viewIds(cwd, design, drawing) {
  const [, status] = results(runCommands([
    { command: "drawing.open", params: { drawing } },
    { command: "drawing.status", params: {} },
  ], cwd, { input: design }));
  const ids = (status?.views ?? []).map(view => view.view);
  if (ids.length === 0) fail(`${drawing}: no views to annotate`);
  const inspected = results(runCommands([
    { command: "drawing.open", params: { drawing } },
    ...ids.map(id => ({ command: "drawing.view.inspect", params: { view: id } })),
  ], cwd, { input: design })).slice(1);
  const byDirection = new Map();
  for (const view of inspected) {
    const direction = view?.direction?.named;
    if (direction) byDirection.set(direction, view.view);
  }
  return byDirection;
}

function substitute(commands, views) {
  const text = JSON.stringify(commands);
  const missing = new Set();
  const filled = text.replace(/\{\{view:([a-z_]+)\}\}/g, (match, direction) => {
    const id = views.get(direction);
    if (!id) {
      missing.add(direction);
      return match;
    }
    return id;
  });
  if (missing.size > 0) {
    fail(`no base view in ${[...missing].map(d => `\`${d}\``).join(", ")}; views are ${[...views.keys()].join(", ") || "none"}`);
  }
  return JSON.parse(filled);
}

function measure(cwd, design) {
  const out = path.join(cwd, ".build-phase.measure.json");
  try {
    solidcraft(["eval", "--in", design, "--json-out", out, "--quiet"], cwd);
    return JSON.parse(readFileSync(out, "utf8"));
  } finally {
    rmSync(out, { force: true });
  }
}

function buildPart(directory) {
  const name = path.basename(directory);
  const design = `${name}.sc.json`;
  const build = JSON.parse(readFileSync(path.join(directory, "build.commands.json"), "utf8"));
  const started = Date.now();

  solidcraft(["run", "build.commands.json", "--save", design, "--quiet"], directory);

  const annotateFile = path.join(directory, "annotate.commands.json");
  let annotate;
  try {
    annotate = JSON.parse(readFileSync(annotateFile, "utf8"));
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
  }
  if (annotate) {
    const drawing = annotate.drawing ?? name;
    const commands = substitute(annotate.commands ?? [], viewIds(directory, design, drawing));
    runCommands(commands, directory, { input: design, save: design });
  }

  const report = measure(directory, design);
  const volume = report?.total?.volume_mm3;
  const sheets = annotate ? `${(annotate.commands ?? []).filter(c => c.command.startsWith("drawing.")).length} drawing steps` : "no drawing";
  console.log(`${name.padEnd(9)} ${build.commands.length} build steps, ${sheets}, ${volume ? volume.toFixed(1) : "?"} mm³, ${Date.now() - started} ms`);
}

const requested = process.argv.slice(2);
const parts = readdirSync(here, { withFileTypes: true })
  .filter(entry => entry.isDirectory())
  .map(entry => path.join(here, entry.name))
  .filter(directory => {
    try {
      readFileSync(path.join(directory, "build.commands.json"));
      return true;
    } catch {
      return false;
    }
  })
  .filter(directory => requested.length === 0 || requested.includes(path.basename(directory)))
  .sort();

if (parts.length === 0) fail(`no parts${requested.length ? ` named ${requested.join(", ")}` : ""} in ${here}`);

const version = cliVersion();
console.log(`${version} (pinned ${PINNED}.x) building ${parts.length} part${parts.length === 1 ? "" : "s"}`);
if (!version.includes(PINNED)) {
  console.warn(`warning: the examples are verified on SolidCraft ${PINNED}.x; ${version} may differ`);
}
for (const part of parts) buildPart(part);
