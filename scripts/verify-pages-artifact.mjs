#!/usr/bin/env node
// SPDX-FileCopyrightText: 2026 partframe contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
//
// Guard for the Pages artifact allow-list (roadmap P0.1): the deployment copies
// an explicit list of paths, never the repository. This reads that list from
// `.github/workflows/pages.yml` and fails when a required path is missing, when a
// path does not exist (so a rename is caught before deploy), or when a generated
// or forbidden path slipped in — node_modules, .git, .partframe, test output.
//
//   node scripts/verify-pages-artifact.mjs

import assert from "node:assert/strict";
import { readFile, stat } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const workflow = await readFile(path.join(root, ".github/workflows/pages.yml"), "utf8");

const copies = [...workflow.matchAll(/cp -a ([^\n]+?) \/tmp\/partframe-site\//g)].map(match => match[1].split(/\s+/).filter(Boolean));
assert.ok(copies.length >= 2, "the Pages workflow no longer copies into /tmp/partframe-site; update this check");

const copied = copies.flat();
const required = ["index.html", "README.md", "_sidebar.md", "_navbar.md", "theme.css", "sitemap.xml", "partframe.web.json", "docs", "examples", "favicon", "medias", "LICENSE", "LICENSES", "packages/element/dist", "packages/docsify/dist"];
for (const entry of required) assert.ok(copied.includes(entry), `the artifact no longer includes ${entry}`);

const forbidden = /(^|\/)(node_modules|\.git|\.partframe|\.partframe-staging-[^/]*|test-results|test-output|release|dist\/.*\.map)(\/|$)/;
for (const entry of copied) assert.ok(!forbidden.test(entry), `the artifact must not publish ${entry}`);

for (const entry of copied) {
  const target = path.join(root, entry);
  await stat(target).catch(() => { throw new Error(`the artifact copies ${entry}, which does not exist`); });
}

console.log(`Pages allow-list: ${copied.length} paths copied, all present, no generated output or repository metadata`);
