// SPDX-FileCopyrightText: 2026 partframe contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

import { createReadStream } from "node:fs";
import { copyFile, mkdtemp, mkdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import type { Server } from "node:http";
import { tmpdir } from "node:os";
import path from "node:path";
import { chromium } from "playwright";
import type { Browser } from "playwright";
import { buildPanelModel } from "@partframe/panel";
import { PartframeError } from "./errors.js";
import { discoverParts } from "./bake.js";
import { runSolidcraft } from "./solidcraft.js";
import { MAX_DESIGN_BYTES } from "./types.js";
import type { ProjectConfig } from "./types.js";

const MIME: Record<string, string> = {
  ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8",
  ".wasm": "application/wasm", ".json": "application/json; charset=utf-8",
  ".css": "text/css; charset=utf-8", ".svg": "image/svg+xml", ".png": "image/png",
  ".txt": "text/plain; charset=utf-8", ".webmanifest": "application/manifest+json",
};

async function serve(root: string): Promise<{ server: Server; origin: string }> {
  const server = createServer((request, response) => {
    void (async () => {
      const pathname = decodeURIComponent(new URL(request.url ?? "/", "http://localhost").pathname);
      let file = path.resolve(root, `.${pathname === "/" ? "/index.html" : pathname}`);
      if (!file.startsWith(`${root}${path.sep}`)) { response.writeHead(403).end(); return; }
      if ((await stat(file).catch(() => undefined))?.isDirectory()) file = path.join(file, "index.html");
      const info = await stat(file).catch(() => undefined);
      if (!info?.isFile()) { response.writeHead(404).end("Not found"); return; }
      response.writeHead(200, {
        "Content-Type": MIME[path.extname(file)] ?? "application/octet-stream",
        "Content-Length": info.size,
        "Cross-Origin-Opener-Policy": "same-origin",
        "Cross-Origin-Embedder-Policy": "require-corp",
        "Cross-Origin-Resource-Policy": "same-origin",
      });
      createReadStream(file).pipe(response);
    })().catch(error => response.writeHead(500).end(String(error)));
  });
  await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  if (!address || typeof address === "string") throw new PartframeError("Cannot start the smoke-test server");
  return { server, origin: `http://127.0.0.1:${address.port}` };
}

function numericExpression(expression: string, unit: string, current: number, range?: { min: string; max: string }, choices?: string[]): string {
  if (choices && choices.length > 1) return choices.find(choice => choice !== expression) ?? choices[0]!;
  if (range) {
    const minimum = Number.parseFloat(range.min);
    const maximum = Number.parseFloat(range.max);
    const suffix = unit && unit !== "number" ? ` ${unit}` : "";
    if (current + 0.1 <= maximum) return `${current + 0.1}${suffix}`;
    if (current - 0.1 >= minimum) return `${current - 0.1}${suffix}`;
    if (minimum !== current) return range.min;
    if (maximum !== current) return range.max;
  }
  const suffix = unit && unit !== "number" ? ` ${unit}` : "";
  return `${current + 0.1}${suffix}`;
}

export async function smokeProject(options: { cwd: string; config: ProjectConfig; cliPath: string; webDirectory: string }): Promise<void> {
  const parts = await discoverParts(options.cwd, options.config);
  const temporary = await mkdtemp(path.join(tmpdir(), "partframe-smoke-"));
  let browser: Browser | undefined;
  let server: Server | undefined;
  try {
    const site = path.join(temporary, "site");
    await mkdir(site, { recursive: true });
    await writeFile(path.join(site, "index.html"), '<!doctype html><html><body style="margin:0"><iframe src="/app/index.html?embed=editor" style="width:1280px;height:800px;border:0"></iframe></body></html>');
    // A symlink keeps the staged, verified upstream bytes untouched.
    const { symlink } = await import("node:fs/promises");
    await symlink(options.webDirectory, path.join(site, "app"), "dir");
    const designs: string[] = [];
    for (const [index, part] of parts.entries()) {
      const target = path.join(temporary, `design-${index}.json`);
      await runSolidcraft(options.cliPath, ["run", "--in", part, "--save", target, "--quiet"], options.cwd);
      if ((await stat(target)).size > MAX_DESIGN_BYTES) throw new PartframeError(`${part} exceeds the editor embed's 16 MiB import limit`);
      await copyFile(target, path.join(site, `design-${index}.json`));
      designs.push(`/design-${index}.json`);
    }
    const running = await serve(site);
    server = running.server;
    browser = await chromium.launch({
      headless: true,
      ...(process.env.PARTFRAME_CHROMIUM ? { executablePath: process.env.PARTFRAME_CHROMIUM } : {}),
      args: ["--enable-unsafe-swiftshader", "--no-sandbox"],
    });
    const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
    await page.goto(running.origin, { waitUntil: "domcontentloaded", timeout: 120_000 });
    const frame = page.frames().find(candidate => candidate !== page.mainFrame());
    if (!frame) throw new PartframeError("SolidCraft editor iframe did not start");
    await frame.waitForFunction(() => typeof (window as unknown as { solidcraft?: unknown }).solidcraft === "object", null, { timeout: 180_000 });
    if (designs.length === 0) {
      await frame.evaluate(async () => {
        const app = (window as unknown as { solidcraft: { execute(command: string, params: object): Promise<unknown> } }).solidcraft;
        await app.execute("solid.box", { length: 10, width: 10, height: 10 });
        await app.execute("file.export", { path: "/upload/smoke.glb", format: "glb" });
      });
    }
    for (const design of designs) {
      const result = await frame.evaluate(async designUrl => {
        const app = (window as unknown as { solidcraft: {
          request(method: string, params?: object): Promise<Record<string, unknown>>;
          execute(command: string, params?: object): Promise<unknown>;
        } }).solidcraft;
        const text = await (await fetch(designUrl)).text();
        const opened = await app.request("document.import", { text, name: "partframe smoke" });
        const params = await app.execute("parameters.list");
        const table = await app.execute("config.table");
        const rules = await app.execute("config.rules");
        return { opened, params, table, rules };
      }, design);
      if (Number(result.opened.errors ?? 0) !== 0) throw new PartframeError(`Smoke import reported ${String(result.opened.errors)} feature error(s)`);
      const model = buildPanelModel(result.params, result.table, result.rules);
      const records = Array.isArray((result.params as { parameters?: unknown[] }).parameters) ? (result.params as { parameters: Array<Record<string, unknown>> }).parameters : [];
      const parameter = model.parameters.find(candidate => {
        const record = records.find(item => item.name === candidate.name);
        return candidate.unit !== "text" && typeof record?.value === "number";
      });
      if (!parameter) throw new PartframeError("Smoke design has no numeric user parameter to change");
      const record = records.find(item => item.name === parameter.name)!;
      const expression = numericExpression(parameter.expression, parameter.unit, Number(record.value), parameter.range, parameter.choices);
      const changed = await frame.evaluate(async ({ name, expression: value }) => {
        const app = (window as unknown as { solidcraft: { execute(command: string, params: object): Promise<unknown> } }).solidcraft;
        return await app.execute("parameters.change", { name, expression: value });
      }, { name: parameter.name, expression }) as { errors?: unknown[] };
      if (changed.errors && changed.errors.length > 0) throw new PartframeError(`Smoke parameter change failed: ${JSON.stringify(changed.errors)}`);
      await frame.evaluate(async () => {
        const app = (window as unknown as { solidcraft: { execute(command: string, params: object): Promise<unknown> } }).solidcraft;
        await app.execute("file.export", { path: "/upload/smoke.glb", format: "glb" });
      });
    }
  } catch (error) {
    throw new PartframeError(`Embed smoke test failed: ${error instanceof Error ? error.message : String(error)}`, 1, { cause: error });
  } finally {
    if (browser) await browser.close();
    const runningServer = server;
    if (runningServer) await new Promise<void>(resolve => runningServer.close(() => resolve()));
    await rm(temporary, { recursive: true, force: true });
  }
}
