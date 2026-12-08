// SPDX-FileCopyrightText: 2026 partframe contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

import { createHash } from "node:crypto";
import { mkdtemp, mkdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cliAssetName } from "../src/upstream.js";

const mocks = vi.hoisted(() => ({ bake: vi.fn(), discover: vi.fn(), smoke: vi.fn() }));
vi.mock("../src/bake.js", () => ({ bakeProject: mocks.bake, discoverParts: mocks.discover }));
vi.mock("../src/smoke.js", () => ({ smokeProject: mocks.smoke }));

import { updateProject } from "../src/update.js";

const WEB_ZIP = Buffer.from("UEsDBBQAAAAIAAdciF0fhxtgCwAAAA0AAAAfAAAAc29saWRjcmFmdC13ZWItOS45LjkvaW5kZXguaHRtbLPJKMnNsbPRB1MAUEsDBBQAAAAIAAdciF0gpr7KBQAAAAMAAAAgAAAAc29saWRjcmFmdC13ZWItOS45LjkvTElDRU5TRS1NSVTz9QwBAFBLAwQUAAAACAAHXIhdwgnj1QgAAAAGAAAAIwAAAHNvbGlkY3JhZnQtd2ViLTkuOS45L0xJQ0VOU0UtQVBBQ0hFcyxITM5IBQBQSwMEFAAAAAgAB1yIXXUS3SYjAAAAIwAAAB8AAABzb2xpZGNyYWZ0LXdlYi05LjkuOS9idWlsZC5qc29uq1YqSy0qzszPU7JSstQDQt2S1OISJR2ltMyc1GIlq+jYWgBQSwECFAMUAAAACAAHXIhdH4cbYAsAAAANAAAAHwAAAAAAAAAAAAAAgAEAAAAAc29saWRjcmFmdC13ZWItOS45LjkvaW5kZXguaHRtbFBLAQIUAxQAAAAIAAdciF0gpr7KBQAAAAMAAAAgAAAAAAAAAAAAAACAAUgAAABzb2xpZGNyYWZ0LXdlYi05LjkuOS9MSUNFTlNFLU1JVFBLAQIUAxQAAAAIAAdciF3CCePVCAAAAAYAAAAjAAAAAAAAAAAAAACAAYsAAABzb2xpZGNyYWZ0LXdlYi05LjkuOS9MSUNFTlNFLUFQQUNIRVBLAQIUAxQAAAAIAAdciF11Et0mIwAAACMAAAAfAAAAAAAAAAAAAACAAdQAAABzb2xpZGNyYWZ0LXdlYi05LjkuOS9idWlsZC5qc29uUEsFBgAAAAAEAAQAOQEAADQBAAAAAA==", "base64");
const CLI_ZIP = Buffer.from("UEsDBBQAAAAAAAAAIQDa3hZCJAAAACQAAAAdAAAAc29saWRjcmFmdC1jbGkvc29saWRjcmFmdC1jbGkjIS9iaW4vc2gKZWNobyBzb2xpZGNyYWZ0LWNsaSA5LjkuOQpQSwECFAMUAAAAAAAAACEA2t4WQiQAAAAkAAAAHQAAAAAAAAAAAAAA7YEAAAAAc29saWRjcmFmdC1jbGkvc29saWRjcmFmdC1jbGlQSwUGAAAAAAEAAQBLAAAAXwAAAAAA", "base64");
const sha = (value: Buffer) => createHash("sha256").update(value).digest("hex");

async function exists(file: string): Promise<boolean> {
  try { await stat(file); return true; } catch { return false; }
}

describe("update transactions", () => {
  let cwd: string;
  let originalLock: string;

  beforeEach(async () => {
    cwd = await mkdtemp(path.join(tmpdir(), "partframe-update-test-"));
    await mkdir(path.join(cwd, "parts"), { recursive: true });
    await mkdir(path.join(cwd, "docs/solidcraft/0.57.0"), { recursive: true });
    await mkdir(path.join(cwd, "parts/out"), { recursive: true });
    await writeFile(path.join(cwd, "parts/part.sc.json"), "fixture");
    await writeFile(path.join(cwd, "docs/solidcraft/0.57.0/marker"), "old web");
    await writeFile(path.join(cwd, "parts/out/marker"), "old bake");
    await writeFile(path.join(cwd, "partframe.json"), JSON.stringify({ parts: ["parts/*.sc.json"], webRoot: "docs/", solidcraftDir: "docs/solidcraft/", bakedDir: "out/", channel: "stable", allowOrigins: ["self"] }));
    originalLock = JSON.stringify({ schema: "partframe.lock/1", solidcraft: "0.57.0", channel: "stable", installed: "docs/solidcraft/0.57.0/", cli: ".partframe/cli/0.57.0/solidcraft-cli", files: [] }, null, 2);
    await writeFile(path.join(cwd, "partframe.lock"), originalLock);
    await writeFile(path.join(cwd, "REUSE.toml"), 'version = 1\n\n[[annotations]]\npath = ["**"]\nprecedence = "closest"\nSPDX-FileCopyrightText = "2026 partframe contributors"\nSPDX-License-Identifier = "AGPL-3.0-or-later"\n');
    mocks.discover.mockResolvedValue([path.join(cwd, "parts/part.sc.json")]);
    mocks.bake.mockImplementation(async options => {
      const destination = options.destination(path.join(cwd, "parts/part.sc.json"), path.join(cwd, "parts/out"));
      await mkdir(destination, { recursive: true });
      await writeFile(path.join(destination, "manifest.json"), "{}");
      return [];
    });
    mocks.smoke.mockResolvedValue(undefined);
  });

  afterEach(async () => {
    vi.clearAllMocks();
    await rm(cwd, { recursive: true, force: true });
  });

  function fakeFetch(badChecksum = false) {
    const cliName = cliAssetName("0.58.0");
    const sums = `${badChecksum ? "0".repeat(64) : sha(WEB_ZIP)}  solidcraft-web-0.58.0.zip\n${sha(CLI_ZIP)}  ${cliName}\n`;
    const release = { tag_name: "v0.58.0", prerelease: false, assets: [
      { name: "solidcraft-web-0.58.0.zip", browser_download_url: "https://test/web.zip", size: WEB_ZIP.length },
      { name: cliName, browser_download_url: "https://test/cli.zip", size: CLI_ZIP.length },
      { name: "SHA256SUMS.txt", browser_download_url: "https://test/sums", size: sums.length },
    ] };
    return async (input: string | URL): Promise<Response> => {
      const url = String(input);
      if (url.includes("/releases/tags/")) return new Response(JSON.stringify(release), { status: 200 });
      if (url.endsWith("/web.zip")) return new Response(WEB_ZIP, { status: 200 });
      if (url.endsWith("/cli.zip")) return new Response(CLI_ZIP, { status: 200 });
      if (url.endsWith("/sums")) return new Response(sums, { status: 200 });
      return new Response("not found", { status: 404 });
    };
  }

  async function expectUnchanged() {
    expect(await readFile(path.join(cwd, "partframe.lock"), "utf8")).toBe(originalLock);
    expect(await readFile(path.join(cwd, "docs/solidcraft/0.57.0/marker"), "utf8")).toBe("old web");
    expect(await readFile(path.join(cwd, "parts/out/marker"), "utf8")).toBe("old bake");
    expect(await exists(path.join(cwd, "docs/solidcraft/0.58.0"))).toBe(false);
    expect(await exists(path.join(cwd, "partframe.web.json"))).toBe(false);
    expect(await exists(path.join(cwd, "docs/partframe.web.json"))).toBe(false);
  }

  it("leaves the site unchanged after a checksum mismatch", async () => {
    await expect(updateProject({ cwd, to: "0.58.0", fetch: fakeFetch(true) })).rejects.toMatchObject({ exitCode: 2 });
    await expectUnchanged();
    expect(mocks.bake).not.toHaveBeenCalled();
    expect(mocks.smoke).not.toHaveBeenCalled();
  });

  it("leaves the site unchanged after a failed embed smoke test", async () => {
    mocks.smoke.mockRejectedValue(new Error("injected smoke failure"));
    await expect(updateProject({ cwd, to: "0.58.0", fetch: fakeFetch() })).rejects.toThrow("injected smoke failure");
    await expectUnchanged();
    expect(mocks.bake).toHaveBeenCalledOnce();
  });

  it("commits web, CLI, bake, lock and license files after all checks pass", async () => {
    const lock = await updateProject({ cwd, to: "0.58.0", fetch: fakeFetch() });
    expect(lock?.solidcraft).toBe("0.58.0");
    expect(await exists(path.join(cwd, "docs/solidcraft/0.58.0/index.html"))).toBe(true);
    expect(await exists(path.join(cwd, ".partframe/cli/0.58.0"))).toBe(true);
    expect(await exists(path.join(cwd, "parts/out/manifest.json"))).toBe(true);
    expect(await readFile(path.join(cwd, "LICENSES/MIT.txt"), "utf8")).toBe("MIT");
    expect(await readFile(path.join(cwd, "partframe.lock"), "utf8")).toContain("0.58.0");
  });

  it("reinstalls the host CLI when the lock was written on another platform", async () => {
    const foreign = process.platform === "win32" ? "linux-x86_64.tar.gz" : "windows-x64.zip";
    const lockedCli = path.join(cwd, ".partframe/cli/0.58.0/solidcraft-cli");
    await mkdir(path.dirname(lockedCli), { recursive: true });
    await writeFile(lockedCli, "a CLI of another platform");
    await writeFile(path.join(cwd, "partframe.lock"), JSON.stringify({
      schema: "partframe.lock/1",
      solidcraft: "0.58.0",
      channel: "stable",
      installed: "docs/solidcraft/0.58.0/",
      cli: ".partframe/cli/0.58.0/solidcraft-cli",
      files: [{ name: `solidcraft-cli-0.58.0-${foreign}`, sha256: "a".repeat(64) }],
    }, null, 2));

    const log: string[] = [];
    const lock = await updateProject({ cwd, to: "0.58.0", fetch: fakeFetch(), log: message => log.push(message) });
    expect(lock?.files.map(file => file.name)).toContain(cliAssetName("0.58.0"));
    expect(lock?.files.map(file => file.name).some(name => name.includes(foreign))).toBe(false);
    expect(log.join("\n")).toMatch(/Reinstalling 0\.58\.0 for this host/);
    expect(mocks.bake).toHaveBeenCalled();
    expect(mocks.smoke).toHaveBeenCalled();
  });

  it("explains a platform mismatch in --check instead of reporting up to date", async () => {
    const foreign = process.platform === "win32" ? "linux-x86_64.tar.gz" : "windows-x64.zip";
    await writeFile(path.join(cwd, "partframe.lock"), JSON.stringify({
      schema: "partframe.lock/1",
      solidcraft: "0.58.0",
      channel: "stable",
      installed: "docs/solidcraft/0.58.0/",
      cli: ".partframe/cli/0.58.0/solidcraft-cli",
      files: [{ name: `solidcraft-cli-0.58.0-${foreign}`, sha256: "a".repeat(64) }],
    }, null, 2));
    const log: string[] = [];
    expect(await updateProject({ cwd, to: "0.58.0", check: true, fetch: fakeFetch(), log: message => log.push(message) })).toBeUndefined();
    expect(log.join("\n")).toMatch(/installed for another platform/);
    expect(log.join("\n")).not.toMatch(/up to date/);
  });

  it("writes one page manifest per served root, with site-relative build and bake paths", async () => {
    await updateProject({ cwd, to: "0.58.0", fetch: fakeFetch() });
    const root = JSON.parse(await readFile(path.join(cwd, "partframe.web.json"), "utf8"));
    expect(root).toEqual({ schema: "partframe.web/1", solidcraft: "0.58.0", base: "docs/solidcraft/0.58.0/", baked: "out/" });
    const webRoot = JSON.parse(await readFile(path.join(cwd, "docs/partframe.web.json"), "utf8"));
    expect(webRoot).toEqual({ schema: "partframe.web/1", solidcraft: "0.58.0", base: "solidcraft/0.58.0/", baked: "out/" });
  });
});
