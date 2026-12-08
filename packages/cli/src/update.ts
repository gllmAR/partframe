// SPDX-FileCopyrightText: 2026 partframe contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

import { mkdtemp, mkdir, open, readFile, rename, rm, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import * as tar from "tar";
import { WEB_MANIFEST_NAME, webPath } from "@partframe/host";
import type { WebManifest } from "@partframe/host";
import { bakeProject, discoverParts } from "./bake.js";
import { loadConfig, loadLock, projectRelative, resolveProjectPath, writeJson } from "./config.js";
import { PartframeError } from "./errors.js";
import type { smokeProject } from "./smoke.js";
import { findFile, downloadVerified, fetchRelease, lockHostMismatch, parseChecksums, releaseVersion, requiredAssets, sha256File } from "./upstream.js";
import type { Fetch, Release } from "./upstream.js";
import type { Channel, PartframeLock, ProjectConfig } from "./types.js";

interface Replacement { source: string; target: string }

export interface UpdateOptions {
  cwd: string;
  check?: boolean;
  to?: string;
  channel?: Channel;
  fetch?: Fetch;
  smoke?: typeof smokeProject;
  log?: (message: string) => void;
}

async function exists(file: string): Promise<boolean> {
  try { await stat(file); return true; } catch { return false; }
}

const exec = promisify(execFile);

async function unpack(archive: string, destination: string): Promise<void> {
  await mkdir(destination, { recursive: true });
  const header = Buffer.alloc(4);
  const file = await open(archive, "r");
  try { await file.read(header, 0, 4, 0); } finally { await file.close(); }
  const isZip = header[0] === 0x50 && header[1] === 0x4b && header[2] === 0x03 && header[3] === 0x04;
  if (isZip) {
    if (process.platform === "win32") {
      await exec("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", "Expand-Archive", "-LiteralPath", archive, "-DestinationPath", destination, "-Force"]);
    } else {
      await exec("unzip", ["-q", archive, "-d", destination]);
    }
  } else {
    await tar.x({ file: archive, cwd: destination });
  }
}

function reuseManifest(existing: string, solidcraftDir: string): string {
  const withoutGenerated = existing.replace(/\n?# BEGIN GENERATED UPSTREAM ANNOTATIONS[\s\S]*?# END GENERATED UPSTREAM ANNOTATIONS\n?/g, "\n").trimEnd();
  const installed = solidcraftDir.split(path.sep).join("/").replace(/\/$/, "");
  return `${withoutGenerated}\n\n# BEGIN GENERATED UPSTREAM ANNOTATIONS\n[[annotations]]\npath = [${JSON.stringify(`${installed}/**`)}]\nprecedence = "override"\nSPDX-FileCopyrightText = "2026 Tangency Labs and SolidCraft contributors"\nSPDX-License-Identifier = "MIT OR Apache-2.0"\n# END GENERATED UPSTREAM ANNOTATIONS\n`;
}

async function commitReplacements(replacements: Replacement[], backupRoot: string): Promise<void> {
  const applied: Array<{ replacement: Replacement; backup?: string }> = [];
  try {
    for (const [index, replacement] of replacements.entries()) {
      await mkdir(path.dirname(replacement.target), { recursive: true });
      let backup: string | undefined;
      if (await exists(replacement.target)) {
        backup = path.join(backupRoot, String(index));
        await mkdir(path.dirname(backup), { recursive: true });
        await rename(replacement.target, backup);
      }
      applied.push({ replacement, ...(backup ? { backup } : {}) });
      await rename(replacement.source, replacement.target);
    }
  } catch (error) {
    for (const { replacement, backup } of applied.reverse()) {
      await rm(replacement.target, { recursive: true, force: true });
      if (backup) await rename(backup, replacement.target);
    }
    throw new PartframeError(`Could not commit the update; the previous installation was restored: ${error instanceof Error ? error.message : String(error)}`, 1, { cause: error });
  }
}

function releasePlan(release: Release, version: string, channel: Channel): string {
  return `SolidCraft ${version} (${channel}, ${release.tag_name})`;
}

export async function updateProject(options: UpdateOptions): Promise<PartframeLock | undefined> {
  const cwd = path.resolve(options.cwd);
  const log = options.log ?? (() => {});
  const config = await loadConfig(cwd);
  const channel = options.channel ?? config.channel;
  const fetchImpl = options.fetch ?? fetch;
  const release = await fetchRelease(fetchImpl, { channel, ...(options.to ? { to: options.to } : {}) });
  const version = releaseVersion(release);
  const previous = await loadLock(cwd).catch(() => undefined);
  const assets = requiredAssets(release, version);
  const currentCliAsset = assets.cli.name;
  const lockedCliExists = previous ? await exists(resolveProjectPath(cwd, previous.cli)) : false;
  const platformMismatch = previous ? lockHostMismatch(previous) : undefined;
  if (options.check) {
    if (previous?.solidcraft !== version) log(`Update available: ${previous?.solidcraft ?? "none"} -> ${version}`);
    else if (platformMismatch) log(`SolidCraft ${version} is installed for another platform: ${platformMismatch}; run partframe update`);
    else log(`SolidCraft ${version} is up to date`);
    return undefined;
  }
  if (previous?.solidcraft === version && previous.channel === channel && lockedCliExists && !platformMismatch && previous.files.some(file => file.name === currentCliAsset)) {
    log(`SolidCraft ${version} is already installed`);
    return previous;
  }
  if (platformMismatch) log(`Reinstalling ${version} for this host: ${platformMismatch}`);

  const staging = await mkdtemp(path.join(cwd, ".partframe-staging-"));
  try {
    log(`Downloading ${releasePlan(release, version, channel)}`);
    const sumsResponse = await fetchImpl(assets.sums.browser_download_url, { headers: { "User-Agent": "partframe/0.1" } });
    if (!sumsResponse.ok) throw new PartframeError(`Cannot download SHA256SUMS.txt (${sumsResponse.status})`);
    const checksums = parseChecksums(await sumsResponse.text());
    const downloads = path.join(staging, "downloads");
    const [web, cli] = await Promise.all([
      downloadVerified(fetchImpl, assets.web, checksums, downloads),
      downloadVerified(fetchImpl, assets.cli, checksums, downloads),
    ]);
    log("Verified both upstream archives against SHA256SUMS.txt");

    const unpacked = path.join(staging, "unpacked");
    await Promise.all([unpack(web.file, path.join(unpacked, "web")), unpack(cli.file, path.join(unpacked, "cli"))]);
    const index = await findFile(path.join(unpacked, "web"), "index.html");
    const executable = await findFile(path.join(unpacked, "cli"), process.platform === "win32" ? "solidcraft-cli.exe" : "solidcraft-cli");
    if (!index || !executable) throw new PartframeError("Upstream archives do not contain the expected web index and CLI");
    const webSource = path.dirname(index);
    const cliSource = path.dirname(executable);

    const solidcraftDirectory = resolveProjectPath(cwd, config.solidcraftDir);
    const stagedWeb = path.join(staging, "web", version);
    const stagedCli = path.join(staging, "cli", version);
    await mkdir(path.dirname(stagedWeb), { recursive: true });
    await mkdir(path.dirname(stagedCli), { recursive: true });
    const { cp } = await import("node:fs/promises");
    await cp(webSource, stagedWeb, { recursive: true });
    await cp(cliSource, stagedCli, { recursive: true });
    const stagedExecutable = path.join(stagedCli, path.basename(executable));

    const parts = await discoverParts(cwd, config);
    const outputMap = new Map<string, string>();
    const replacements: Replacement[] = [
      { source: stagedWeb, target: path.join(solidcraftDirectory, version) },
      { source: stagedCli, target: resolveProjectPath(cwd, path.join(".partframe", "cli", version)) },
    ];
    for (const [index, part] of parts.entries()) {
      const actual = resolveProjectPath(cwd, path.resolve(path.dirname(part), config.bakedDir));
      const staged = path.join(staging, "baked", String(index));
      outputMap.set(part, staged);
      replacements.push({ source: staged, target: actual });
    }
    log(`Rebaking ${parts.length} design(s) with SolidCraft ${version}`);
    await bakeProject({
      cwd,
      config,
      cliPath: stagedExecutable,
      version,
      destination: part => {
        const output = outputMap.get(part);
        if (!output) throw new PartframeError(`No staged output for ${part}`);
        return output;
      },
    });
    log("Running same-origin editor smoke test");
    const smoke = options.smoke ?? (await import("./smoke.js")).smokeProject;
    await smoke({ cwd, config, cliPath: stagedExecutable, webDirectory: stagedWeb });

    const installed = path.join(solidcraftDirectory, version);
    const lock: PartframeLock = {
      schema: "partframe.lock/1",
      solidcraft: version,
      channel,
      installed: `${projectRelative(cwd, installed).replace(/\/$/, "")}/`,
      cli: projectRelative(cwd, path.join(cwd, ".partframe", "cli", version, path.basename(executable))),
      files: [
        { name: assets.web.name, sha256: await sha256File(web.file) },
        { name: assets.cli.name, sha256: await sha256File(cli.file) },
      ],
    };
    const stagedLock = path.join(staging, "partframe.lock");
    await writeJson(stagedLock, lock);
    replacements.push({ source: stagedLock, target: path.join(cwd, "partframe.lock") });

    // The pages read one manifest each, beside the designs they serve: no
    // page config, one set of defaults for the element, the plugin and the CLI.
    const webRoot = resolveProjectPath(cwd, config.webRoot);
    for (const [index, directory] of [cwd, webRoot].filter((entry, position, all) => all.indexOf(entry) === position).entries()) {
      const manifest: WebManifest = {
        schema: "partframe.web/1",
        solidcraft: version,
        base: webPath(path.relative(directory, installed)),
        baked: webPath(config.bakedDir),
      };
      const stagedManifest = path.join(staging, `web-${index}.json`);
      await writeJson(stagedManifest, manifest);
      replacements.push({ source: stagedManifest, target: path.join(directory, WEB_MANIFEST_NAME) });
    }

    const reusePath = path.join(cwd, "REUSE.toml");
    const currentReuse = await readFile(reusePath, "utf8").catch(() => 'version = 1\n\n[[annotations]]\npath = ["**"]\nprecedence = "closest"\nSPDX-FileCopyrightText = "2026 partframe contributors"\nSPDX-License-Identifier = "AGPL-3.0-or-later"\n');
    const stagedReuse = path.join(staging, "REUSE.toml");
    await writeFile(stagedReuse, reuseManifest(currentReuse, config.solidcraftDir));
    replacements.push({ source: stagedReuse, target: reusePath });
    for (const [upstreamName, targetName] of [["LICENSE-MIT", "MIT.txt"], ["LICENSE-APACHE", "Apache-2.0.txt"]] as const) {
      const source = path.join(stagedWeb, upstreamName);
      if (!await exists(source)) throw new PartframeError(`Upstream web build is missing ${upstreamName}`);
      const stagedLicense = path.join(staging, targetName);
      await cp(source, stagedLicense);
      replacements.push({ source: stagedLicense, target: path.join(cwd, "LICENSES", targetName) });
    }

    await mkdir(path.join(staging, "backups"), { recursive: true });
    await commitReplacements(replacements, path.join(staging, "backups"));
    log(`Installed SolidCraft ${version}; lockfile, baked assets, and REUSE metadata updated`);
    return lock;
  } finally {
    await rm(staging, { recursive: true, force: true });
  }
}
