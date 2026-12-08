// SPDX-FileCopyrightText: 2026 partframe contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

import { execFile } from "node:child_process";
import { access } from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";
import { loadLock } from "./config.js";
import { PartframeError } from "./errors.js";

const exec = promisify(execFile);

export async function runSolidcraft(cliPath: string, args: string[], cwd: string): Promise<string> {
  try {
    const { stdout } = await exec(cliPath, args, {
      cwd,
      encoding: "utf8",
      maxBuffer: 64 * 1024 * 1024,
      env: { ...process.env, SOLIDCRAFT_GPU: process.env.SOLIDCRAFT_GPU ?? "auto" },
    });
    return stdout;
  } catch (error) {
    const detail = typeof error === "object" && error !== null
      ? String("stderr" in error && error.stderr ? error.stderr : "message" in error ? error.message : error)
      : String(error);
    throw new PartframeError(`solidcraft-cli ${args.join(" ")} failed:\n${detail.trim()}`, 1, { cause: error });
  }
}

export async function solidcraftVersion(cliPath: string): Promise<string> {
  const output = (await runSolidcraft(cliPath, ["--version"], process.cwd())).trim();
  const match = /solidcraft-cli\s+(\S+)/.exec(output);
  if (!match?.[1]) throw new PartframeError(`Cannot parse solidcraft-cli version: ${output}`);
  return match[1];
}

export async function resolveCli(cwd: string, explicit?: string): Promise<string> {
  if (explicit) return path.resolve(explicit);
  if (process.env.SOLIDCRAFT_CLI) return path.resolve(process.env.SOLIDCRAFT_CLI);
  try {
    const lock = await loadLock(cwd);
    const candidate = path.resolve(cwd, lock.cli);
    await access(candidate);
    return candidate;
  } catch {
    return "solidcraft-cli";
  }
}
