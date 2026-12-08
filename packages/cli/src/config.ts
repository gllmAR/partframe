// SPDX-FileCopyrightText: 2026 partframe contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { DEFAULT_CONFIG } from "./types.js";
import type { PartframeLock, ProjectConfig } from "./types.js";

export async function readJson<T>(file: string): Promise<T> {
  return JSON.parse(await readFile(file, "utf8")) as T;
}

export async function writeJson(file: string, value: unknown): Promise<void> {
  await writeFile(file, `${JSON.stringify(value, null, 2)}\n`, "utf8");
}

export async function loadConfig(cwd: string): Promise<ProjectConfig> {
  const file = path.join(cwd, "partframe.json");
  const input = await readJson<Partial<ProjectConfig>>(file);
  const config = { ...DEFAULT_CONFIG, ...input };
  if (config.channel !== "stable" && config.channel !== "edge") {
    throw new Error(`Invalid channel ${JSON.stringify(config.channel)}; use stable or edge`);
  }
  for (const key of ["parts", "allowOrigins"] as const) {
    if (!Array.isArray(config[key]) || config[key].some(value => typeof value !== "string")) {
      throw new Error(`partframe.json: ${key} must be an array of strings`);
    }
  }
  for (const key of ["webRoot", "solidcraftDir", "bakedDir"] as const) {
    if (typeof config[key] !== "string" || config[key].length === 0) {
      throw new Error(`partframe.json: ${key} must be a non-empty path`);
    }
  }
  return config;
}

export async function loadLock(cwd: string): Promise<PartframeLock> {
  const lock = await readJson<PartframeLock>(path.join(cwd, "partframe.lock"));
  if (lock.schema !== "partframe.lock/1" || typeof lock.solidcraft !== "string") {
    throw new Error("partframe.lock has an unsupported schema");
  }
  return lock;
}

export function resolveProjectPath(cwd: string, value: string): string {
  const resolved = path.resolve(cwd, value);
  const relative = path.relative(cwd, resolved);
  if (relative === ".." || relative.startsWith(`..${path.sep}`) || path.isAbsolute(relative)) {
    throw new Error(`Project path escapes the project root: ${value}`);
  }
  return resolved;
}

export function projectRelative(cwd: string, value: string): string {
  return path.relative(cwd, value).split(path.sep).join("/");
}
