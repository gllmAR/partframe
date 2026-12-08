// SPDX-FileCopyrightText: 2026 partframe contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

import { mkdir, mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { doctorProject } from "../src/doctor.js";

async function project(lock: unknown): Promise<string> {
  const cwd = await mkdtemp(path.join(tmpdir(), "partframe-doctor-"));
  await mkdir(path.join(cwd, "docs/solidcraft/0.58.0"), { recursive: true });
  await mkdir(path.join(cwd, "parts"), { recursive: true });
  await writeFile(path.join(cwd, "partframe.json"), JSON.stringify({
    parts: ["parts/**/*.sc.json"],
    webRoot: "docs/",
    solidcraftDir: "docs/solidcraft/",
    bakedDir: "out/",
    channel: "stable",
    allowOrigins: ["self"],
  }));
  const installed = path.join(cwd, "docs/solidcraft/0.58.0");
  await writeFile(path.join(installed, "build.json"), JSON.stringify({ version: "0.58.0", files: [] }));
  for (const notice of ["LICENSE-MIT", "LICENSE-APACHE", "NOTICE", "THIRD-PARTY-LICENSES.txt"]) {
    await writeFile(path.join(installed, notice), "test fixture");
  }
  await writeFile(path.join(cwd, "partframe.lock"), JSON.stringify(lock, null, 2));
  return cwd;
}

function lock(cliArchive: string) {
  return {
    schema: "partframe.lock/1",
    solidcraft: "0.58.0",
    channel: "stable",
    installed: "docs/solidcraft/0.58.0/",
    cli: ".partframe/cli/0.58.0/solidcraft-cli",
    files: [{ name: "solidcraft-web-0.58.0.zip", sha256: "a".repeat(64) }, { name: cliArchive, sha256: "a".repeat(64) }],
  };
}

describe("doctor platform drift", () => {
  it("names a lock written on another platform and does not claim health", async () => {
    const foreign = process.platform === "win32" ? "linux-x86_64.tar.gz" : "windows-x64.zip";
    const report = await doctorProject(await project(lock(`solidcraft-cli-0.58.0-${foreign}`)));
    expect(report.issues.join("\n")).toMatch(/CLI platform drift: the lock records .+, but this host is \w+/);
    expect(report.issues.join("\n")).toMatch(/run partframe update/);
    expect(report.messages).not.toContain("No drift or stale baked assets found");
  });

  it("accepts a lock whose CLI archive is the host's", async () => {
    const host = process.platform === "darwin" ? "macos-universal.zip" : process.platform === "win32" ? "windows-x64.zip" : "linux-x86_64.tar.gz";
    const report = await doctorProject(await project(lock(`solidcraft-cli-0.58.0-${host}`)));
    expect(report.issues.join("\n")).not.toMatch(/CLI platform drift/);
  });
});
