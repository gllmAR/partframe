// SPDX-FileCopyrightText: 2026 partframe contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { cp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { expect, test } from "@playwright/test";

const exec = promisify(execFile);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../..");

async function events(page: import("@playwright/test").Page) {
  await page.addInitScript(() => {
    const records: Array<{ type: string; id: string; detail: unknown }> = [];
    Object.assign(window, { __partframeEvents: records });
    for (const type of ["pf-ready", "pf-change", "pf-error", "pf-commit"]) {
      document.addEventListener(type, event => {
        const custom = event as CustomEvent;
        records.push({ type, id: (custom.target as HTMLElement).id, detail: custom.detail });
      }, true);
    }
  });
}

async function eventRecords(page: import("@playwright/test").Page) {
  return await page.evaluate(() => (window as unknown as { __partframeEvents: Array<{ type: string; id: string; detail: Record<string, unknown> }> }).__partframeEvents);
}

test("complete element workflow on two elements", async ({ page }) => {
  const source = path.join(root, "examples/parts/plate/plate.sc.json");
  const sourceHash = createHash("sha256").update(await readFile(source)).digest("hex");
  await events(page);
  const errors: string[] = [];
  page.on("pageerror", error => errors.push(error.message));
  await page.goto("/examples/site/", { waitUntil: "domcontentloaded" });

  await expect.poll(async () => (await eventRecords(page)).some(event => event.type === "pf-ready" && event.id === "plate"), { timeout: 300_000 }).toBe(true);
  await expect(page.locator("part-frame#plate iframe[data-partframe-solidcraft]")).toHaveCount(1);
  await expect(page.locator("part-frame#bracket iframe[data-partframe-solidcraft]")).toHaveCount(0);
  // The preview stays the viewer: a small chip opens SolidCraft, it does not
  // cover the model or block orbiting.
  const chip = page.locator("part-frame#bracket .pf-open");
  await expect(chip).toBeVisible();
  await expect(chip).toHaveText(/Open in SolidCraft/);
  const preview = page.locator("part-frame#bracket model-viewer[data-partframe-preview]");
  await expect(preview).toHaveCount(1);
  await expect(preview).toHaveAttribute("camera-controls", "");
  const box = await chip.boundingBox();
  expect(box?.width ?? 0).toBeLessThan(260);

  // The preview is usable without a mouse: the stage is focusable, described,
  // and orbits/zooms from the keyboard while SolidCraft is not loaded.
  const stage = page.locator("part-frame#bracket .pf-stage");
  await expect(stage).toHaveAttribute("tabindex", "0");
  await expect(stage).toHaveAttribute("aria-describedby", "pf-hint");
  const viewer = page.locator("part-frame#bracket model-viewer[data-partframe-preview]");
  const orbitBefore = Number.parseFloat((await viewer.getAttribute("camera-orbit")) ?? "0");
  const viewBefore = Number.parseFloat((await viewer.getAttribute("field-of-view")) ?? "35");
  await stage.focus();
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("+");
  await expect.poll(async () => Number.parseFloat((await viewer.getAttribute("camera-orbit")) ?? "0")).toBeGreaterThan(orbitBefore);
  await expect.poll(async () => Number.parseFloat((await viewer.getAttribute("field-of-view")) ?? "35")).toBeLessThan(viewBefore);

  const length = page.locator("part-frame#plate input[name='length']");
  await length.fill("120 mm");
  await length.press("Tab");
  await expect.poll(async () => (await eventRecords(page)).some(event => event.type === "pf-change" && event.id === "plate" && (event.detail.values as Record<string, string>).length === "120 mm")).toBe(true);
  await expect.poll(() => page.evaluate(() => new URLSearchParams(location.hash.slice(1)).get("plate.length"))).toBe("120 mm");

  await page.locator("part-frame#plate select[aria-label='Configuration preset']").selectOption("Small");
  await expect.poll(async () => (await eventRecords(page)).some(event => event.type === "pf-change" && event.id === "plate" && event.detail.row === "Small" && event.detail.modified === false)).toBe(true);
  await expect(length).toHaveValue("70 mm");

  await page.locator("part-frame#plate input[name='length']").fill("151 mm");
  await page.locator("part-frame#plate input[name='length']").press("Tab");
  await expect.poll(async () => (await eventRecords(page)).some(event => event.type === "pf-error" && event.id === "plate" && event.detail.code === "OUT_OF_RANGE")).toBe(true);
  await expect(length).toHaveValue("70 mm");

  // A modified preset offers one click back to its stored values.
  await length.fill("90 mm");
  await length.press("Tab");
  await expect(length).toHaveValue("90 mm");
  const reset = page.locator("part-frame#plate .pf-reset");
  await expect(reset).toHaveText(/Reset to Small/);
  await reset.click();
  await expect(length).toHaveValue("70 mm");
  await expect.poll(async () => (await eventRecords(page)).some(event => event.type === "pf-change" && event.id === "plate" && event.detail.modified === false)).toBe(true);
  await expect(page.locator("part-frame#plate .pf-reset")).toHaveCount(0);

  await page.locator("part-frame#bracket .pf-open").click();
  await expect.poll(async () => (await eventRecords(page)).some(event => event.type === "pf-ready" && event.id === "bracket"), { timeout: 300_000 }).toBe(true);

  // chrome="minimal": the ribbon is folded to its tab row (no section handles)
  // and the Browser, History bar and navigation bar are gone, as SolidCraft's
  // own view commands report. The element cannot remove the ribbon itself.
  const handles = await page.evaluate(async () => {
    const frame = document.querySelector("part-frame#bracket")?.shadowRoot?.querySelector("iframe[data-partframe-solidcraft]");
    const api = (frame as HTMLIFrameElement | null)?.contentWindow?.solidcraft as { request(method: string): Promise<Array<{ name: string }>> } | undefined;
    const reply = await api!.request("ui.handles", {});
    const list = Array.isArray(reply) ? reply : (reply as unknown as { handles: Array<{ name: string }> }).handles;
    return list.map(handle => handle.name);
  });
  expect(handles).toContain("tab:MODEL");
  expect(handles.filter(name => name.startsWith("ribbon:section:"))).toEqual([]);
  expect(handles.filter(name => name.startsWith("browser:"))).toEqual([]);
  expect(handles.filter(name => name === "history:timeline-expand")).toEqual([]);
  const width = page.locator("part-frame#bracket input[name='width']");
  await width.fill("70 mm");
  await width.press("Tab");
  await expect.poll(() => page.evaluate(() => new URLSearchParams(location.hash.slice(1)).get("bracket.width"))).toBe("70 mm");
  const state = await page.evaluate(() => Object.fromEntries(new URLSearchParams(location.hash.slice(1))));
  expect(Object.keys(state).some(key => key.startsWith("plate."))).toBe(true);
  expect(Object.keys(state).some(key => key.startsWith("bracket."))).toBe(true);

  const exportError = await page.locator("part-frame#plate").evaluate(async element => {
    try {
      await (element as HTMLElement & { exportFile(format: string): Promise<unknown> }).exportFile("step");
      return "unexpected success";
    } catch (error) {
      return (error as { code: string }).code;
    }
  });
  expect(exportError).toBe("UPSTREAM_FILE_BYTES");
  await expect.poll(async () => (await eventRecords(page)).some(event => event.type === "pf-error" && event.id === "plate" && event.detail.code === "UPSTREAM_FILE_BYTES")).toBe(true);

  const commitDownload = page.waitForEvent("download");
  await page.locator("part-frame#plate").evaluate(async element => { await (element as HTMLElement & { commit(): Promise<unknown> }).commit(); });
  expect((await commitDownload).suggestedFilename()).toBe("plate.sc.json");
  await expect.poll(async () => (await eventRecords(page)).some(event => event.type === "pf-commit" && event.id === "plate")).toBe(true);
  expect(createHash("sha256").update(await readFile(source)).digest("hex")).toBe(sourceHash);

  await page.reload({ waitUntil: "domcontentloaded" });
  await expect.poll(async () => (await eventRecords(page)).filter(event => event.type === "pf-ready" && event.id === "plate").length >= 1, { timeout: 300_000 }).toBe(true);
  await expect(page.locator("part-frame#plate input[name='length']")).toHaveValue("70 mm");
  await expect(page.locator("part-frame#bracket iframe[data-partframe-solidcraft]")).toHaveCount(0);
  expect(errors).toEqual([]);
});

test("a page can theme the shell with its own variables", async ({ page }) => {
  await page.goto("/examples/site/", { waitUntil: "domcontentloaded" });
  const shell = page.locator("part-frame#bracket .pf-shell");
  await expect(shell).toHaveCSS("border-radius", "12px");
  await page.locator("part-frame#bracket").evaluate(element => element.style.setProperty("--pf-radius", "2px"));
  await expect(shell).toHaveCSS("border-radius", "2px");
});

test("the chip turns into Retry when a design cannot open", async ({ page }) => {
  await page.goto("/examples/site/", { waitUntil: "domcontentloaded" });
  const bracket = page.locator("part-frame#bracket");
  await bracket.locator(".pf-open").waitFor({ timeout: 30_000 });
  // A design that is not there: SolidCraft boots, the import fails.
  await bracket.evaluate(element => element.setAttribute("src", "../parts/bracket/missing.sc.json"));
  await bracket.locator(".pf-open").click();
  await expect(bracket.locator(".pf-open")).toHaveText(/Retry SolidCraft/, { timeout: 180_000 });
  await expect(bracket.locator(".pf-status")).toHaveClass(/pf-status-error/);
  // The failed design has no baked assets, so no stale preview of it is shown.
  await expect(bracket.locator("model-viewer[data-partframe-preview]")).toHaveCount(0);
});

test("stale baked preview is skipped after SolidCraft changes the design", async ({ page }, testInfo) => {
  const cli = process.env.SOLIDCRAFT_CLI;
  test.skip(!cli, "SOLIDCRAFT_CLI is required for the source-changing R10 test");
  page.on("pageerror", error => console.error("stale test page error:", error.message));
  page.on("console", message => { if (message.type() === "error") console.error("stale test console:", message.text()); });
  const fixture = path.join(root, "packages/element/test-output/stale");
  await rm(fixture, { recursive: true, force: true });
  await mkdir(fixture, { recursive: true });
  await cp(path.join(root, "examples/parts/plate/plate.sc.json"), path.join(fixture, "plate.sc.json"));
  await cp(path.join(root, "examples/parts/plate/out"), path.join(fixture, "out"), { recursive: true });
  const html = `<html><head><base href="${testInfo.project.use.baseURL ?? "http://127.0.0.1:4173"}/"></head><body><part-frame id="stale" src="/packages/element/test-output/stale/plate.sc.json" baked="/packages/element/test-output/stale/out/" solidcraft="/examples/site/solidcraft/0.59.0/" loading="interaction"></part-frame><script type="module" src="/packages/element/dist/index.js"></script></body></html>`;
  await writeFile(path.join(fixture, "index.html"), html);
  await page.goto("/packages/element/test-output/stale/", { waitUntil: "domcontentloaded" });
  await expect(page.locator("part-frame#stale model-viewer[data-partframe-preview]")).toHaveCount(1, { timeout: 300_000 });

  const script = path.join(fixture, "change.commands.json");
  await writeFile(script, JSON.stringify({ commands: [{ command: "parameters.change", params: { name: "length", expression: "99 mm" } }] }));
  await exec(cli!, ["run", script, "--in", path.join(fixture, "plate.sc.json"), "--save", path.join(fixture, "plate.sc.json"), "--quiet"]);
  await page.reload({ waitUntil: "domcontentloaded" });
  await page.waitForTimeout(2_000);
  await expect(page.locator("part-frame#stale model-viewer[data-partframe-preview]")).toHaveCount(0);
  await rm(fixture, { recursive: true, force: true });
});

test("host enforces origin and size limits before mounting", async ({ page }) => {
  await page.goto("/examples/site/", { waitUntil: "domcontentloaded" });
  const result = await page.evaluate(async () => {
    const { mountFrame } = await import("/packages/host/dist/index.js");
    const codes: string[] = [];
    for (const options of [
      { src: "https://example.com/part.sc.json", solidcraftBase: "/examples/site/solidcraft/0.59.0/" },
      { src: "/examples/parts/plate/plate.sc.json", solidcraftBase: "https://example.com/" },
      { src: "/examples/parts/plate/plate.sc.json", solidcraftBase: "/examples/site/solidcraft/0.59.0/", maxBytes: 10 },
    ]) {
      try {
        const frame = mountFrame(document.createElement("div"), options);
        await frame.open();
        frame.dispose();
      } catch (error) {
        codes.push((error as { code: string }).code);
      }
    }
    return codes;
  });
  expect(result).toEqual(["ORIGIN_NOT_ALLOWED", "ORIGIN_NOT_ALLOWED", "FILE_TOO_LARGE"]);
});
