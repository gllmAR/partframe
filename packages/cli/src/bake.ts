// SPDX-FileCopyrightText: 2026 partframe contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

import { createHash } from "node:crypto";
import { mkdtemp, mkdir, readdir, readFile, rename, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import fg from "fast-glob";
import { buildPanelModel } from "@partframe/panel";
import type { PanelModel } from "@partframe/panel";
import { loadConfig, readJson, resolveProjectPath, writeJson } from "./config.js";
import { PartframeError } from "./errors.js";
import { resolveCli, runSolidcraft, solidcraftVersion } from "./solidcraft.js";
import { sha256File } from "./upstream.js";
import type { PartManifest, ProjectConfig } from "./types.js";

interface BakeOptions {
  cwd: string;
  paths?: string[];
  cliPath?: string;
  config?: ProjectConfig;
  version?: string;
  destination?: (partFile: string, defaultDirectory: string) => string;
}

interface DrawingDescription { id?: string; name?: string }
interface SheetDescription { id?: string; name?: string }

function asObject(value: unknown): Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value) ? value as Record<string, unknown> : {};
}

function resultsArray(value: unknown): unknown[] {
  return Array.isArray(value) ? value : Array.isArray(asObject(value).results) ? asObject(value).results as unknown[] : [];
}

function slug(value: string): string {
  const result = value.normalize("NFKD").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  return result || "item";
}

function uniqueSlug(value: string, used: Set<string>): string {
  const base = slug(value);
  let result = base;
  let suffix = 2;
  while (used.has(result)) result = `${base}-${suffix++}`;
  used.add(result);
  return result;
}

async function exists(file: string): Promise<boolean> {
  try { await stat(file); return true; } catch { return false; }
}

async function replaceDirectory(source: string, target: string): Promise<void> {
  const backup = `${target}.previous-${process.pid}-${Date.now()}`;
  await mkdir(path.dirname(target), { recursive: true });
  if (await exists(target)) await rename(target, backup);
  try {
    await rename(source, target);
    await rm(backup, { recursive: true, force: true });
  } catch (error) {
    if (await exists(backup)) await rename(backup, target);
    throw error;
  }
}

async function runScript(cliPath: string, cwd: string, design: string, commands: unknown[], resultFile: string, outputs: string[] = []): Promise<unknown[]> {
  const script = path.join(path.dirname(resultFile), `commands-${createHash("sha256").update(JSON.stringify(commands)).digest("hex").slice(0, 12)}.json`);
  await writeJson(script, { commands });
  const args = ["run", script, "--in", design, "--results", "--json-out", resultFile, "--quiet"];
  for (const output of outputs) args.push("--out", output);
  await runSolidcraft(cliPath, args, cwd);
  return resultsArray(await readJson(resultFile));
}

async function drawingStatus(check: unknown, exports: unknown[]): Promise<string> {
  const rawFindings = asObject(check).findings;
  const findings = Array.isArray(rawFindings) ? rawFindings.map(asObject) : [];
  if (exports.some(result => Array.isArray(asObject(result).views) && (asObject(result).views as unknown[]).map(asObject).some(view => view.status === "failed"))) return "failed";
  if (findings.some(finding => finding.kind === "out_of_date")) return "out-of-date";
  const views = exports.flatMap(result => Array.isArray(asObject(result).views) ? (asObject(result).views as unknown[]).map(asObject) : []);
  if (views.length > 0 && views.every(view => view.status === "placeholder")) return "placeholder";
  return "current";
}

async function bakeDrawing(cliPath: string, cwd: string, design: string, drawing: DrawingDescription, output: string, temporary: string, usedSheets: Set<string>, openFile = false): Promise<PartManifest["sheets"]> {
  const name = drawing.name ?? drawing.id;
  if (!name) return [];
  const openCommand = openFile
    ? { command: "drawing.open_file", params: { path: name } }
    : { command: "drawing.open", params: { drawing: drawing.id ?? name } };
  const openResults = await runScript(cliPath, cwd, design, [openCommand], path.join(temporary, `open-${slug(name)}.json`));
  let inspection = asObject(openResults[0]);
  if (!Array.isArray(inspection.sheets)) {
    const openedDrawing = inspection.drawing ?? inspection.id;
    if (!openedDrawing) throw new PartframeError(`Cannot identify drawing ${name}`);
    const inspected = await runScript(cliPath, cwd, design, [openCommand, { command: "drawing.open", params: { drawing: openedDrawing } }], path.join(temporary, `inspect-${slug(name)}.json`));
    inspection = asObject(inspected[1]);
  }
  const sheets = Array.isArray(inspection.sheets) ? inspection.sheets.map(asObject) as SheetDescription[] : [];
  if (sheets.length === 0) return [];
  const commands: unknown[] = [openCommand, { command: "drawing.check", params: {} }];
  const planned = sheets.map(sheet => {
    const sheetName = String(sheet.name ?? sheet.id ?? "Sheet 1");
    const fileName = uniqueSlug(sheetName, usedSheets);
    return { sheet, sheetName, fileName, svg: path.join(output, "sheets", `${fileName}.svg`), pdf: path.join(output, "sheets", `${fileName}.pdf`) };
  });
  for (const item of planned) {
    commands.push({ command: "drawing.export", params: { sheet: item.sheet.id ?? item.sheetName, format: "svg", path: item.svg } });
    commands.push({ command: "drawing.export", params: { sheet: item.sheet.id ?? item.sheetName, format: "pdf", path: item.pdf } });
  }
  await mkdir(path.join(output, "sheets"), { recursive: true });
  const exported = await runScript(cliPath, cwd, design, commands, path.join(temporary, `drawing-${slug(name)}.json`));
  const check = exported[1];
  return Promise.all(planned.map(async (item, index) => ({
    drawing: openFile ? path.basename(name) : name,
    sheet: item.sheetName,
    svg: path.relative(output, item.svg).split(path.sep).join("/"),
    pdf: path.relative(output, item.pdf).split(path.sep).join("/"),
    status: await drawingStatus(check, [exported[2 + index * 2], exported[3 + index * 2]]),
  })));
}

async function bakePart(partFile: string, output: string, cliPath: string, version: string, cwd: string): Promise<PartManifest> {
  await mkdir(output, { recursive: true });
  await mkdir(path.join(output, "presets"), { recursive: true });
  const temporary = await mkdtemp(path.join(tmpdir(), "partframe-bake-"));
  try {
    const metadata = await runScript(cliPath, cwd, partFile, [
      { command: "parameters.list", params: {} },
      { command: "config.table", params: {} },
      { command: "config.rules", params: {} },
      { command: "drawing.list", params: {} },
    ], path.join(temporary, "metadata.json"));
    const table = metadata[1];
    const panel: PanelModel = buildPanelModel(metadata[0], table, metadata[2]);
    await runSolidcraft(cliPath, ["run", "--in", partFile, "--out", path.join(output, "default.glb"), "--quiet"], cwd);

    const usedPresets = new Set<string>();
    const presets: PartManifest["presets"] = {};
    for (const preset of panel.presets) {
      const fileName = uniqueSlug(preset.name, usedPresets);
      const glb = path.join(output, "presets", `${fileName}.glb`);
      const step = path.join(output, "presets", `${fileName}.step`);
      const stl = path.join(output, "presets", `${fileName}.stl`);
      const threeMf = path.join(output, "presets", `${fileName}.3mf`);
      await runScript(cliPath, cwd, partFile, [{ command: "config.activate", params: { row: preset.name } }], path.join(temporary, `preset-${fileName}.json`), [glb, step, stl, threeMf]);
      presets[preset.name] = {
        glb: path.relative(output, glb).split(path.sep).join("/"),
        step: path.relative(output, step).split(path.sep).join("/"),
        stl: path.relative(output, stl).split(path.sep).join("/"),
        "3mf": path.relative(output, threeMf).split(path.sep).join("/"),
      };
    }

    const drawings = Array.isArray(asObject(metadata[3]).drawings) ? (asObject(metadata[3]).drawings as unknown[]).map(asObject) as DrawingDescription[] : [];
    const usedSheets = new Set<string>();
    const sheets: PartManifest["sheets"] = [];
    for (const drawing of drawings) sheets.push(...await bakeDrawing(cliPath, cwd, partFile, drawing, output, temporary, usedSheets));
    const siblings = (await readdir(path.dirname(partFile), { withFileTypes: true }))
      .filter(entry => entry.isFile() && entry.name.endsWith(".scdwg"))
      .map(entry => path.join(path.dirname(partFile), entry.name));
    for (const drawing of siblings) sheets.push(...await bakeDrawing(cliPath, cwd, partFile, { name: drawing }, output, temporary, usedSheets, true));

    const linked: Record<string, string> = {};
    for (const drawing of siblings) linked[path.basename(drawing)] = await sha256File(drawing);
    const manifest: PartManifest = {
      schema: "partframe.manifest/1",
      solidcraft: version,
      source: { path: path.basename(partFile), sha256: await sha256File(partFile), linked },
      panel,
      default: { glb: "default.glb" },
      presets,
      sheets,
    };
    await writeJson(path.join(output, "manifest.json"), manifest);
    return manifest;
  } finally {
    await rm(temporary, { recursive: true, force: true });
  }
}

export async function discoverParts(cwd: string, config: ProjectConfig, requested?: string[]): Promise<string[]> {
  if (requested && requested.length > 0) {
    return Promise.all(requested.map(async file => {
      const resolved = resolveProjectPath(cwd, file);
      if (!resolved.endsWith(".sc.json") || !await exists(resolved)) throw new PartframeError(`Not a readable SolidCraft design (.sc.json): ${file}`);
      return resolved;
    }));
  }
  const files = await fg(config.parts, { cwd, absolute: true, onlyFiles: true, unique: true, ignore: ["**/out/**", "**/.partframe*/**"] });
  return files.sort();
}

export async function bakeProject(options: BakeOptions): Promise<PartManifest[]> {
  const config = options.config ?? await loadConfig(options.cwd);
  const cliPath = await resolveCli(options.cwd, options.cliPath);
  const version = options.version ?? await solidcraftVersion(cliPath);
  const parts = await discoverParts(options.cwd, config, options.paths);
  const manifests: PartManifest[] = [];
  for (const partFile of parts) {
    const defaultDirectory = resolveProjectPath(options.cwd, path.resolve(path.dirname(partFile), config.bakedDir));
    const destination = options.destination?.(partFile, defaultDirectory) ?? defaultDirectory;
    if (options.destination) {
      manifests.push(await bakePart(partFile, destination, cliPath, version, options.cwd));
      continue;
    }
    const parent = path.dirname(defaultDirectory);
    await mkdir(parent, { recursive: true });
    const staged = await mkdtemp(path.join(parent, ".partframe-bake-"));
    try {
      const manifest = await bakePart(partFile, staged, cliPath, version, options.cwd);
      await replaceDirectory(staged, defaultDirectory);
      manifests.push(manifest);
    } finally {
      await rm(staged, { recursive: true, force: true });
    }
  }
  return manifests;
}
