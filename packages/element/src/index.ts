// SPDX-FileCopyrightText: 2026 partframe contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

import "@google/model-viewer";
import { DEFAULT_BAKED_DIR, DEFAULT_SOLIDCRAFT_DIR, WEB_MANIFEST_NAME, parseWebManifest } from "@partframe/host";
import { HostError, mountFrame } from "@partframe/host";
import type { SolidCraftFrame, WebManifest } from "@partframe/host";
import { buildPanelModel, mountPanel, narrowPanelModel } from "@partframe/panel";
import type { PanelController, PanelModel } from "@partframe/panel";

interface Manifest {
  schema: string;
  solidcraft: string;
  source: { sha256: string; linked: Record<string, string> };
  default: { glb: string };
  presets: Record<string, { glb?: string }>;
}

interface ChangeDetail { values: Record<string, string>; row: string | null; modified: boolean }

// One site manifest per page: `partframe update` writes it beside the pages it
// serves, so a fence or a link only needs its design. A page without one is
// still usable: `solidcraft/` and the design's `out/` are the defaults.
let webManifest: Promise<WebManifest | undefined> | undefined;
function siteManifest(): Promise<WebManifest | undefined> {
  webManifest ??= (async () => {
    try {
      const response = await fetch(new URL(WEB_MANIFEST_NAME, document.baseURI), { credentials: "omit" });
      if (!response.ok) return undefined;
      return parseWebManifest(await response.json());
    } catch {
      return undefined;
    }
  })();
  return webManifest;
}

const STYLE = `
:host { display:block; min-height:320px; color:var(--pf-ink,#20242a); background:var(--pf-bg,#fff); font:14px/1.4 system-ui,sans-serif; }
* { box-sizing:border-box; }
.pf-shell { display:grid; grid-template-rows:minmax(260px,1fr) auto; min-height:320px; border:1px solid #ccd1d8; border-radius:8px; overflow:hidden; }
.pf-stage { position:relative; min-height:260px; background:#f4f5f7; }
.pf-frame { position:absolute; inset:0; }
.pf-placeholder { position:absolute; inset:0; display:grid; place-items:center; padding:2rem; text-align:center; color:#68707b; }
.pf-placeholder[hidden] { display:none; }
.pf-preview { position:absolute; inset:0; width:100%; height:100%; }
.pf-toolbar { display:flex; gap:.5rem; align-items:center; padding:.5rem .75rem; border-top:1px solid #e0e3e8; }
button, input, select { font:inherit; }
button { border:1px solid #b7bdc7; border-radius:5px; padding:.35rem .65rem; background:#fff; cursor:pointer; }
button:hover { background:#f0f2f5; }
.pf-panel { display:grid; grid-template-columns:repeat(auto-fit,minmax(190px,1fr)); gap:.65rem .9rem; padding:.75rem; }
.pf-preset, .pf-parameter { display:grid; gap:.3rem; align-content:start; }
.pf-parameter-label { font-weight:600; }
.pf-unit { margin-left:.4rem; color:#68707b; font-size:.85em; font-weight:400; }
.pf-input { display:grid; gap:.35rem; }
.pf-input input[type=text], select { width:100%; min-width:0; border:1px solid #b7bdc7; border-radius:4px; padding:.35rem .45rem; background:#fff; color:inherit; }
.pf-input input[type=range] { width:100%; }
.pf-switch { display:flex; gap:.45rem; align-items:center; }
.pf-control-error, .pf-panel-error, .pf-error { color:#b3261e; font-size:.85rem; }
.pf-readouts { display:grid; grid-template-columns:auto 1fr; gap:.2rem .6rem; margin:0; }
.pf-readouts dt { font-weight:600; }.pf-readouts dd { margin:0; }
.pf-status { margin-left:auto; color:#68707b; font-size:.85rem; }
@media (prefers-color-scheme:dark) { :host { --pf-ink:#e7e9ed; --pf-bg:#202226; } .pf-stage { background:#2c2f34; } button,.pf-input input[type=text],select { background:#292c31; color:inherit; } }
`;

function object(value: unknown): Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value) ? value as Record<string, unknown> : {};
}

function errorMessage(error: unknown): { code: string; message: string; parameter?: string } {
  return {
    code: error instanceof HostError ? error.code : "COMMAND_FAILED",
    message: error instanceof Error ? error.message : String(error),
    ...(typeof object(error).parameter === "string" ? { parameter: object(error).parameter as string } : {}),
  };
}

async function sha256(bytes: ArrayBuffer): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest), value => value.toString(16).padStart(2, "0")).join("");
}

function safeName(value: string): string {
  return value.replace(/[^a-zA-Z0-9._-]+/g, "-").replace(/^-+|-+$/g, "") || "part";
}

function downloadBytes(name: string, bytes: Uint8Array, type = "application/octet-stream"): void {
  const url = URL.createObjectURL(new Blob([bytes.slice().buffer as ArrayBuffer], { type }));
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = name;
  anchor.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

function downloadText(name: string, text: string): void {
  const url = URL.createObjectURL(new Blob([text], { type: "application/json" }));
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = name;
  anchor.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

export class PartFrameElement extends HTMLElement {
  static observedAttributes = ["src", "solidcraft", "baked", "preset", "params", "loading", "mode", "chrome", "id"];

  private frame: SolidCraftFrame | undefined;
  private panel: PanelController | undefined;
  private observer: IntersectionObserver | undefined;
  private loadPromise: Promise<void> | undefined;
  private operation: Promise<unknown> = Promise.resolve();
  private fullModel: PanelModel | undefined;
  private currentRow: string | null = null;
  private modified = false;
  private solidcraftVersion = "unknown";
  private pendingValues = new Map<string, string>();
  private valueFlush: number | undefined;
  private connected = false;
  private readonly root: ShadowRoot;

  constructor() {
    super();
    this.root = this.attachShadow({ mode: "open" });
  }

  connectedCallback(): void {
    if (this.connected) return;
    this.connected = true;
    this.root.innerHTML = `<style>${STYLE}</style><div class="pf-shell"><div class="pf-stage"><div class="pf-preview-slot"></div><div class="pf-frame"></div><div class="pf-placeholder">SolidCraft loads when this part is visible.</div></div><div class="pf-panel-slot"></div><div class="pf-toolbar"><button type="button" class="pf-commit">Commit</button><button type="button" class="pf-export">Export STEP</button><span class="pf-status" role="status"></span></div></div>`;
    this.root.querySelector<HTMLButtonElement>(".pf-commit")!.addEventListener("click", () => void this.commit().catch(() => {}));
    this.root.querySelector<HTMLButtonElement>(".pf-export")!.addEventListener("click", () => void this.exportFile("step").catch(() => {}));
    if (this.getAttribute("mode") === "view") this.root.querySelector<HTMLElement>(".pf-panel-slot")!.hidden = true;
    this.configureLoading();
  }

  disconnectedCallback(): void {
    this.connected = false;
    this.observer?.disconnect();
    this.frame?.dispose();
    this.panel?.dispose();
    this.frame = undefined;
    this.panel = undefined;
    this.loadPromise = undefined;
    this.fullModel = undefined;
  }

  attributeChangedCallback(name: string, oldValue: string | null, newValue: string | null): void {
    if (!this.connected || oldValue === newValue) return;
    if (name === "id") return;
    this.observer?.disconnect();
    this.frame?.dispose();
    this.panel?.dispose();
    this.frame = undefined;
    this.panel = undefined;
    this.fullModel = undefined;
    this.loadPromise = undefined;
    this.configureLoading();
  }

  private namespace(): string { return this.id || "part"; }
  private source(): string {
    const src = this.getAttribute("src");
    if (!src) throw new HostError("SRC_REQUIRED", "<part-frame> requires a src attribute");
    return src;
  }
  private async solidcraftBase(): Promise<string> {
    return this.getAttribute("solidcraft") ?? (await siteManifest())?.base ?? DEFAULT_SOLIDCRAFT_DIR;
  }
  private urlState(): URLSearchParams { return this.hashState().state; }
  // A fragment is either partframe's own state (`#vesa.row=Small&vesa.length=70%20mm`)
  // or, on a page whose router owns the fragment, the route followed by that
  // state as its query (`#/docs/?vesa.row=Small`). Reading and writing both
  // keep the route, so a docsify page and its configurators share one URL.
  private hashState(): { route: string; state: URLSearchParams } {
    const raw = location.hash.replace(/^#/, "");
    if (!raw.startsWith("/")) return { route: "", state: new URLSearchParams(raw) };
    const query = raw.indexOf("?");
    return query < 0
      ? { route: raw, state: new URLSearchParams() }
      : { route: raw.slice(0, query), state: new URLSearchParams(raw.slice(query + 1)) };
  }
  private requestedRow(): string | undefined { return this.urlState().get(`${this.namespace()}.row`) ?? this.getAttribute("preset") ?? undefined; }

  private configureLoading(): void {
    const mode = this.getAttribute("loading") ?? "visible";
    if (!["visible", "eager", "interaction"].includes(mode)) {
      this.fail(new HostError("INVALID_LOADING", `Unknown loading mode ${mode}`));
      return;
    }
    if (!["full", "folded", "minimal"].includes(this.getAttribute("chrome") ?? "full")) {
      this.fail(new HostError("INVALID_CHROME", `Unknown chrome mode ${this.getAttribute("chrome")}; use full, folded or minimal`));
      return;
    }
    if (mode === "eager") queueMicrotask(() => this.load());
    else if (mode === "interaction") {
      const placeholder = this.root.querySelector<HTMLElement>(".pf-placeholder")!;
      const button = document.createElement("button");
      button.type = "button";
      button.textContent = "Load SolidCraft";
      button.addEventListener("click", () => this.load());
      placeholder.replaceChildren(button);
    } else {
      this.observer = new IntersectionObserver(entries => {
        if (entries.some(entry => entry.isIntersecting)) {
          this.observer?.disconnect();
          this.load();
        }
      }, { rootMargin: "100px" });
      this.observer.observe(this);
    }
    void this.showBakedPreview().catch(() => {});
  }

  private load(): Promise<void> {
    if (this.loadPromise) return this.loadPromise;
    this.loadPromise = this.open().catch(error => {
      this.fail(error);
      this.loadPromise = undefined;
      throw error;
    });
    return this.loadPromise;
  }

  private async open(): Promise<void> {
    const initialUrlState = this.urlState();
    const initialRow = initialUrlState.get(`${this.namespace()}.row`) ?? this.getAttribute("preset") ?? undefined;
    this.status("Loading SolidCraft…");
    const container = this.root.querySelector<HTMLElement>(".pf-frame")!;
    const solidcraft = await this.solidcraftBase();
    this.frame = mountFrame(container, {
      src: this.source(),
      solidcraftBase: solidcraft,
      allowOrigins: ["self"],
    });
    const opened = await this.frame.open();
    await this.applyChrome();
    await this.refreshModel();
    if (initialRow) await this.activatePreset(initialRow);
    const values: Record<string, string> = {};
    for (const parameter of this.fullModel?.parameters ?? []) {
      const value = initialUrlState.get(`${this.namespace()}.${parameter.name}`);
      if (value !== null) values[parameter.name] = value;
    }
    if (Object.keys(values).length > 0) await this.setValues(values);
    // The editor opens a design at its saved camera, which is not the part's:
    // frame it once, after the preset and URL values have rebuilt it.
    try { await this.frame.execute("view.fit", {}); } catch { /* cosmetic */ }
    this.root.querySelector<HTMLElement>(".pf-preview-slot")!.replaceChildren();
    this.root.querySelector<HTMLElement>(".pf-placeholder")!.hidden = true;
    try {
      const response = await fetch(new URL("build.json", new URL(solidcraft, document.baseURI)));
      if (response.ok) this.solidcraftVersion = String(object(await response.json()).version ?? "unknown");
    } catch { /* The open frame already proves the build is available. */ }
    this.status("Ready");
    this.emit("pf-ready", { ...opened, solidcraft: this.solidcraftVersion });
  }

  /**
   * Give the view the space the modelling chrome was using. SolidCraft has no
   * way to remove the ribbon — `?embed=editor` keeps it by design — but it can
   * fold it to its 30 px tab row and hide the panels that sit over the view.
   * Cosmetic only: a release that lacks a command still opens the design.
   */
  private async applyChrome(): Promise<void> {
    const chrome = (this.getAttribute("chrome") ?? "full").toLowerCase();
    if (!this.frame || chrome === "full") return;
    try {
      await this.frame.execute("view.ribbon_tabs_only", { on: true });
      if (chrome !== "minimal") return;
      for (const command of ["view.browser", "view.timeline", "view.navigation_bar"]) {
        await this.frame.execute(command, { visible: false });
      }
    } catch { /* The view is still usable with the default chrome. */ }
  }

  private async refreshModel(): Promise<void> {
    if (!this.frame) throw new HostError("NOT_OPEN", "SolidCraft is not open");
    const [params, table, rules] = await Promise.all([
      this.frame.execute("parameters.list", {}),
      this.frame.execute("config.table", {}),
      this.frame.execute("config.rules", {}),
    ]);
    this.fullModel = buildPanelModel(params, table, rules);
    this.currentRow = typeof object(table).active === "string" ? object(table).active as string : null;
    this.modified = object(table).matches === false;
    const names = this.getAttribute("params")?.split(/\s+/).filter(Boolean);
    const narrowed = narrowPanelModel(this.fullModel, names);
    if (this.getAttribute("mode") !== "view") {
      if (!this.panel) {
        this.panel = mountPanel(this.root.querySelector<HTMLElement>(".pf-panel-slot")!, narrowed, {
          onParameter: (name, expression) => { void this.setValues({ [name]: expression }).catch(() => {}); },
          onPreset: name => { void this.activatePreset(name).catch(() => {}); },
          onSwitch: (feature, on) => { void this.setSuppressed(feature, !on).catch(() => {}); },
        });
      } else this.panel.update(narrowed, { ...(this.currentRow ? { row: this.currentRow } : {}), modified: this.modified });
    }
    this.writeUrlState();
  }

  private writeUrlState(): void {
    if (!this.fullModel) return;
    const { route, state } = this.hashState();
    const prefix = `${this.namespace()}.`;
    for (const key of [...state.keys()]) if (key.startsWith(prefix)) state.delete(key);
    if (this.currentRow) state.set(`${prefix}row`, this.currentRow);
    for (const parameter of this.fullModel.parameters) state.set(`${prefix}${parameter.name}`, parameter.expression);
    const query = state.toString();
    const hash = route ? `${route}${query ? `?${query}` : ""}` : query;
    history.replaceState(null, "", `${location.pathname}${location.search}${hash ? `#${hash}` : ""}`);
  }

  private async evaluate(expression: string, unit: string): Promise<Record<string, unknown>> {
    if (!this.frame) throw new HostError("NOT_OPEN", "SolidCraft is not open");
    const result = object(await this.frame.execute("expr.evaluate", { expression, unit }));
    if (result.error) throw new HostError("INVALID_EXPRESSION", String(result.error));
    return result;
  }

  private async validateParameter(name: string, expression: string): Promise<void> {
    const parameter = this.fullModel?.parameters.find(candidate => candidate.name === name);
    if (!parameter) throw new HostError("UNKNOWN_PARAMETER", `${name} is not exposed by this design`);
    try {
      const evaluated = await this.evaluate(expression, parameter.unit);
      if (parameter.range) {
        const [minimum, maximum] = await Promise.all([this.evaluate(parameter.range.min, parameter.unit), this.evaluate(parameter.range.max, parameter.unit)]);
        const value = Number(evaluated.value);
        if (value < Number(minimum.value) || value > Number(maximum.value)) {
          throw new HostError("OUT_OF_RANGE", `${name} must be between ${parameter.range.min} and ${parameter.range.max}`);
        }
      }
      if (parameter.choices) {
        const values = await Promise.all(parameter.choices.map(choice => this.evaluate(choice, parameter.unit)));
        if (!values.some(choice => choice.value === evaluated.value && choice.kind === evaluated.kind)) {
          throw new HostError("INVALID_CHOICE", `${name} must be one of: ${parameter.choices.join(", ")}`);
        }
      }
    } catch (error) {
      if (typeof error === "object" && error !== null) Object.assign(error, { parameter: name });
      throw error;
    }
  }

  setValues(values: Record<string, string>): Promise<void> {
    for (const [name, expression] of Object.entries(values)) this.pendingValues.set(name, expression);
    if (this.valueFlush !== undefined) cancelAnimationFrame(this.valueFlush);
    return new Promise((resolve, reject) => {
      this.valueFlush = requestAnimationFrame(() => {
        this.valueFlush = undefined;
        const batch = Object.fromEntries(this.pendingValues);
        this.pendingValues.clear();
        this.enqueue(async () => {
          for (const [name, expression] of Object.entries(batch)) await this.validateParameter(name, expression);
          if (!this.frame) throw new HostError("NOT_OPEN", "SolidCraft is not open");
          const result = object(await this.frame.execute("parameters.change", { changes: batch }));
          const errors = result.errors;
          if (Array.isArray(errors) && errors.length > 0) throw new HostError("REBUILD_FAILED", JSON.stringify(errors));
          await this.refreshModel();
          this.emitChange();
        }).then(resolve, error => { this.fail(error); reject(error); });
      });
    });
  }

  activatePreset(name: string): Promise<void> {
    return this.enqueue(async () => {
      if (!this.fullModel?.presets.some(preset => preset.name === name)) throw new HostError("UNKNOWN_PRESET", `${name} is not a configuration row in this design`);
      await this.frame!.execute("config.activate", { row: name });
      await this.refreshModel();
      this.emitChange();
    }).catch(error => { this.fail(error); throw error; });
  }

  private setSuppressed(feature: string, suppressed: boolean): Promise<void> {
    return this.enqueue(async () => {
      if (!this.fullModel?.switches.some(item => item.feature === feature)) throw new HostError("UNKNOWN_FEATURE", `${feature} is not configurable in this design`);
      await this.frame!.execute("timeline.suppress", { feature, suppressed });
      await this.refreshModel();
      this.emitChange();
    }).catch(error => { this.fail(error); throw error; });
  }

  private enqueue<T>(task: () => Promise<T>): Promise<T> {
    const result = this.operation.then(task, task);
    this.operation = result.catch(() => {});
    return result;
  }

  private emitChange(): void {
    if (!this.fullModel) return;
    const values = Object.fromEntries(this.fullModel.parameters.map(parameter => [parameter.name, parameter.expression]));
    this.emit("pf-change", { values, row: this.currentRow, modified: this.modified } satisfies ChangeDetail);
  }

  async exportFile(format: "step" | "stl" | "3mf" | "glb"): Promise<unknown> {
    await this.load();
    if (!this.frame) throw new HostError("NOT_OPEN", "SolidCraft is not open");
    try {
      const exported = await this.enqueue(() => this.frame!.exportFile(format));
      const name = safeName(this.fullModel?.presets.find(preset => preset.active)?.name ?? this.namespace());
      downloadBytes(`${name}.${format}`, exported.bytes);
      return exported.result;
    } catch (error) {
      this.fail(error);
      throw error;
    }
  }

  async commit(): Promise<{ name: string; revision: number; text: string }> {
    await this.load();
    if (!this.frame) throw new HostError("NOT_OPEN", "SolidCraft is not open");
    const result = await this.enqueue(async () => {
      const exported = await this.frame!.exportDesign();
      const name = exported.name.endsWith(".json") ? exported.name : `${exported.name}.json`;
      downloadText(name, exported.text);
      await this.frame!.markSaved(exported.revision);
      return { name, revision: exported.revision, text: exported.text };
    });
    this.emit("pf-commit", result);
    return result;
  }

  private status(message: string): void {
    const status = this.root.querySelector<HTMLElement>(".pf-status");
    if (status) status.textContent = message;
  }
  private emit(type: string, detail: unknown): void { this.dispatchEvent(new CustomEvent(type, { detail, bubbles: true, composed: true })); }
  private fail(error: unknown): void {
    const detail = errorMessage(error);
    if (this.fullModel && this.panel) {
      const narrowed = narrowPanelModel(this.fullModel, this.getAttribute("params")?.split(/\s+/).filter(Boolean));
      this.panel.update(narrowed, { ...(this.currentRow ? { row: this.currentRow } : {}), modified: this.modified });
    }
    this.panel?.setError(detail.message, detail.parameter);
    this.status(detail.message);
    this.emit("pf-error", detail);
  }

  private async showBakedPreview(): Promise<void> {
    if (this.frame) return;
    const src = new URL(this.source(), document.baseURI);
    // Only a design has baked assets: a STEP, STL or GLB source is opened by
    // SolidCraft itself and must not probe a neighbouring `out/` (R10).
    if (!/\.(sc|sc\.json|json)$/i.test(src.pathname)) return;
    // An explicit `baked` is a site-root path; the default sits beside the
    // design, where `partframe bake` writes it (`bakedDir`, default `out/`).
    const attribute = this.getAttribute("baked");
    const baked = attribute ?? (await siteManifest())?.baked ?? DEFAULT_BAKED_DIR;
    const base = attribute ? document.baseURI : new URL(".", src).href;
    const design = await fetch(src, { credentials: "omit" });
    if (!design.ok) return;
    const designBytes = await design.arrayBuffer();
    if (designBytes.byteLength > 16 * 1024 * 1024) return;
    const manifestUrl = new URL("manifest.json", new URL(baked.endsWith("/") ? baked : `${baked}/`, base));
    const response = await fetch(manifestUrl, { credentials: "omit" });
    if (!response.ok) return;
    const manifest = await response.json() as Manifest;
    if (manifest.schema !== "partframe.manifest/1" || manifest.source.sha256 !== await sha256(designBytes)) return;
    for (const [name, expected] of Object.entries(manifest.source.linked)) {
      const linked = await fetch(new URL(name, src), { credentials: "omit" });
      if (!linked.ok || await sha256(await linked.arrayBuffer()) !== expected) return;
    }
    const row = this.requestedRow();
    const asset = row ? manifest.presets[row]?.glb ?? manifest.default.glb : manifest.default.glb;
    const viewer = document.createElement("model-viewer");
    viewer.setAttribute("src", new URL(asset, manifestUrl).href);
    viewer.setAttribute("camera-controls", "");
    viewer.setAttribute("interaction-prompt", "none");
    viewer.setAttribute("data-partframe-preview", "");
    viewer.className = "pf-preview";
    this.root.querySelector<HTMLElement>(".pf-preview-slot")!.replaceChildren(viewer);
  }
}

if (!customElements.get("part-frame")) customElements.define("part-frame", PartFrameElement);
