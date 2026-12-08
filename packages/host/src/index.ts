// SPDX-FileCopyrightText: 2026 partframe contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

export interface FrameOptions {
  src: string;
  solidcraftBase: string;
  allowOrigins?: string[];
  maxBytes?: number;
  openTimeoutMs?: number;
}

export interface OpenedDesign { name: string; revision: number }
export interface ExportedDesign {
  name: string;
  revision: number;
  dirty: boolean;
  text: string;
  document_id?: string;
  format?: "json";
}

export interface SolidCraftFrame {
  open(): Promise<OpenedDesign>;
  execute(command: string, params: object): Promise<unknown>;
  inspect(params?: object): Promise<unknown>;
  exportFile(format: "step" | "stl" | "3mf" | "glb"): Promise<{ name: string; bytes: Uint8Array; result: unknown }>;
  exportDesign(): Promise<ExportedDesign>;
  markSaved(revision: number): Promise<void>;
  dispose(): void;
}

interface SolidCraftApi {
  request(method: string, params?: object): Promise<Record<string, unknown>>;
  execute(command: string, params?: object): Promise<unknown>;
  inspect(params?: object): Promise<unknown>;
  commands(): Promise<unknown>;
  readFile?(path: string): Promise<Uint8Array | ArrayBuffer>;
}

export class HostError extends Error {
  readonly code: string;
  constructor(code: string, message: string, options?: ErrorOptions) {
    super(message, options);
    this.name = "HostError";
    this.code = code;
  }
}

const DEFAULT_MAX_BYTES = 16 * 1024 * 1024;
const DEFAULT_TIMEOUT = 180_000;

function resolved(url: string): URL {
  return new URL(url, document.baseURI);
}

function allowedOrigins(origins?: string[]): Set<string> {
  return new Set((origins ?? ["self"]).map(origin => origin === "self" ? location.origin : new URL(origin).origin));
}

function assertAllowed(url: URL, origins: Set<string>): void {
  if (url.username || url.password) throw new HostError("ORIGIN_NOT_ALLOWED", "Design URLs must not contain credentials");
  if (!origins.has(url.origin)) throw new HostError("ORIGIN_NOT_ALLOWED", `${url.origin} is not in the partframe origin allow-list`);
}

async function fetchBounded(source: URL, origins: Set<string>, maxBytes: number): Promise<void> {
  const response = await fetch(source, { credentials: "omit", redirect: "follow" });
  if (!response.ok) throw new HostError("LOAD_FAILED", `Cannot open design (${response.status} ${response.statusText})`);
  assertAllowed(new URL(response.url || source), origins);
  const declared = Number(response.headers.get("content-length") ?? 0);
  if (declared > maxBytes) throw new HostError("FILE_TOO_LARGE", `Design is ${declared} bytes; the limit is ${maxBytes}`);
  if (!response.body) {
    const bytes = (await response.arrayBuffer()).byteLength;
    if (bytes > maxBytes) throw new HostError("FILE_TOO_LARGE", `Design exceeds the ${maxBytes}-byte limit`);
    return;
  }
  const reader = response.body.getReader();
  let received = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      received += value?.byteLength ?? 0;
      if (received > maxBytes) {
        await reader.cancel();
        throw new HostError("FILE_TOO_LARGE", `Design exceeds the ${maxBytes}-byte limit`);
      }
    }
  } finally {
    reader.releaseLock();
  }
}

function apiFor(frame: HTMLIFrameElement): SolidCraftApi {
  const api = (frame.contentWindow as unknown as { solidcraft?: SolidCraftApi } | null)?.solidcraft;
  if (!api) throw new HostError("LOAD_FAILED", "SolidCraft's browser API is not available; check the web build and same-origin hosting");
  return api;
}

function designNames(source: URL): Set<string> {
  const name = decodeURIComponent(source.pathname.split("/").pop() ?? "design");
  const names = new Set([name]);
  if (name.endsWith(".sc")) names.add(name.slice(0, -3));
  return names;
}

function commandIds(registry: unknown): Set<string> {
  const value = registry as { commands?: unknown } | unknown[];
  const commands = Array.isArray(value) ? value : Array.isArray(value.commands) ? value.commands : [];
  return new Set(commands.map(command => typeof command === "string" ? command : (command as { id?: unknown }).id).filter((id): id is string => typeof id === "string"));
}

/** Mount a same-origin, unmodified SolidCraft editor build. No design bytes are parsed here. */
export function mountFrame(container: HTMLElement, opts: FrameOptions): SolidCraftFrame {
  const origins = allowedOrigins(opts.allowOrigins);
  const source = resolved(opts.src);
  const base = resolved(opts.solidcraftBase);
  const maxBytes = opts.maxBytes ?? DEFAULT_MAX_BYTES;
  const timeout = opts.openTimeoutMs ?? DEFAULT_TIMEOUT;
  if (!Number.isSafeInteger(maxBytes) || maxBytes <= 0 || maxBytes > DEFAULT_MAX_BYTES) {
    throw new HostError("INVALID_SIZE_CAP", `maxBytes must be between 1 and ${DEFAULT_MAX_BYTES}`);
  }
  assertAllowed(source, origins);
  if (base.origin !== location.origin) {
    throw new HostError("ORIGIN_NOT_ALLOWED", `SolidCraft must be self-hosted on ${location.origin}, not ${base.origin}`);
  }
  let iframe: HTMLIFrameElement | undefined;
  let opened: OpenedDesign | undefined;
  let opening: Promise<OpenedDesign> | undefined;
  let registry: Promise<Set<string>> | undefined;
  let disposed = false;

  const api = (): SolidCraftApi => {
    if (disposed) throw new HostError("DISPOSED", "The SolidCraft frame has been disposed");
    if (!iframe) throw new HostError("NOT_OPEN", "Call open() before using SolidCraft");
    return apiFor(iframe);
  };

  const delay = (milliseconds: number): Promise<void> => new Promise(resolve => setTimeout(resolve, milliseconds));

  const open = (): Promise<OpenedDesign> => {
    if (opened) return Promise.resolve(opened);
    if (opening) return opening;
    if (disposed) return Promise.reject(new HostError("DISPOSED", "The SolidCraft frame has been disposed"));
    opening = (async () => {
      // Bound the source before asking SolidCraft to fetch it. The upstream loader
      // performs the second fetch and handles both native JSON and ZIP containers.
      await fetchBounded(source, origins, maxBytes);
      if (disposed) throw new HostError("DISPOSED", "The SolidCraft frame has been disposed");
      const appUrl = new URL(base.pathname.endsWith(".html") ? base : new URL("index.html", base));
      appUrl.searchParams.set("embed", "editor");
      appUrl.searchParams.set("open", source.href);
      iframe = document.createElement("iframe");
      iframe.src = appUrl.href;
      iframe.title = "SolidCraft editor";
      iframe.referrerPolicy = "no-referrer";
      iframe.setAttribute("data-partframe-solidcraft", "");
      Object.assign(iframe.style, { width: "100%", height: "100%", border: "0", display: "block" });
      container.replaceChildren(iframe);
      const deadline = Date.now() + timeout;
      const expectedNames = designNames(source);
      let lastError: unknown;
      while (Date.now() < deadline) {
        if (disposed) throw new HostError("DISPOSED", "The SolidCraft frame has been disposed");
        try {
          const exported = await api().request("document.export");
          if (typeof exported.name === "string" && expectedNames.has(exported.name) && typeof exported.revision === "number") {
            opened = { name: exported.name, revision: exported.revision };
            return opened;
          }
        } catch (error) {
          lastError = error;
        }
        await delay(100);
      }
      throw new HostError("TIMEOUT", `SolidCraft did not open ${source.href} within ${timeout} ms`, { cause: lastError });
    })().catch(error => {
      opened = undefined;
      opening = undefined;
      throw error;
    });
    return opening;
  };

  return {
    open,
    async execute(command, params) {
      await open();
      if (!registry) {
        registry = Promise.resolve(api().commands()).then(commandIds).catch(error => {
          registry = undefined;
          throw new HostError("LOAD_FAILED", "Cannot read SolidCraft's command registry", { cause: error });
        });
      }
      const commands = await registry;
      if (!commands.has(command)) throw new HostError("COMMAND_NOT_REGISTERED", `${command} is not registered in this SolidCraft release`);
      return await api().execute(command, params);
    },
    async inspect(params = {}) {
      await open();
      return await api().inspect(params);
    },
    async exportFile(format) {
      await open();
      const application = api();
      if (!application.readFile) {
        throw new HostError("UPSTREAM_FILE_BYTES", "This SolidCraft release cannot return export bytes to the host; upstream issue https://github.com/tangency-labs/solidcraft/issues/15274 tracks readFile/writeFile");
      }
      const path = `/upload/partframe-${crypto.randomUUID()}.${format}`;
      const result = await api().execute("file.export", {
        path,
        format,
        ...(format === "stl" || format === "3mf" ? { lay_on_print_faces: true } : {}),
      });
      const bytes = await application.readFile(path);
      return { name: `part.${format}`, bytes: bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes), result };
    },
    async exportDesign() {
      await open();
      const result = await api().request("document.export");
      if (typeof result.name !== "string" || typeof result.revision !== "number" || typeof result.dirty !== "boolean" || typeof result.text !== "string") {
        throw new HostError("LOAD_FAILED", "document.export returned an invalid reply");
      }
      return {
        name: result.name,
        revision: result.revision,
        dirty: result.dirty,
        text: result.text,
        ...(typeof result.document_id === "string" ? { document_id: result.document_id } : {}),
        ...(result.format === "json" ? { format: "json" as const } : {}),
      };
    },
    async markSaved(revision) {
      await open();
      if (!Number.isSafeInteger(revision) || revision < 0) throw new HostError("INVALID_REVISION", "A saved revision must be a non-negative safe integer");
      await api().request("document.saved", { revision });
    },
    dispose() {
      disposed = true;
      iframe?.remove();
      iframe = undefined;
      container.replaceChildren();
    },
  };
}

export {
  DEFAULT_BAKED_DIR,
  DEFAULT_SOLIDCRAFT_DIR,
  WEB_MANIFEST_NAME,
  parseWebManifest,
  webPath,
} from "./site.js";
export type { WebManifest } from "./site.js";
