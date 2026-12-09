// SPDX-FileCopyrightText: 2026 partframe contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

// P1.1: the custom editor proves, in a real VSCodium, that previewing never
// writes, that Commit does, and that both the native `.sc.json` design and the
// `.sc` ZIP container land back in a file the pinned CLI can read.

import assert from "node:assert/strict";
import { execFile, spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { cp, mkdir, mkdtemp, readFile, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

const exec = promisify(execFile);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../..");
// Everything version-specific comes from the repository's lock, so a SolidCraft
// update does not touch this file.
const lock = JSON.parse(await readFile(path.join(root, "partframe.lock"), "utf8"));
const version = lock.solidcraft;
const cli = process.env.SOLIDCRAFT_CLI ?? path.resolve(root, lock.cli);
const web = process.env.PARTFRAME_WEB ?? path.resolve(root, lock.installed);
const { cliAssetName } = await import(new URL("../../cli/dist/upstream.js", import.meta.url).href);
const hostCliAsset = cliAssetName(version);
const codium = process.env.CODIUM ?? "codium";
const nativeDesign = path.join(root, "examples/parts/plate/plate.sc.json");

const sha256 = (bytes) => createHash("sha256").update(bytes).digest("hex");

// A window left behind by an interrupted run keeps the app alive and swallows
// the next launch (it opens the workspace in the old instance), so clean first.
if (process.platform !== "win32") {
  try { await exec("pkill", ["-f", "--user-data-dir=/tmp/pfv-"]); } catch { /* nothing running */ }
  try {
    const { readdir } = await import("node:fs/promises");
    for (const entry of await readdir("/tmp")) {
      if (/^pfv-[A-Za-z0-9]{6}$/.test(entry)) await rm(path.join("/tmp", entry), { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
    }
  } catch { /* best effort */ }
}

async function exists(file) {
  try { await readFile(file); return true; } catch { return false; }
}

async function readParameters(file, temporary) {
  const script = path.join(temporary, "metadata.commands.json");
  const output = path.join(temporary, "metadata.json");
  await writeFile(script, JSON.stringify({ commands: [{ command: "parameters.list", params: {} }] }));
  await exec(cli, ["run", script, "--in", file, "--results", "--json-out", output, "--quiet"]);
  return JSON.parse(await readFile(output, "utf8"))[0].parameters;
}

async function measure(file, temporary) {
  const output = path.join(temporary, "evaluation.json");
  await exec(cli, ["eval", file, "--json-out", output, "--quiet"]);
  return JSON.parse(await readFile(output, "utf8"));
}

/** One editor session: open *design*, change `length` in the preview, Commit. */
async function runScenario({ label, designName, prepare }) {
  const temporary = await mkdtemp(path.join(tmpdir(), "pfv-"));
  const workspace = path.join(temporary, "workspace");
  const userData = path.join(temporary, "user-data");
  const extensions = path.join(temporary, "extensions");
  const driver = path.join(temporary, "driver");
  const storage = path.join(userData, "User/globalStorage/partframe.partframe-vscode");
  const design = path.join(workspace, designName);
  const resultFile = path.join(temporary, "result.json");

  try {
    await mkdir(workspace, { recursive: true });
    await mkdir(driver, { recursive: true });
    await mkdir(path.join(storage, `.partframe/cli/${version}`), { recursive: true });
    await mkdir(path.join(storage, "solidcraft"), { recursive: true });
    await symlink(web, path.join(storage, `solidcraft/${version}`), "dir");
    await symlink(cli, path.join(storage, `.partframe/cli/${version}/solidcraft-cli`));
    await writeFile(path.join(storage, "partframe.json"), JSON.stringify({ parts: [], webRoot: ".", solidcraftDir: "solidcraft/", bakedDir: "out/", channel: "stable", allowOrigins: ["self"] }));
    const webAsset = lock.files.find(file => file.name.startsWith("solidcraft-web-"));
    const cliAsset = lock.files.find(file => file.name.startsWith("solidcraft-cli-"));
    await writeFile(path.join(storage, "partframe.lock"), JSON.stringify({
      schema: "partframe.lock/1", solidcraft: version, channel: "stable",
      installed: `solidcraft/${version}/`, cli: `.partframe/cli/${version}/solidcraft-cli`,
      // The CLI archive is this host's (the locked one may be another OS's); its
      // version and platform are what the extension checks before re-installing.
      files: [webAsset, { name: hostCliAsset, sha256: cliAsset?.sha256 ?? "" }].filter(Boolean),
    }));
    await prepare(design);
    const before = sha256(await readFile(design));

    const extensionManifest = JSON.parse(await readFile(path.join(root, "packages/vscode/package.json"), "utf8"));
    await writeFile(path.join(driver, "package.json"), JSON.stringify({
      ...extensionManifest,
      version: "0.0.0", activationEvents: ["onStartupFinished"], main: "./driver.js",
    }));
    await writeFile(path.join(driver, "driver.js"), `
const vscode = require('vscode');
const fs = require('node:fs');
const crypto = require('node:crypto');
const api = require(${JSON.stringify(path.join(root, "packages/vscode/dist/extension.js"))});
const design = ${JSON.stringify(design)};
const resultFile = ${JSON.stringify(resultFile)};
const hash = () => crypto.createHash('sha256').update(fs.readFileSync(design)).digest('hex');
function activate(context) {
  api.activate(context);
  setTimeout(async () => {
    try {
      const uri = vscode.Uri.file(design);
      await vscode.commands.executeCommand('vscode.openWith', uri, 'partframe.design');
      api.onDidPartframeReady(async name => {
        try {
          const initial = hash();
          const changed = await api.executeActive('parameters.change', {name: 'length', expression: '110 mm'});
          const unchangedBeforeCommit = hash() === initial;
          await vscode.commands.executeCommand('partframe.commit');
          const started = Date.now();
          while (hash() === initial && Date.now() - started < 30000) await new Promise(resolve => setTimeout(resolve, 100));
          fs.writeFileSync(resultFile, JSON.stringify({name, changed, unchangedBeforeCommit, changedOnCommit: hash() !== initial}));
        } catch (error) {
          fs.writeFileSync(resultFile, JSON.stringify({error: String(error), stack: error.stack}));
        }
      });
    } catch (error) {
      fs.writeFileSync(resultFile, JSON.stringify({error: String(error), stack: error.stack}));
    }
  }, 2000);
}
module.exports = {activate, deactivate() {}};
`);

    const child = spawn(codium, [
      `--user-data-dir=${userData}`, `--extensions-dir=${extensions}`,
      `--extensionDevelopmentPath=${driver}`, "--no-sandbox",
      "--host-resolver-rules=MAP file+.vscode-resource.vscode-cdn.net 150.171.110.23",
      "--new-window", "--verbose", workspace,
    ], { stdio: ["ignore", "pipe", "pipe"], detached: process.platform !== "win32" });
    child.stderr.on("data", chunk => process.stderr.write(chunk));
    const started = Date.now();
    while (!await exists(resultFile) && Date.now() - started < 240_000) {
      if (child.exitCode !== null) throw new Error(`VSCodium exited with ${child.exitCode}`);
      await new Promise(resolve => setTimeout(resolve, 1000));
    }
    if (process.platform === "win32") child.kill();
    else {
      try { process.kill(-child.pid, "SIGTERM"); } catch { /* already stopped */ }
    }
    child.stdout.destroy();
    child.stderr.destroy();
    if (!await exists(resultFile)) throw new Error(`${label}: VSCodium integration test timed out`);

    const result = JSON.parse(await readFile(resultFile, "utf8"));
    if (result.error) throw new Error(`${label}: ${result.error}\n${result.stack}`);
    assert.equal(typeof result.name, "string", `${label}: the design reported a name`);
    assert.equal(result.unchangedBeforeCommit, true, `${label}: parameter preview must not write the file`);
    assert.equal(result.changedOnCommit, true, `${label}: Commit must write the file`);
    assert.notEqual(sha256(await readFile(design)), before, `${label}: the file changed with Commit`);

    // SolidCraft's own CLI, not partframe, says the committed file is right.
    const length = (await readParameters(design, temporary)).find(parameter => parameter.name === "length");
    assert.equal(length.value, 110, `${label}: the CLI reads the committed value`);
    const evaluation = await measure(design, temporary);
    assert.ok(evaluation.total.volume_mm3 > 0, `${label}: the committed file rebuilds`);

    if (designName.endsWith(".sc")) {
      const head = await readFile(design);
      assert.equal(head.subarray(0, 2).toString("latin1"), "PK", `${label}: Commit keeps the ZIP container`);
      assert.ok(head.byteLength > 2000, `${label}: the container holds the design`);
    }
    console.log(`VSCodium ${label}: open/edit/Commit/CLI round trip passed`);
  } finally {
    await rm(temporary, { recursive: true, force: true, maxRetries: 20, retryDelay: 250 });
  }
}

await runScenario({
  label: "native .sc.json",
  designName: "plate.sc.json",
  prepare: async design => { await cp(nativeDesign, design); },
});

await runScenario({
  label: ".sc container",
  designName: "plate.sc",
  prepare: async design => {
    // SolidCraft makes the container; partframe never writes the format.
    await exec(cli, ["run", "--in", nativeDesign, "--save", design, "--quiet"]);
    const head = await readFile(design);
    assert.equal(head.subarray(0, 2).toString("latin1"), "PK", "the fixture starts as a ZIP container");
  },
});
