// SPDX-FileCopyrightText: 2026 partframe contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { execFile } from "node:child_process";
import { cp, mkdir, mkdtemp, readFile, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

const exec = promisify(execFile);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../..");
const cli = process.env.SOLIDCRAFT_CLI ?? path.resolve(root, ".partframe/cli/0.58.0/solidcraft-cli");
const web = process.env.PARTFRAME_WEB ?? path.resolve(root, "examples/site/solidcraft/0.58.0");
const codium = process.env.CODIUM ?? "codium";
const temporary = await mkdtemp(path.join("/tmp", "pfv-"));
const workspace = path.join(temporary, "workspace");
const userData = path.join(temporary, "user-data");
const extensions = path.join(temporary, "extensions");
const driver = path.join(temporary, "driver");
const storage = path.join(userData, "User/globalStorage/partframe.partframe-vscode");
const design = path.join(workspace, "plate.sc.json");
const resultFile = path.join(temporary, "result.json");

async function exists(file) {
  try { await readFile(file); return true; } catch { return false; }
}

try {
  await mkdir(workspace, { recursive: true });
  await mkdir(driver, { recursive: true });
  await mkdir(path.join(storage, ".partframe/cli/0.58.0"), { recursive: true });
  await mkdir(path.join(storage, "solidcraft"), { recursive: true });
  await cp(path.join(root, "examples/parts/plate/plate.sc.json"), design);
  await symlink(web, path.join(storage, "solidcraft/0.58.0"), "dir");
  await symlink(cli, path.join(storage, ".partframe/cli/0.58.0/solidcraft-cli"));
  await writeFile(path.join(storage, "partframe.json"), JSON.stringify({ parts: [], webRoot: ".", solidcraftDir: "solidcraft/", bakedDir: "out/", channel: "stable", allowOrigins: ["self"] }));
  await writeFile(path.join(storage, "partframe.lock"), JSON.stringify({
    schema: "partframe.lock/1", solidcraft: "0.58.0", channel: "stable",
    installed: "solidcraft/0.58.0/", cli: ".partframe/cli/0.58.0/solidcraft-cli",
    files: [
      { name: "solidcraft-web-0.58.0.zip", sha256: "dbe8ce5a5e09e1f4cb52e49ffbeee5b8b429dcf7070f5f9acb90fe9b677eecbf" },
      { name: "solidcraft-cli-0.58.0-macos-aarch64.zip", sha256: "269f2a52c7649265e405808f4be9ecfb0120cf4799d97efbcc94f9076047cf63" },
    ],
  }));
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
          const before = hash();
          const changed = await api.executeActive('parameters.change', {name: 'length', expression: '110 mm'});
          const unchangedBeforeCommit = hash() === before;
          await vscode.commands.executeCommand('partframe.commit');
          const started = Date.now();
          while (hash() === before && Date.now() - started < 30000) await new Promise(resolve => setTimeout(resolve, 100));
          fs.writeFileSync(resultFile, JSON.stringify({name, changed, unchangedBeforeCommit, changedOnCommit: hash() !== before}));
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
  if (!await exists(resultFile)) throw new Error("VSCodium integration test timed out");
  const result = JSON.parse(await readFile(resultFile, "utf8"));
  if (result.error) throw new Error(`${result.error}\n${result.stack}`);
  assert.equal(result.name, "plate.sc.json");
  assert.equal(result.unchangedBeforeCommit, true, "parameter preview must not write the file");
  assert.equal(result.changedOnCommit, true, "Commit must write the file");

  const metadataScript = path.join(temporary, "metadata.commands.json");
  const metadataOutput = path.join(temporary, "metadata.json");
  await writeFile(metadataScript, JSON.stringify({ commands: [{ command: "parameters.list", params: {} }] }));
  await exec(cli, ["run", metadataScript, "--in", design, "--results", "--json-out", metadataOutput, "--quiet"]);
  const metadata = JSON.parse(await readFile(metadataOutput, "utf8"));
  const length = metadata[0].parameters.find(parameter => parameter.name === "length");
  assert.equal(length.value, 110);
  await exec(cli, ["eval", design, "--json-out", path.join(temporary, "evaluation.json"), "--quiet"]);
  console.log("VSCodium native .sc.json open/edit/Commit/CLI round trip passed");
} finally {
  await rm(temporary, { recursive: true, force: true, maxRetries: 20, retryDelay: 250 });
}
