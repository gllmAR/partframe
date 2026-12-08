// SPDX-FileCopyrightText: 2026 partframe contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

import { describe, expect, it } from "vitest";
import { cliAssetName, fetchRelease, parseChecksums, releaseVersion } from "../src/upstream.js";

describe("upstream release handling", () => {
  it("maps release assets to upstream's platform names", () => {
    expect(cliAssetName("0.58.0", "darwin", "arm64")).toBe("solidcraft-cli-0.58.0-macos-aarch64.zip");
    expect(cliAssetName("0.58.0", "linux", "x64")).toBe("solidcraft-cli-0.58.0-linux-x86_64.tar.gz");
    expect(cliAssetName("0.58.0", "win32", "arm64")).toBe("solidcraft-cli-0.58.0-windows-arm64.zip");
  });

  it("parses checksum manifests and rejects unsupported versions", () => {
    expect(parseChecksums(`${"a".repeat(64)}  asset.zip\n`).get("asset.zip")).toBe("a".repeat(64));
    expect(() => releaseVersion({ tag_name: "v0.56.0", prerelease: false, assets: [] })).toThrow(/supported range/);
    expect(releaseVersion({ tag_name: "v0.58.0", prerelease: false, assets: [] })).toBe("0.58.0");
  });

  it("retries a throttled release request before succeeding", async () => {
    let calls = 0;
    const release = await fetchRelease(async () => {
      calls++;
      return calls < 3
        ? new Response("throttled", { status: 429 })
        : new Response(JSON.stringify({ tag_name: "v0.58.0", prerelease: false, assets: [] }), { status: 200 });
    }, { channel: "stable" });
    expect(release.tag_name).toBe("v0.58.0");
    expect(calls).toBe(3);
  });
});
