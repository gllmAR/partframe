// SPDX-FileCopyrightText: 2026 partframe contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

import { readFile } from "node:fs/promises";
import { expect, test } from "@playwright/test";

// P1.2: the baked outputs a reader can take without SolidCraft. Every upgraded
// Markdown link keeps a caption that is a plain download, and the bytes are the
// bake's own — partframe renders and re-encodes nothing.

interface Expected {
  file: string;
  /** Magic bytes at offset 0, as latin1, when the format has any. */
  magic?: string;
  /** Text the file must contain, for formats whose header is not enough. */
  contains?: string;
  /** Binary STL: 80-byte header, uint32 triangle count, 50 bytes each. */
  binaryStl?: boolean;
}

const OUTPUTS: Expected[] = [
  { file: "default.glb", magic: "glTF" },
  { file: "small.step", magic: "ISO-10303-21;" },
  { file: "small.stl", binaryStl: true },
  { file: "small.3mf", magic: "PK" },
  { file: "sheet-1.svg", magic: "<?xml", contains: "<svg" },
  { file: "sheet-1.pdf", magic: "%PDF-" },
];

test("baked models, meshes and sheets download unchanged", async ({ page }) => {
  await page.goto("/examples/site/docsify.html", { waitUntil: "domcontentloaded" });
  await expect(page.locator("figure[data-partframe-linked]")).toHaveCount(7, { timeout: 60_000 });

  for (const output of OUTPUTS) {
    const caption = page.locator(`figure figcaption a[href$="${output.file}"]`);
    await expect(caption, `${output.file} caption`).toHaveCount(1);
    await expect(caption).toHaveAttribute("download", "");

    const [download] = await Promise.all([page.waitForEvent("download"), caption.click()]);
    expect(download.suggestedFilename(), `${output.file} name`).toBe(output.file);
    const bytes = await readFile(await download.path());

    if (output.binaryStl) {
      expect(bytes.byteLength, "binary STL has a header and a triangle table").toBeGreaterThan(84);
      expect(84 + bytes.readUInt32LE(80) * 50, "binary STL triangle table length").toBe(bytes.byteLength);
      continue;
    }
    expect(bytes.byteLength, `${output.file} is not empty`).toBeGreaterThan(80);
    if (output.magic) {
      expect(bytes.subarray(0, output.magic.length).toString("latin1"), `${output.file} magic`).toBe(output.magic);
    }
    if (output.contains) expect(bytes.toString("utf8"), `${output.file} content`).toContain(output.contains);
  }
});

test("drawing links mount a document and keep a download", async ({ page }) => {
  await page.goto("/examples/site/docsify.html", { waitUntil: "domcontentloaded" });
  const svg = page.locator("figure[data-partframe-linked] > object[data$='sheet-1.svg']");
  const pdf = page.locator("figure[data-partframe-linked] > object[data$='sheet-1.pdf']");
  await expect(svg).toHaveAttribute("type", "image/svg+xml");
  await expect(pdf).toHaveAttribute("type", "application/pdf");
  await expect(page.locator("figure:has(object[data$='sheet-1.svg']) figcaption a")).toHaveAttribute("download", "");
  await expect(page.locator("figure:has(object[data$='sheet-1.pdf']) figcaption a")).toHaveAttribute("download", "");
});

test("a design still offers its download when the viewer cannot mount", async ({ page }) => {
  // The caption is part of the plugin's markup, not of the element: a page with
  // no SolidCraft build installed can still hand over the native design.
  await page.route("**/partframe.web.json", route => route.fulfill({ status: 404, body: "" }));
  await page.goto("/examples/site/docsify.html", { waitUntil: "domcontentloaded" });
  const caption = page.locator("figure figcaption a[href$='plate.sc.json']");
  await expect(caption).toHaveAttribute("download", "");
  const [download] = await Promise.all([page.waitForEvent("download"), caption.click()]);
  expect(download.suggestedFilename()).toBe("plate.sc.json");
  const bytes = await readFile(await download.path());
  expect(JSON.parse(bytes.toString("utf8")).format).toMatch(/^solidcraft\/\d+$/);
});
