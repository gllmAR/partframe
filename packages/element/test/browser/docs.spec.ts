// SPDX-FileCopyrightText: 2026 partframe contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

import { expect, test } from "@playwright/test";

// The documentation site itself: docsify renders docs/README.md, docsify-partframe
// mounts one <part-frame> per `part-frame` fence and upgrades ordinary design and
// drawing links. Nothing here is a fixture page — it is the site that ships.
test("the documentation mounts its configurators from fences and links", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", error => errors.push(error.message));
  await page.goto("/index.html#/docs/", { waitUntil: "domcontentloaded" });
  await expect(page.locator(".markdown-section h1")).toHaveText("Documentation", { timeout: 60_000 });

  // One element per fence, with the fence's attributes, and the plugin's
  // allow-list in force: nothing outside `src … id` reaches the element.
  const plate = page.locator("part-frame#docs-plate");
  await expect(plate).toHaveCount(1);
  await expect(plate).toHaveAttribute("src", "examples/parts/plate/plate.sc.json");
  await expect(plate).toHaveAttribute("preset", "Small");
  await expect(plate).toHaveAttribute("params", "length width thickness bore_d");
  // No `loading`: the element's default is visibility, which is what this fence wants.
  expect(await plate.getAttribute("loading")).toBeNull();
  await expect(page.locator("part-frame#docs-standoff")).toHaveAttribute("preset", "M4");
  await expect(page.locator("part-frame#docs-standoff")).toHaveAttribute("loading", "interaction");
  await expect(page.locator("part-frame#docs-bracket")).toHaveAttribute("mode", "view");
  // Three fences, plus the design and the STEP file that ordinary links mounted.
  await expect(page.locator("part-frame")).toHaveCount(5);

  // The element is the site's own bundle: it upgraded in place, and the
  // interaction-loading elements wait for a click instead of opening a frame.
  expect(await page.evaluate(() => Boolean(customElements.get("part-frame")))).toBe(true);

  // Nothing is configured per site: the page loads one script, sets no
  // $docsify.partframe options, and no element carries a path to the build or
  // to the baked folder. Both come from the manifest the CLI wrote.
  expect(await page.evaluate(() => (window as { $docsify?: { partframe?: unknown } }).$docsify?.partframe)).toBeUndefined();
  for (const id of ["docs-plate", "docs-standoff", "docs-bracket"]) {
    const element = page.locator(`part-frame#${id}`);
    expect(await element.getAttribute("solidcraft")).toBeNull();
    expect(await element.getAttribute("baked")).toBeNull();
  }
  await expect(page.locator("part-frame#docs-bracket").locator("iframe[data-partframe-solidcraft]")).toHaveCount(0);

  // Ordinary Markdown links became viewers: a design mounts the configurator,
  // a GLB mounts model-viewer, a sheet becomes an object with a download link.
  const linked = page.locator("figure[data-partframe-linked]");
  await expect(linked).toHaveCount(5);
  expect(await page.locator("figure[data-partframe-linked] > part-frame").first().getAttribute("solidcraft")).toBeNull();
  await expect(page.locator("figure[data-partframe-linked] > part-frame[mode='configure']")).toHaveCount(1);
  await expect(page.locator("figure[data-partframe-linked] > part-frame[mode='view']")).toHaveCount(1);
  await expect(page.locator("figure[data-partframe-linked] > model-viewer")).toHaveCount(1);
  await expect(page.locator("figure[data-partframe-linked] > object")).toHaveCount(2);

  // The visible configurator opens SolidCraft on its preset.
  // The default baked folder is the design's own `out/`: the preview appears
  // before SolidCraft boots, and only while its manifest hash matches (R10).
  await expect(plate.locator("model-viewer[data-partframe-preview]")).toHaveCount(1, { timeout: 60_000 });
  await plate.scrollIntoViewIfNeeded();
  await expect(plate.locator("iframe[data-partframe-solidcraft]")).toHaveCount(1, { timeout: 180_000 });
  await expect(plate.locator("input[name='length']")).toHaveValue("70 mm", { timeout: 180_000 });

  // The fragment keeps docsify's route in front of the element's own state.
  await expect.poll(() => page.evaluate(() => location.hash)).toMatch(/^#\/docs\/\?/);
  const hash = await page.evaluate(() => location.hash);
  const state = new URLSearchParams(hash.slice(hash.indexOf("?") + 1));
  expect(state.get("docs-plate.row")).toBe("Small");
  expect(state.get("docs-plate.length")).toBe("70 mm");

  // Reloading the captured URL renders this page again, with the same value:
  // the route survived, and the element read its state back out of the query.
  await page.goto(`/index.html${hash}`, { waitUntil: "domcontentloaded" });
  await expect(page.locator(".markdown-section h1")).toHaveText("Documentation", { timeout: 60_000 });
  const restored = page.locator("part-frame#docs-plate");
  await restored.scrollIntoViewIfNeeded();
  await expect(restored.locator("input[name='length']")).toHaveValue("70 mm", { timeout: 180_000 });
  expect(errors).toEqual([]);
});
