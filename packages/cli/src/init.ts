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

export interface InitOptions {
  /** Install the pinned release and bake; tests pass a stub. */
  update?: typeof updateProject;
  /** Write a workflow that calls the reusable bake workflow. */
  workflow?: boolean;
}

/** The workflow `init` writes: bake on every push, with the baked folders as an artifact. */
export const INIT_WORKFLOW = `name: partframe
on:
  push:
    branches: [main]
permissions:
  contents: read
jobs:
  bake:
    uses: gllmAR/partframe/.github/workflows/partframe-site.yml@main
    with:
      artifact-name: baked
`;

export async function initProject(cwd: string, options: InitOptions = {}): Promise<void> {
  await mkdir(cwd, { recursive: true });
  const configFile = path.join(cwd, "partframe.json");
  if (!await exists(configFile)) await writeJson(configFile, DEFAULT_CONFIG);
  if (options.workflow !== false) {
    const workflow = path.join(cwd, ".github", "workflows", "partframe.yml");
    if (!await exists(workflow)) {
      await mkdir(path.dirname(workflow), { recursive: true });
      await writeFile(workflow, INIT_WORKFLOW, "utf8");
    }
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
  const update = options.update ?? updateProject;
  await update({ cwd, log: message => console.log(message) });
}
