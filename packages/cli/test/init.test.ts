// SPDX-FileCopyrightText: 2026 partframe contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

import { mkdir, mkdtemp, readFile, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import { INIT_WORKFLOW, initProject } from "../src/init.js";

async function write(file: string, content: string): Promise<void> {
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, content, "utf8");
}

async function load(file: string): Promise<string> {
  return await readFile(file, "utf8");
}

describe("partframe init", () => {
  it("writes the GitHub bake workflow, config, gitattributes and REUSE, then updates", async () => {
    const cwd = await mkdtemp(path.join(tmpdir(), "partframe-init-"));
    const update = vi.fn(async () => undefined);
    await initProject(cwd, { update });

    expect(await load(path.join(cwd, ".github/workflows/partframe.yml"))).toBe(INIT_WORKFLOW);
    expect(await load(path.join(cwd, ".github/workflows/partframe.yml"))).toContain("gllmAR/partframe/.github/workflows/partframe-site.yml@main");
    expect(JSON.parse(await load(path.join(cwd, "partframe.json")))).toMatchObject({ webRoot: "docs/", solidcraftDir: "docs/solidcraft/", channel: "stable" });
    expect((await load(path.join(cwd, ".gitattributes"))).split("\n")).toEqual(
      expect.arrayContaining(["*.sc diff=solidcraft", "*.sc.json diff=solidcraft", "*.scdwg diff=solidcraft"]),
    );
    expect(await load(path.join(cwd, "REUSE.toml"))).toContain("SPDX-License-Identifier = \"AGPL-3.0-or-later\"");
    expect((await stat(path.join(cwd, "LICENSES"))).isDirectory()).toBe(true);
    expect(update).toHaveBeenCalledOnce();
    expect(update.mock.calls[0]?.[0]).toMatchObject({ cwd });
  });

  it("keeps what already exists and never duplicates a line", async () => {
    const cwd = await mkdtemp(path.join(tmpdir(), "partframe-init-"));
    await write(path.join(cwd, "partframe.json"), '{"parts":["parts/*.sc.json"],"webRoot":"public/","solidcraftDir":"public/solidcraft/","bakedDir":"out/","channel":"edge","allowOrigins":["self"]}\n');
    await write(path.join(cwd, ".gitattributes"), "*.sc diff=solidcraft\n");
    await write(path.join(cwd, ".github/workflows/partframe.yml"), "# mine\n");

    const update = vi.fn(async () => undefined);
    await initProject(cwd, { update });
    await initProject(cwd, { update });

    expect(JSON.parse(await load(path.join(cwd, "partframe.json"))).channel).toBe("edge");
    expect(await load(path.join(cwd, ".github/workflows/partframe.yml"))).toBe("# mine\n");
    const attributes = (await load(path.join(cwd, ".gitattributes"))).split("\n").filter(Boolean);
    expect(attributes.filter(line => line === "*.sc diff=solidcraft")).toHaveLength(1);
    expect(attributes).toEqual(expect.arrayContaining(["*.sc.json diff=solidcraft", "*.scdwg diff=solidcraft"]));
    expect(update).toHaveBeenCalledTimes(2);
  });

  it("can skip the workflow for a repository that deploys its own way", async () => {
    const cwd = await mkdtemp(path.join(tmpdir(), "partframe-init-"));
    await initProject(cwd, { update: vi.fn(async () => undefined), workflow: false });
    await expect(stat(path.join(cwd, ".github"))).rejects.toThrow();
  });
});
