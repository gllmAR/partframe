// SPDX-FileCopyrightText: 2026 partframe contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

import { readFile, stat } from "node:fs/promises";
import path from "node:path";
import { WEB_MANIFEST_NAME, parseWebManifest } from "@partframe/host";
import { lockHostMismatch } from "./upstream.js";
import { discoverParts } from "./bake.js";
import { loadConfig, loadLock, readJson, resolveProjectPath } from "./config.js";
import { resolveCli, solidcraftVersion } from "./solidcraft.js";
import { sha256File } from "./upstream.js";
import type { PartManifest } from "./types.js";

export interface DoctorReport { issues: string[]; messages: string[] }

async function fileExists(file: string): Promise<boolean> {
  try { await stat(file); return true; } catch { return false; }
}

export async function doctorProject(cwd: string): Promise<DoctorReport> {
  const issues: string[] = [];
  const messages: string[] = [];
  const config = await loadConfig(cwd);
  const lock = await loadLock(cwd);
  messages.push(`SolidCraft ${lock.solidcraft} (${lock.channel})`);
  const installed = resolveProjectPath(cwd, lock.installed);
  const buildFile = path.join(installed, "build.json");
  try {
    const build = await readJson<{ version: string; files: Array<{ file: string; sha256: string }> }>(buildFile);
    if (!build.version.startsWith(`${lock.solidcraft}-`) && build.version !== lock.solidcraft) issues.push(`Installed web build is ${build.version}, lock names ${lock.solidcraft}`);
    for (const entry of build.files) {
      if (entry.file.includes("..") || path.isAbsolute(entry.file)) { issues.push(`Unsafe path in build.json: ${entry.file}`); continue; }
      const file = path.join(installed, entry.file);
      if (!await fileExists(file)) { issues.push(`Missing installed file: ${entry.file}`); continue; }
      if (await sha256File(file) !== entry.sha256) issues.push(`Checksum drift: ${entry.file}`);
    }
    for (const notice of ["LICENSE-MIT", "LICENSE-APACHE", "NOTICE", "THIRD-PARTY-LICENSES.txt"]) {
      if (!await fileExists(path.join(installed, notice))) issues.push(`Missing upstream notice: ${notice}`);
    }
    messages.push(`Verified ${build.files.length} installed web files against upstream build.json`);
  } catch (error) {
    issues.push(`Cannot verify ${buildFile}: ${error instanceof Error ? error.message : String(error)}`);
  }
  // The page manifest is what the element, the docsify plugin and every other
  // host resolve the web build from; a stale or missing one is drift.
  const webRoot = resolveProjectPath(cwd, config.webRoot);
  for (const directory of [cwd, webRoot].filter((entry, position, all) => all.indexOf(entry) === position)) {
    const manifestFile = path.join(directory, WEB_MANIFEST_NAME);
    try {
      const manifest = parseWebManifest(await readJson(manifestFile));
      if (!manifest) throw new Error(`not a partframe.web/1 manifest`);
      if (manifest.solidcraft !== lock.solidcraft) issues.push(`${path.relative(cwd, manifestFile) || WEB_MANIFEST_NAME} names SolidCraft ${manifest.solidcraft}, lock names ${lock.solidcraft}`);
      const build = path.resolve(directory, manifest.base, "index.html");
      if (!await fileExists(build)) issues.push(`${path.relative(cwd, manifestFile) || WEB_MANIFEST_NAME} points at a missing web build: ${manifest.base}`);
    } catch (error) {
      issues.push(`Cannot read ${path.relative(cwd, manifestFile) || WEB_MANIFEST_NAME}: ${error instanceof Error ? error.message : String(error)}`);
    }
  }
  const platformMismatch = lockHostMismatch(lock);
  if (platformMismatch) issues.push(`CLI platform drift: ${platformMismatch}; run partframe update`);
  try {
    const cli = await resolveCli(cwd);
    const version = await solidcraftVersion(cli);
    if (version !== lock.solidcraft) issues.push(`CLI is ${version}, lock names ${lock.solidcraft}`);
    else messages.push(`CLI ${version}: ${cli}`);
  } catch (error) {
    // A lock for another platform already says why the locked CLI is missing.
    if (!platformMismatch) issues.push(`Cannot run the locked CLI: ${error instanceof Error ? error.message : String(error)}`);
  }
  for (const part of await discoverParts(cwd, config)) {
    const output = resolveProjectPath(cwd, path.resolve(path.dirname(part), config.bakedDir));
    const manifestFile = path.join(output, "manifest.json");
    try {
      const manifest = await readJson<PartManifest>(manifestFile);
      const currentHash = await sha256File(part);
      if (manifest.source.sha256 !== currentHash) issues.push(`Stale baked assets: ${path.relative(cwd, part)}`);
      if (manifest.solidcraft !== lock.solidcraft) issues.push(`Baked with ${manifest.solidcraft}, lock names ${lock.solidcraft}: ${path.relative(cwd, part)}`);
      for (const [name, expected] of Object.entries(manifest.source.linked)) {
        const linked = path.join(path.dirname(part), name);
        if (!await fileExists(linked) || await sha256File(linked) !== expected) issues.push(`Stale linked drawing: ${path.relative(cwd, linked)}`);
      }
    } catch (error) {
      issues.push(`Cannot verify ${path.relative(cwd, manifestFile)}: ${error instanceof Error ? error.message : String(error)}`);
    }
  }
  if (issues.length === 0) messages.push("No drift or stale baked assets found");
  return { issues, messages };
}
