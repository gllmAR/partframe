// SPDX-FileCopyrightText: 2026 partframe contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

import { expect, test } from "@playwright/test";

test("the documentation mounts fences and upgrades links", async ({ page }) => {
  await page.goto("/index.html#/docs/", { waitUntil: "domcontentloaded" });
  await expect(page.locator(".markdown-section h1")).toHaveText("Documentation", { timeout: 60_000 });
  const plate = page.locator("part-frame#docs-plate");
  await expect(plate).toHaveCount(1);
  await expect(plate).toHaveAttribute("src", "examples/parts/plate/plate.sc.json");
  await expect(plate).toHaveAttribute("preset", "Small");
  await expect(plate).toHaveAttribute("params", "length width thickness bore_d");
  expect(await plate.getAttribute("loading")).toBeNull();
  await expect(page.locator("part-frame#docs-standoff")).toHaveAttribute("preset", "M4");
  await expect(page.locator("part-frame#docs-standoff")).toHaveAttribute("loading", "interaction");
  await expect(page.locator("part-frame#docs-bracket")).toHaveAttribute("mode", "view");
  await expect(page.locator("part-frame#docs-bracket")).toHaveAttribute("chrome", "minimal");
  await expect(page.locator("part-frame")).toHaveCount(6);
  expect(await page.evaluate(() => Boolean(customElements.get("part-frame")))).toBe(true);
  expect(await page.evaluate(() => (window as { $docsify?: { partframe?: unknown } }).$docsify?.partframe)).toBeUndefined();
  for (const id of ["docs-plate", "docs-standoff", "docs-bracket"]) {
    const element = page.locator(`part-frame#${id}`);
    expect(await element.getAttribute("solidcraft")).toBeNull();
    expect(await element.getAttribute("baked")).toBeNull();
  }
  await expect(page.locator("part-frame#docs-bracket").locator("iframe[data-partframe-solidcraft]")).toHaveCount(0);
});

test("the documentation upgrades ordinary Markdown links", async ({ page }) => {
  await page.goto("/index.html#/docs/", { waitUntil: "domcontentloaded" });
  await expect(page.locator(".markdown-section h1")).toHaveText("Documentation", { timeout: 60_000 });
  const linked = page.locator("figure[data-partframe-linked]");
  await expect(linked).toHaveCount(6);
  expect(await page.locator("figure[data-partframe-linked] > part-frame").first().getAttribute("solidcraft")).toBeNull();
  await expect(page.locator("figure[data-partframe-linked] > part-frame[mode='configure']")).toHaveCount(1);
  await expect(page.locator("figure[data-partframe-linked] > part-frame[mode='view']")).toHaveCount(2);
  await expect(page.locator("figure[data-partframe-linked] > model-viewer")).toHaveCount(1);
  await expect(page.locator("figure[data-partframe-linked] > object")).toHaveCount(2);
});

test("the documentation shows a hash-checked preview", async ({ page }) => {
  await page.goto("/index.html#/docs/", { waitUntil: "domcontentloaded" });
  await expect(page.locator("part-frame#docs-plate model-viewer[data-partframe-preview]")).toHaveCount(1, { timeout: 300_000 });
});

test("the documentation opens its preset and preserves the route in state", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", error => errors.push(error.message));
  await page.goto("/index.html#/docs/", { waitUntil: "domcontentloaded" });
  const plate = page.locator("part-frame#docs-plate");
  await plate.scrollIntoViewIfNeeded();
  await expect(plate.locator("iframe[data-partframe-solidcraft]")).toHaveCount(1, { timeout: 300_000 });
  await expect(plate.locator("input[name='length']")).toHaveValue("70 mm", { timeout: 300_000 });
  await expect.poll(() => page.evaluate(() => location.hash)).toMatch(/^#\/docs\/\?/);
  const hash = await page.evaluate(() => location.hash);
  const state = new URLSearchParams(hash.slice(hash.indexOf("?") + 1));
  expect(state.get("docs-plate.row")).toBe("Small");
  expect(state.get("docs-plate.length")).toBe("70 mm");
  expect(errors).toEqual([]);
});

test("the documentation restores configurator state on reload", async ({ page }) => {
  await page.goto("/index.html#/docs/", { waitUntil: "domcontentloaded" });
  const plate = page.locator("part-frame#docs-plate");
  await plate.scrollIntoViewIfNeeded();
  await expect(plate.locator("input[name='length']")).toHaveValue("70 mm", { timeout: 300_000 });
  const hash = await page.evaluate(() => location.hash);
  await page.goto(`/index.html${hash}`, { waitUntil: "domcontentloaded" });
  await expect(page.locator(".markdown-section h1")).toHaveText("Documentation", { timeout: 60_000 });
  const restored = page.locator("part-frame#docs-plate");
  await restored.scrollIntoViewIfNeeded();
  await expect(restored.locator("input[name='length']")).toHaveValue("70 mm", { timeout: 300_000 });
});
