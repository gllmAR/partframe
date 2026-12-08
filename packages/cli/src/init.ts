// SPDX-FileCopyrightText: 2026 partframe contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { writeJson } from "./config.js";
import { updateProject } from "./update.js";
import { DEFAULT_CONFIG } from "./types.js";

async function exists(file: string): Promise<boolean> {
  try { await readFile(file); return true; } catch { return false; }
}

export async function initProject(cwd: string): Promise<void> {
  await mkdir(cwd, { recursive: true });
  const configFile = path.join(cwd, "partframe.json");
  if (!await exists(configFile)) await writeJson(configFile, DEFAULT_CONFIG);
  const pipeline = path.join(cwd, ".woodpecker.yml");
  if (!await exists(pipeline)) {
    await writeFile(pipeline, "steps:\n  bake:\n    image: codeberg.org/gllm/partframe-ci:latest\n    commands:\n      - partframe bake\n      - partframe doctor\n", "utf8");
  }
  const attributes = path.join(cwd, ".gitattributes");
  const current = await readFile(attributes, "utf8").catch(() => "");
  const lines = ["*.sc diff=solidcraft", "*.sc.json diff=solidcraft", "*.scdwg diff=solidcraft"];
  const missing = lines.filter(line => !current.split(/\r?\n/).includes(line));
  if (missing.length > 0) await writeFile(attributes, `${current}${current && !current.endsWith("\n") ? "\n" : ""}${missing.join("\n")}\n`);
  const reuse = path.join(cwd, "REUSE.toml");
  if (!await exists(reuse)) {
    await writeFile(reuse, 'version = 1\n\n[[annotations]]\npath = ["**"]\nprecedence = "closest"\nSPDX-FileCopyrightText = "2026 partframe contributors"\nSPDX-License-Identifier = "AGPL-3.0-or-later"\n');
  }
  await mkdir(path.join(cwd, "LICENSES"), { recursive: true });
  await updateProject({ cwd, log: message => console.log(message) });
}
