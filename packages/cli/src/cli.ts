#!/usr/bin/env node
// SPDX-FileCopyrightText: 2026 partframe contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

import { realpathSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { bakeProject } from "./bake.js";
import { doctorProject } from "./doctor.js";
import { PartframeError } from "./errors.js";
import { initProject } from "./init.js";
import { updateProject } from "./update.js";
import type { Channel } from "./types.js";

const HELP = `partframe 0.1.0 — SolidCraft configurators

Usage:
  partframe init
  partframe update [--check] [--to <version>] [--channel stable|edge]
  partframe bake [paths…]
  partframe doctor

Exit codes: 0 success, 1 failure/drift, 2 checksum mismatch, 3 unsupported version.
Environment: SOLIDCRAFT_CLI, PARTFRAME_CHROMIUM, GITHUB_TOKEN.
`;

export async function main(argv = process.argv): Promise<number> {
  const args = argv.slice(2);
  const command = args.shift();
  const cwd = process.cwd();
  try {
    switch (command) {
      case "init":
        if (args.length > 0) throw new PartframeError("init takes no arguments");
        await initProject(cwd);
        return 0;
      case "update": {
        let check = false;
        let to: string | undefined;
        let channel: Channel | undefined;
        while (args.length > 0) {
          const flag = args.shift();
          if (flag === "--check") check = true;
          else if (flag === "--to") {
            to = args.shift();
            if (!to) throw new PartframeError("--to requires a version");
          } else if (flag === "--channel") {
            const value = args.shift();
            if (value !== "stable" && value !== "edge") throw new PartframeError("--channel requires stable or edge");
            channel = value;
          } else throw new PartframeError(`Unknown update option: ${flag}`);
        }
        await updateProject({ cwd, check, ...(to ? { to } : {}), ...(channel ? { channel } : {}), log: message => console.log(message) });
        return 0;
      }
      case "bake": {
        const manifests = await bakeProject({ cwd, paths: args });
        console.log(`Baked ${manifests.length} design(s)`);
        return 0;
      }
      case "doctor": {
        if (args.length > 0) throw new PartframeError("doctor takes no arguments");
        const report = await doctorProject(cwd);
        for (const message of report.messages) console.log(message);
        for (const issue of report.issues) console.error(`DRIFT: ${issue}`);
        return report.issues.length === 0 ? 0 : 1;
      }
      case "--help":
      case "-h":
      case undefined:
        console.log(HELP);
        return command ? 0 : 1;
      case "--version":
      case "-v":
        console.log("partframe 0.1.0");
        return 0;
      default:
        throw new PartframeError(`Unknown command: ${command}\n\n${HELP}`);
    }
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    return error instanceof PartframeError ? error.exitCode : 1;
  }
}

// Run only as the entry point. Node resolves symlinks for ES modules, so
// `import.meta.url` is the real path while `argv[1]` may be a path through a
// symlinked directory (`npx`, a pnpm store, macOS's /tmp or /var); compare the
// real paths, or the CLI silently does nothing.
function isEntryPoint(): boolean {
  const invoked = process.argv[1];
  if (!invoked) return false;
  try {
    return realpathSync(invoked) === fileURLToPath(import.meta.url);
  } catch {
    return false;
  }
}

if (isEntryPoint()) {
  process.exitCode = await main();
}
