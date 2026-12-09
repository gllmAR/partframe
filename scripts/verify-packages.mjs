#!/usr/bin/env node
// SPDX-FileCopyrightText: 2026 partframe contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
//
// Packaging check for the release artifacts: pack the five workspace packages,
// install them into a throwaway consumer, and run what a user would run. This is
// the test that catches a `files` list that forgot `dist`, a `workspace:`
// protocol that leaked into a tarball, or a dependency that only resolved inside
// the monorepo.
//
//   node scripts/verify-packages.mjs

import { execFile } from "node:child_process";
import { mkdtemp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { fileURLToPath } from "node:url";

const exec = promisify(execFile);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const packages = ["partframe", "@partframe/host", "@partframe/panel", "@partframe/element", "docsify-partframe"];
const temporary = await mkdtemp(path.join(tmpdir(), "partframe-pack-"));

function check(condition, message) {
  if (!condition) throw new Error(message);
}

try {
  const packs = path.join(temporary, "packs");
  const consumer = path.join(temporary, "consumer");
  await mkdir(packs, { recursive: true });
  await mkdir(consumer, { recursive: true });

  await exec("pnpm", [...packages.flatMap(name => ["--filter", name]), "pack", "--pack-destination", packs], { cwd: root, maxBuffer: 16 * 1024 * 1024 });

  // No tarball may depend on the workspace protocol, and each must carry its
  // entry points: both are invisible inside the monorepo and fatal outside it.
  const expected = {
    "partframe-0.1.0.tgz": ["dist/cli.js", "package.json"],
    "partframe-host-0.1.0.tgz": ["dist/index.js", "package.json"],
    "partframe-panel-0.1.0.tgz": ["dist/index.js", "package.json"],
    "partframe-element-0.1.0.tgz": ["dist/index.js", "package.json"],
    "docsify-partframe-0.1.0.tgz": ["dist/index.js", "package.json"],
  };
  const { readdir } = await import("node:fs/promises");
  const packed = (await readdir(packs)).filter(name => name.endsWith(".tgz")).sort();
  for (const name of packed) {
    const files = await exec("tar", ["-tzf", path.join(packs, name)]).then(result => result.stdout);
    const manifest = JSON.parse(await exec("tar", ["-xzOf", path.join(packs, name), "package/package.json"]).then(result => result.stdout));
    check(!/workspace:/.test(JSON.stringify(manifest.dependencies ?? {})), `${name} still depends on the workspace protocol`);
    check(Boolean(manifest.files?.length), `${name} declares no files list`);
    for (const entry of expected[name] ?? []) {
      check(files.includes(`package/${entry}`), `${name} is missing ${entry}`);
    }
  }
  check(packed.length === packages.length, `expected ${packages.length} tarballs, got ${packed.length}`);

  // A consumer installs the public packages; host and panel come from the
  // tarballs through overrides, exactly as npm would resolve them once the
  // workspace versions are published.
  await writeFile(path.join(consumer, "package.json"), JSON.stringify({
    name: "partframe-pack-check",
    private: true,
    type: "module",
    overrides: {
      "@partframe/host": `file:${path.join(packs, "partframe-host-0.1.0.tgz")}`,
      "@partframe/panel": `file:${path.join(packs, "partframe-panel-0.1.0.tgz")}`,
    },
  }, null, 2));
  await exec("npm", [
    "install", "--no-audit", "--no-fund", "--loglevel=error",
    path.join(packs, "partframe-0.1.0.tgz"),
    path.join(packs, "partframe-element-0.1.0.tgz"),
    path.join(packs, "docsify-partframe-0.1.0.tgz"),
  ], { cwd: consumer, maxBuffer: 16 * 1024 * 1024 });

  const cliPath = path.join(consumer, "node_modules/partframe/dist/cli.js");
  const help = await exec(process.execPath, [cliPath, "--help"], { cwd: consumer }).then(result => result.stdout);
  check(/partframe \d+\.\d+\.\d+/.test(help) && /Usage:/.test(help), `the packed CLI does not print its usage: ${JSON.stringify(help).slice(0, 200)}`);

  // The same file through a symlinked directory must behave the same: Node
  // reports the resolved path for ES modules but the invoked path in argv[1].
  const linked = path.join(temporary, "linked-cli.js");
  await (await import("node:fs/promises")).symlink(cliPath, linked);
  const linkedHelp = await exec(process.execPath, [linked, "--help"], { cwd: consumer }).then(result => result.stdout);
  check(linkedHelp === help, "the CLI does nothing when its path goes through a symlink");
  check(await readFile(path.join(consumer, "node_modules/partframe/package.json"), "utf8").then(text => JSON.parse(text).bin?.partframe === "dist/cli.js"), "the packed CLI has no bin entry");

  const element = await readFile(path.join(consumer, "node_modules/@partframe/element/dist/index.js"), "utf8");
  check(element.includes('customElements.define("part-frame"'), "the packed element does not define <part-frame>");
  const docsify = await readFile(path.join(consumer, "node_modules/docsify-partframe/dist/index.js"), "utf8");
  check(docsify.includes("PartframeDocsify"), "the packed docsify bundle is not the classic-script build");

  console.log(`verified ${packed.length} tarballs: CLI runs, element defines <part-frame>, docsify bundle is classic-script`);
} finally {
  await rm(temporary, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
}
