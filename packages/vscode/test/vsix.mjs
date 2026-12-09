// SPDX-FileCopyrightText: 2026 partframe contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
//
// P1.1: the packaged artifact, not the development path. Packages the VSIX the
// release ships and checks what a user's editor will find inside it: the custom
// editor and its commands, the bundled extension with no run-time dependency on
// a workspace package, and the manifest's engine range.
//
//   pnpm --filter partframe-vscode test:vsix
//
// The clean-profile round trip (install the VSIX, then open/edit/Commit) is a
// separate acceptance item and is not run here: VSCodium's `--install-extension`
// exits 0 without installing when a window is already running on macOS, and the
// editor harness that would drive the round trip is recorded as unstable in
// docs/IMPLEMENTATION.md.

import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

const exec = promisify(execFile);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const temporary = await mkdtemp(path.join(tmpdir(), "pf-vsix-"));
const vsix = path.join(temporary, "partframe-vscode.vsix");

try {
  await exec("pnpm", ["exec", "vsce", "package", "--no-dependencies", "--out", vsix], { cwd: root, maxBuffer: 16 * 1024 * 1024 });

  const listing = (await exec("unzip", ["-Z1", vsix])).stdout.split("\n").filter(Boolean);
  // `vsce` normalises the names it writes: readme.md, LICENSE.txt.
  const files = new Map(listing.map(entry => [entry.toLowerCase().replace(/\.txt$/, ""), entry]));
  for (const required of ["extension/dist/extension.js", "extension/package.json", "extension/readme.md", "extension/license"]) {
    assert.ok(files.has(required), `the VSIX is missing ${required} (has ${listing.join(", ")})`);
  }
  const manifest = JSON.parse((await exec("unzip", ["-p", vsix, "extension/package.json"])).stdout);
  assert.equal(manifest.publisher, "partframe");
  assert.equal(manifest.main, "./dist/extension.js");
  assert.ok(manifest.contributes.customEditors.some(editor => editor.viewType === "partframe.design"), "the VSIX declares the custom editor");
  for (const command of ["partframe.commit", "partframe.export", "partframe.editInSolidCraft", "partframe.update"]) {
    assert.ok(manifest.contributes.commands.some(entry => entry.command === command), `the VSIX declares ${command}`);
  }

  const bundle = (await exec("unzip", ["-p", vsix, "extension/dist/extension.js"])).stdout;
  assert.ok(bundle.length > 100_000, "the bundled extension is not empty");
  assert.ok(!/require\(["']@partframe\//.test(bundle), "the bundle still requires a workspace package at run time");
  assert.ok(!/require\(["']partframe["']\)/.test(bundle), "the bundle still requires the CLI package at run time");

  assert.ok(manifest.engines.vscode, "the VSIX declares a VS Code engine range");
  assert.ok((manifest.activationEvents ?? []).some(event => event.startsWith("onCustomEditor:partframe.design")), "the custom editor activates the extension");
  assert.ok(manifest.contributes.configuration.properties["partframe.channel"], "the VSIX declares its settings");
  assert.ok(!JSON.stringify(manifest.dependencies ?? {}).includes("workspace:"), "the VSIX depends on no workspace protocol");

  console.log(`VSIX ${path.basename(vsix)}: ${listing.length} files, custom editor and commands declared, bundle self-contained`);
} finally {
  await rm(temporary, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
}
