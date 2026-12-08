// SPDX-FileCopyrightText: 2026 partframe contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

import { createHash } from "node:crypto";
import { createReadStream, createWriteStream } from "node:fs";
import { mkdir, readdir, rename, rm } from "node:fs/promises";
import path from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import semver from "semver";
import { ChecksumError, PartframeError, UnsupportedVersionError } from "./errors.js";
import { SUPPORTED_SOLIDCRAFT_RANGE } from "./types.js";
import type { Channel } from "./types.js";

export interface ReleaseAsset {
  name: string;
  browser_download_url: string;
  size: number;
}

export interface Release {
  tag_name: string;
  prerelease: boolean;
  assets: ReleaseAsset[];
}

export type Fetch = (input: string | URL, init?: RequestInit) => Promise<Response>;

function headers(): Record<string, string> {
  const result: Record<string, string> = {
    Accept: "application/vnd.github+json",
    "User-Agent": "partframe/0.1",
    "X-GitHub-Api-Version": "2022-11-28",
  };
  const token = process.env.GITHUB_TOKEN;
  if (token) result.Authorization = `Bearer ${token}`;
  return result;
}

async function checkedResponse(fetchImpl: Fetch, url: string): Promise<Response> {
  let lastError: unknown;
  for (let attempt = 0; attempt < 4; attempt++) {
    try {
      const response = await fetchImpl(url, { headers: headers(), signal: AbortSignal.timeout(60_000) });
      const retryable = response.status === 408 || response.status === 425 || response.status === 429 || response.status >= 500;
      if (response.ok) return response;
      if (!retryable) throw new PartframeError(`Download failed (${response.status} ${response.statusText}): ${url}`);
      lastError = new PartframeError(`Download failed (${response.status} ${response.statusText}): ${url}`);
    } catch (error) {
      if (error instanceof PartframeError) throw error;
      lastError = error;
    }
    if (attempt < 3) await new Promise(resolve => setTimeout(resolve, 250 * 2 ** attempt));
  }
  throw new PartframeError(`Download failed after 4 attempts: ${url}`, 1, { cause: lastError });
}

export async function fetchRelease(fetchImpl: Fetch, options: { to?: string; channel: Channel }): Promise<Release> {
  const base = process.env.PARTFRAME_GITHUB_API ?? "https://api.github.com/repos/tangency-labs/solidcraft";
  let url: string;
  if (options.to) {
    const version = options.to.replace(/^v/, "");
    url = `${base}/releases/tags/v${version}`;
  } else if (options.channel === "stable") {
    url = `${base}/releases/latest`;
  } else {
    url = `${base}/releases?per_page=50`;
  }
  const response = await checkedResponse(fetchImpl, url);
  if (options.channel === "edge" && !options.to) {
    const releases = await response.json() as Release[];
    const release = releases.find(candidate => candidate.prerelease);
    if (!release) throw new PartframeError("The edge channel has no SolidCraft pre-release");
    return release;
  }
  return await response.json() as Release;
}

export function releaseVersion(release: Release): string {
  const version = release.tag_name.replace(/^v/, "");
  if (!semver.valid(version)) throw new PartframeError(`Invalid SolidCraft release tag: ${release.tag_name}`);
  if (!semver.satisfies(version, SUPPORTED_SOLIDCRAFT_RANGE)) {
    throw new UnsupportedVersionError(version, SUPPORTED_SOLIDCRAFT_RANGE);
  }
  return version;
}

export function cliAssetName(version: string, platform = process.platform, arch = process.arch): string {
  const os = platform === "darwin" ? "macos" : platform === "win32" ? "windows" : platform;
  const architecture = arch === "x64" ? "x86_64" : arch === "arm64" && platform !== "win32" ? "aarch64" : arch;
  return `solidcraft-cli-${version}-${os}-${architecture}.${platform === "win32" || platform === "darwin" ? "zip" : "tar.gz"}`;
}

/** The platform token upstream puts in an archive name: `linux`, `macos`, `windows`. */
export function assetPlatform(asset: string): string | undefined {
  return /^solidcraft-cli-\S+?-(linux|macos|windows)-[^.]+(?:\.tar\.gz|\.zip)$/.exec(asset)?.[1];
}

/** The host's own token, as `cliAssetName` writes it. */
export function hostPlatform(platform = process.platform): string {
  return platform === "darwin" ? "macos" : platform === "win32" ? "windows" : platform;
}

/**
 * The CLI archive a lock names, if it records one. A lock is written on the
 * machine that ran the update, so a lock copied to another OS names an archive
 * this host cannot run; `update` must install the host's own.
 */
export function lockedCliAsset(lock: { files: Array<{ name: string }> }): string | undefined {
  return lock.files.map(file => file.name).find(name => name.startsWith("solidcraft-cli-"));
}

/** Why a lock cannot serve this host, or undefined when it can. */
export function lockHostMismatch(lock: { files: Array<{ name: string }> }, platform = process.platform): string | undefined {
  const asset = lockedCliAsset(lock);
  if (!asset) return undefined;
  const recorded = assetPlatform(asset);
  const host = hostPlatform(platform);
  if (!recorded || recorded === host) return undefined;
  return `the lock records ${asset} (${recorded}), but this host is ${host}`;
}

export function requiredAssets(release: Release, version: string): { web: ReleaseAsset; cli: ReleaseAsset; sums: ReleaseAsset } {
  const assets = new Map(release.assets.map(asset => [asset.name, asset]));
  const webName = `solidcraft-web-${version}.zip`;
  let cliName = cliAssetName(version);
  if (!assets.has(cliName) && process.platform === "darwin") {
    cliName = `solidcraft-cli-${version}-macos-universal.zip`;
  }
  const web = assets.get(webName);
  const cli = assets.get(cliName);
  const sums = assets.get("SHA256SUMS.txt");
  if (!web || !cli || !sums) {
    throw new PartframeError(`SolidCraft ${version} lacks required assets (${webName}, ${cliName}, SHA256SUMS.txt)`);
  }
  return { web, cli, sums };
}

export function parseChecksums(text: string): Map<string, string> {
  const result = new Map<string, string>();
  for (const line of text.split(/\r?\n/)) {
    const match = /^([a-fA-F0-9]{64})\s+\*?(.+)$/.exec(line.trim());
    if (match?.[1] && match[2]) result.set(match[2], match[1].toLowerCase());
  }
  if (result.size === 0) throw new ChecksumError("SHA256SUMS.txt contains no checksums");
  return result;
}

export async function sha256File(file: string): Promise<string> {
  const hash = createHash("sha256");
  for await (const chunk of createReadStream(file)) hash.update(chunk as Buffer);
  return hash.digest("hex");
}

export async function downloadVerified(fetchImpl: Fetch, asset: ReleaseAsset, checksums: Map<string, string>, directory: string): Promise<{ file: string; sha256: string }> {
  const expected = checksums.get(asset.name);
  if (!expected) throw new ChecksumError(`SHA256SUMS.txt does not list ${asset.name}`);
  await mkdir(directory, { recursive: true });
  const file = path.join(directory, asset.name);
  const partial = `${file}.partial`;
  const response = await checkedResponse(fetchImpl, asset.browser_download_url);
  if (!response.body) throw new PartframeError(`Empty response downloading ${asset.name}`);
  await pipeline(Readable.fromWeb(response.body as never), createWriteStream(partial, { mode: 0o700 }));
  const actual = await sha256File(partial);
  if (actual !== expected) {
    await rm(partial, { force: true });
    throw new ChecksumError(`Checksum mismatch for ${asset.name}: expected ${expected}, got ${actual}`);
  }
  await rename(partial, file);
  return { file, sha256: actual };
}

export async function findFile(root: string, name: string): Promise<string | undefined> {
  const entries = await readdir(root, { withFileTypes: true });
  for (const entry of entries) {
    const target = path.join(root, entry.name);
    if (entry.isFile() && entry.name === name) return target;
    if (entry.isDirectory()) {
      const found = await findFile(target, name);
      if (found) return found;
    }
  }
  return undefined;
}
