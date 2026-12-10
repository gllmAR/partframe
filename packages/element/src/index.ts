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
.pf-shell { display:grid; grid-template-rows:minmax(260px,1fr) auto; min-height:320px; border:1px solid #d7dbe1; border-radius:var(--pf-radius,12px); overflow:hidden; background:var(--pf-bg,#fff); box-shadow:0 1px 2px rgba(16,24,40,.06), 0 8px 24px -12px rgba(16,24,40,.18); }
.pf-stage { position:relative; min-height:260px; background:linear-gradient(180deg,#f7f8fa,#eceef2); }
.pf-frame { position:absolute; inset:0; }
/* The preview is the viewer: the overlay never covers it, only its chip does. */
.pf-placeholder { position:absolute; inset:auto .7rem .7rem auto; display:flex; align-items:center; pointer-events:none; }
.pf-placeholder[hidden] { display:none; }
.pf-open { pointer-events:auto; display:inline-flex; align-items:center; gap:.4rem; padding:.4rem .7rem; border:1px solid #cbd2da; border-radius:999px; background:rgba(255,255,255,.94); color:#20242a; font:600 .78rem/1 system-ui,sans-serif; letter-spacing:.01em; cursor:pointer; box-shadow:0 1px 2px rgba(16,24,40,.12); backdrop-filter:blur(6px); }
.pf-open:hover { background:#fff; border-color:#a9b3bf; }
.pf-open:focus-visible { outline:2px solid var(--pf-accent,#cc3333); outline-offset:2px; }
.pf-open[disabled] { cursor:progress; color:#68707b; }
.pf-open svg { width:15px; height:15px; flex:none; }
.pf-spinner { width:13px; height:13px; border:2px solid #c3c9d1; border-top-color:#68707b; border-radius:50%; animation:pf-spin .8s linear infinite; }
@keyframes pf-spin { to { transform:rotate(360deg); } }
.pf-stage:focus-visible { outline:2px solid var(--pf-accent,#cc3333); outline-offset:-2px; }
.pf-hint { position:absolute; width:1px; height:1px; margin:-1px; padding:0; overflow:hidden; clip:rect(0 0 0 0); white-space:nowrap; border:0; }
@media (prefers-reduced-motion: reduce) { .pf-spinner { animation-duration:2.4s; } }
.pf-preview { position:absolute; inset:0; width:100%; height:100%; }
.pf-toolbar { display:flex; gap:.5rem; align-items:center; padding:.5rem .75rem; border-top:1px solid #e6e9ee; background:var(--pf-bg,#fff); }
:host([mode="view"]) .pf-commit { display:none; }
button, input, select { font:inherit; }
button { border:1px solid #b7bdc7; border-radius:999px; padding:.35rem .8rem; background:#fff; color:inherit; cursor:pointer; }
button:hover { background:#f4f5f7; }
button:focus-visible { outline:2px solid var(--pf-accent,#cc3333); outline-offset:2px; }
.pf-panel { display:grid; grid-template-columns:repeat(auto-fit,minmax(190px,1fr)); gap:.65rem .9rem; padding:.75rem; }
.pf-preset, .pf-parameter { display:grid; gap:.3rem; align-content:start; }
.pf-reset { justify-self:start; padding:.2rem .6rem; font-size:.78rem; color:var(--pf-ink,#20242a); }
.pf-parameter-label { font-weight:600; }
.pf-unit { margin-left:.4rem; color:#68707b; font-size:.85em; font-weight:400; }
.pf-input { display:grid; gap:.35rem; }
.pf-input input[type=text], select { width:100%; min-width:0; border:1px solid #b7bdc7; border-radius:4px; padding:.35rem .45rem; background:#fff; color:inherit; }
.pf-input input[type=range] { width:100%; }
.pf-switch { display:flex; gap:.45rem; align-items:center; }
.pf-control-error, .pf-panel-error, .pf-error { color:var(--pf-error,#b3261e); font-size:.85rem; }
.pf-readouts { display:grid; grid-template-columns:auto 1fr; gap:.2rem .6rem; margin:0; }
.pf-readouts dt { font-weight:600; }.pf-readouts dd { margin:0; }
.pf-status { margin-left:auto; display:inline-flex; align-items:center; gap:.35rem; color:#68707b; font-size:.8rem; }
.pf-status::before { content:""; width:6px; height:6px; border-radius:50%; background:currentColor; opacity:.55; }
.pf-status.pf-status-error { color:var(--pf-error,#b3261e); }
@media (prefers-color-scheme:dark) { :host { --pf-ink:#e7e9ed; --pf-bg:#202226; } .pf-stage { background:linear-gradient(180deg,#2b2e33,#22252a); } button,.pf-input input[type=text],select { background:#292c31; color:inherit; } .pf-open { background:rgba(41,44,49,.94); border-color:#3b4047; color:#e7e9ed; } .pf-open:hover { background:#2f333a; border-color:#4b515a; } .pf-spinner { border-color:#4b515a; border-top-color:#c3c9d1; } }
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
    this.root.innerHTML = `<style>${STYLE}</style><div class="pf-shell"><div class="pf-stage" role="group" aria-label="3D preview"><span class="pf-hint" id="pf-hint">Arrow keys orbit the model, plus and minus zoom. Open in SolidCraft for the full editor.</span><div class="pf-preview-slot"></div><div class="pf-frame"></div><div class="pf-placeholder"><button class="pf-open" type="button"><svg viewBox="0 0 24 24" aria-hidden="true" fill="currentColor"><path d="M12 2.6 3.2 7v10L12 21.4 20.8 17V7L12 2.6Zm0 2.3 6.5 3.3L12 11.5 5.5 8.2 12 4.9ZM5.3 10.2l5.6 2.8v5.9l-5.6-2.8v-5.9Zm7.8 8.7v-5.9l5.6-2.8v5.9l-5.6 2.8Z"/></svg><span class="pf-open-label">Open in SolidCraft</span></button></div></div><div class="pf-panel-slot"></div><div class="pf-toolbar"><button type="button" class="pf-commit">Commit</button><button type="button" class="pf-export">Export STEP</button><span class="pf-status" role="status" aria-live="polite"></span></div></div>`;
    this.root.querySelector<HTMLButtonElement>(".pf-commit")!.addEventListener("click", () => void this.commit().catch(() => {}));
    this.root.querySelector<HTMLButtonElement>(".pf-export")!.addEventListener("click", () => void this.exportFile("step").catch(() => {}));
    this.root.querySelector<HTMLButtonElement>(".pf-open")!.addEventListener("click", () => void this.load().catch(() => {}));
    const stage = this.root.querySelector<HTMLElement>(".pf-stage")!;
    stage.setAttribute("aria-describedby", "pf-hint");
    stage.addEventListener("keydown", event => this.previewKey(event));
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
    const chrome = this.getAttribute("chrome");
    if (chrome !== null && !["full", "folded", "minimal"].includes(chrome)) {
      this.fail(new HostError("INVALID_CHROME", `Unknown chrome mode ${chrome}; use full, folded or minimal`));
      return;
    }
    if (mode === "eager") {
      this.chip("Loading SolidCraft…", true);
      queueMicrotask(() => this.load());
    } else if (mode === "interaction") {
      this.chip("Open in SolidCraft", false);
      this.status("Preview");
    } else {
      this.chip("Loading SolidCraft…", true);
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
    this.root.querySelector<HTMLElement>(".pf-stage")!.removeAttribute("tabindex");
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
    const chrome = this.chromeMode();
    if (!this.frame || chrome === "full") return;
    try {
      await this.frame.execute("view.ribbon_tabs_only", { on: true });
      if (chrome !== "minimal") return;
      for (const command of ["view.browser", "view.timeline", "view.navigation_bar"]) {
        await this.frame.execute(command, { visible: false });
      }
    } catch { /* The view is still usable with the default chrome. */ }
  }

  /** `folded` unless a page says otherwise; a viewer starts with no panels. */
  private chromeMode(): "full" | "folded" | "minimal" {
    const explicit = this.getAttribute("chrome")?.toLowerCase();
    if (explicit === "full" || explicit === "folded" || explicit === "minimal") return explicit;
    return this.getAttribute("mode") === "view" ? "minimal" : "folded";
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

  /** The one control over the preview: open SolidCraft, or say it is loading. */
  private chip(label: string, busy: boolean): void {
    const placeholder = this.root.querySelector<HTMLElement>(".pf-placeholder")!;
    const button = this.root.querySelector<HTMLButtonElement>(".pf-open")!;
    const text = button.querySelector<HTMLElement>(".pf-open-label")!;
    placeholder.hidden = false;
    button.disabled = busy;
    button.setAttribute("aria-label", busy ? label : `${label}: ${this.getAttribute("src") ?? "this part"}`);
    text.textContent = label;
    const icon = button.querySelector<SVGElement>("svg");
    if (icon) icon.style.display = busy ? "none" : "";
    let spinner = button.querySelector<HTMLElement>(".pf-spinner");
    if (busy && !spinner) {
      spinner = document.createElement("span");
      spinner.className = "pf-spinner";
      spinner.setAttribute("aria-hidden", "true");
      button.prepend(spinner);
    } else if (!busy && spinner) spinner.remove();
  }

  /** Orbit and zoom the baked preview from the keyboard (there is no SolidCraft yet). */
  private previewKey(event: KeyboardEvent): void {
    if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey) return;
    const viewer = this.previewViewer();
    if (!viewer || this.frame) return;
    const orbit = this.orbit();
    let handled = true;
    switch (event.key) {
      case "ArrowLeft": orbit.azimuth -= 10; break;
      case "ArrowRight": orbit.azimuth += 10; break;
      case "ArrowUp": orbit.elevation = Math.min(160, orbit.elevation + 5); break;
      case "ArrowDown": orbit.elevation = Math.max(20, orbit.elevation - 5); break;
      case "+": case "=": orbit.fieldOfView = Math.max(15, orbit.fieldOfView - 5); break;
      case "-": case "_": orbit.fieldOfView = Math.min(60, orbit.fieldOfView + 5); break;
      case "Home": Object.assign(orbit, { azimuth: 35, elevation: 65, fieldOfView: 35 }); break;
      default: handled = false;
    }
    if (!handled) return;
    event.preventDefault();
    viewer.setAttribute("camera-orbit", `${orbit.azimuth}deg ${orbit.elevation}deg auto`);
    viewer.setAttribute("field-of-view", `${orbit.fieldOfView}deg`);
  }

  private previewViewer(): HTMLElement | undefined {
    return this.root.querySelector<HTMLElement>(".pf-preview-slot model-viewer") ?? undefined;
  }

  /** Current orbit, falling back to the angles `showBakedPreview` sets. */
  private orbit(): { azimuth: number; elevation: number; fieldOfView: number } {
    const viewer = this.previewViewer();
    const [azimuth, elevation] = (viewer?.getAttribute("camera-orbit") ?? "35deg 65deg auto").split(/\s+/);
    return {
      azimuth: Number.parseFloat(azimuth ?? "35") || 35,
      elevation: Number.parseFloat(elevation ?? "65") || 65,
      fieldOfView: Number.parseFloat(viewer?.getAttribute("field-of-view") ?? "35") || 35,
    };
  }

  private status(message: string, kind: "ok" | "error" = "ok"): void {
    const status = this.root.querySelector<HTMLElement>(".pf-status");
    if (!status) return;
    status.textContent = message;
    status.classList.toggle("pf-status-error", kind === "error");
  }
  private emit(type: string, detail: unknown): void { this.dispatchEvent(new CustomEvent(type, { detail, bubbles: true, composed: true })); }
  private fail(error: unknown): void {
    const detail = errorMessage(error);
    if (this.fullModel && this.panel) {
      const narrowed = narrowPanelModel(this.fullModel, this.getAttribute("params")?.split(/\s+/).filter(Boolean));
      this.panel.update(narrowed, { ...(this.currentRow ? { row: this.currentRow } : {}), modified: this.modified });
    }
    this.panel?.setError(detail.message, detail.parameter);
    this.status(detail.message, "error");
    if (!this.fullModel) this.chip("Retry SolidCraft", false);
    this.emit("pf-error", detail);
  }

  private async showBakedPreview(): Promise<void> {
    if (this.frame) return;
    // A new source means a different design: never leave the previous model up.
    this.root.querySelector<HTMLElement>(".pf-preview-slot")!.replaceChildren();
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
    viewer.setAttribute("camera-orbit", "35deg 65deg auto");
    viewer.setAttribute("shadow-intensity", "0.4");
    viewer.setAttribute("exposure", "1");
    viewer.setAttribute("data-partframe-preview", "");
    viewer.className = "pf-preview";
    this.root.querySelector<HTMLElement>(".pf-preview-slot")!.replaceChildren(viewer);
    this.root.querySelector<HTMLElement>(".pf-stage")!.setAttribute("tabindex", "0");
    if (!this.frame) this.status("Preview");
  }
}

if (!customElements.get("part-frame")) customElements.define("part-frame", PartFrameElement);
