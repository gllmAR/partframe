// SPDX-FileCopyrightText: 2026 partframe contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

import { expect, test } from "@playwright/test";

test("one classic script mounts fences and ordinary Markdown links", async ({ page }) => {
  await page.addInitScript(() => document.addEventListener("pf-error", event => console.error("pf-error", JSON.stringify((event as CustomEvent).detail)), true));
  page.on("pageerror", error => console.error("docsify error:", error.message));
  page.on("console", message => { if (message.type() === "error") console.error("docsify console:", message.text()); });
  await page.goto("/examples/site/docsify.html", { waitUntil: "domcontentloaded" });
  await expect(page.locator("script[src='../../packages/docsify/dist/index.js']")).not.toHaveAttribute("type", "module");
  await expect(page.locator("figure[data-partframe-linked]")).toHaveCount(6, { timeout: 60_000 });
  await expect(page.locator("part-frame")).toHaveCount(4);
  await expect(page.locator("part-frame[mode='view']")).toHaveCount(2);
  await expect(page.locator("figure > model-viewer")).toHaveCount(1);
  await expect(page.locator("figure > object")).toHaveCount(2);

  const frame = page.locator("part-frame").first();
  await expect(frame).toHaveAttribute("src", "../parts/plate/plate.sc.json");
  await expect(frame).toHaveAttribute("preset", "Small");
  await expect(frame.locator("iframe[data-partframe-solidcraft]")).toHaveCount(1, { timeout: 300_000 });
  await expect(frame.locator("input[name='length']")).toHaveValue("70 mm", { timeout: 300_000 });
  // docsify owns the fragment path, so the element writes its namespaced state
  // as that path's query (`#/?part.row=Small`) instead of replacing the route.
  await expect.poll(() => page.evaluate(() => {
    const hash = location.hash.slice(1);
    const query = hash.startsWith("/") ? hash.slice(hash.indexOf("?") + 1) : hash;
    return new URLSearchParams(query).get("part.row");
  })).toBe("Small");
});
