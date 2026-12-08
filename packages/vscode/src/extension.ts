// SPDX-FileCopyrightText: 2026 partframe contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

import * as vscode from "vscode";
import { execFile, spawn } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { ensureSolidcraft } from "./upstream.js";
import type { InstalledSolidcraft } from "./upstream.js";

const exec = promisify(execFile);
const readyEmitter = new vscode.EventEmitter<string>();
export const onDidPartframeReady = readyEmitter.event;

interface ActiveEditor { panel: vscode.WebviewPanel; document: vscode.CustomDocument; installed: InstalledSolidcraft }
let active: ActiveEditor | undefined;
let installing: Promise<InstalledSolidcraft> | undefined;
let writing = false;
const pending = new Map<string, { resolve(value: unknown): void; reject(error: Error): void }>();

function installed(context: vscode.ExtensionContext): Promise<InstalledSolidcraft> {
  installing ??= ensureSolidcraft(context).catch(error => { installing = undefined; throw error; });
  return installing;
}

function script(source: string, expectedName: string): string {
  return `<script>
const host = acquireVsCodeApi();
const callbacks = new Map();
let sequence = 0;
const app = () => window.solidcraft;
function call(method, params) {
  const id = String(++sequence);
  return new Promise((resolve, reject) => {
    callbacks.set(id, {resolve, reject});
    host.postMessage({type: 'host-call', id, method, params});
  });
}
async function execute(command, params) {
  const started = Date.now();
  while (typeof app()?.execute !== 'function') {
    if (Date.now() - started > 180000) throw new Error('SolidCraft did not start');
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  return await app().execute(command, params);
}
async function ready() {
  const started = Date.now();
  while (Date.now() - started < 180000) {
    try {
      const exported = await app().request('document.export');
      if (exported.name === ${JSON.stringify(expectedName)}) {
        host.postMessage({type: 'ready', name: exported.name, revision: exported.revision});
        return;
      }
    } catch {}
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  host.postMessage({type: 'error', message: 'SolidCraft did not open the design'});
}
window.addEventListener('message', async event => {
  const message = event.data;
  try {
    if (message.type === 'execute') {
      const result = await execute(message.command, message.params);
      host.postMessage({type: 'result', id: message.id, result});
    } else if (message.type === 'commit') {
      const exported = await app().request('document.export');
      host.postMessage({type: 'commit', ...exported});
    } else if (message.type === 'saved') {
      const result = await app().request('document.saved', {revision: message.revision});
      host.postMessage({type: 'result', id: message.id, result});
    } else if (message.type === 'export') {
      if (typeof app().readFile !== 'function') throw new Error('This SolidCraft release cannot return export bytes; see https://github.com/tangency-labs/solidcraft/issues/15274');
      const path = '/upload/partframe-' + crypto.randomUUID() + '.' + message.format;
      const result = await execute('file.export', {path, format: message.format});
      const bytes = new Uint8Array(await app().readFile(path));
      let binary = '';
      for (let index = 0; index < bytes.length; index += 32768) binary += String.fromCharCode(...bytes.subarray(index, index + 32768));
      host.postMessage({type: 'export', name: message.format, result, bytes: btoa(binary)});
    } else if (message.type === 'reload') {
      location.reload();
    }
  } catch (error) {
    host.postMessage({type: 'result', id: message.id, error: String(error)});
  }
});
ready();
</script>`;
}

async function render(context: vscode.ExtensionContext, editor: ActiveEditor): Promise<void> {
  const { panel, document, installed } = editor;
  const upstreamIndex = path.join(installed.root, "index.html");
  const base = panel.webview.asWebviewUri(vscode.Uri.file(installed.root)).toString();
  const design = panel.webview.asWebviewUri(document.uri).toString();
  const csp = [
    "default-src 'none'",
    `img-src ${panel.webview.cspSource} data: blob:`,
    `script-src ${panel.webview.cspSource} 'unsafe-inline' 'unsafe-eval' 'wasm-unsafe-eval'`,
    `style-src ${panel.webview.cspSource} 'unsafe-inline'`,
    `font-src ${panel.webview.cspSource} data:`,
    `connect-src ${panel.webview.cspSource} data: blob:`,
    `frame-src ${panel.webview.cspSource}`,
    `worker-src ${panel.webview.cspSource} blob:`,
    "manifest-src 'none'",
  ].join("; ");
  const expectedName = path.basename(document.uri.fsPath).replace(/\.sc$/, "");
  const bootstrap = `<base href="${base}/"><meta http-equiv="Content-Security-Policy" content="${csp}"><script>const u=new URL(location.href);u.searchParams.set('embed','editor');u.searchParams.set('open',${JSON.stringify(design)});history.replaceState(null,'',u);</script>`;
  const upstream = await readFile(upstreamIndex, "utf8");
  panel.webview.html = upstream
    .replace('<meta charset="utf-8">', `<meta charset="utf-8">${bootstrap}`)
    .replace('<link rel="manifest" href="manifest.webmanifest">', "")
    .replace("</body>", `${script(design, expectedName)}</body>`);
}

async function commit(editor: ActiveEditor, message: Record<string, unknown>): Promise<void> {
  const text = message.text;
  const revision = message.revision;
  if (typeof text !== "string" || typeof revision !== "number") throw new Error("Invalid document.export reply");
  writing = true;
  try {
    if (editor.document.uri.fsPath.endsWith(".sc")) {
      const temporary = await mkdtemp(path.join(tmpdir(), "partframe-commit-"));
      try {
        const json = path.join(temporary, "design.sc.json");
        await writeFile(json, text, "utf8");
        await exec(editor.installed.cli, ["run", "--in", json, "--save", editor.document.uri.fsPath, "--quiet"], { maxBuffer: 16 * 1024 * 1024 });
      } finally {
        await rm(temporary, { recursive: true, force: true });
      }
    } else {
      await vscode.workspace.fs.writeFile(editor.document.uri, new TextEncoder().encode(text));
    }
    editor.panel.webview.postMessage({ type: "saved", id: message.id, revision });
  } finally {
    setTimeout(() => { writing = false; }, 1000);
  }
}

function desktopApp(): string {
  const configured = vscode.workspace.getConfiguration("partframe").get<string>("solidcraftApp", "");
  if (configured) return configured;
  return process.platform === "darwin" ? "/Applications/SolidCraft.app/Contents/MacOS/SolidCraft" : "solidcraft";
}

export function executeActive(command: string, params: object): Promise<unknown> {
  if (!active) return Promise.reject(new Error("No active partframe design"));
  const id = `extension-${Date.now()}-${Math.random()}`;
  return new Promise((resolve, reject) => {
    pending.set(id, { resolve, reject });
    active!.panel.webview.postMessage({ type: "execute", id, command, params });
  });
}

export function activate(context: vscode.ExtensionContext): void {
  const provider: vscode.CustomReadonlyEditorProvider = {
    async openCustomDocument(uri) { return { uri, dispose() {} }; },
    async resolveCustomEditor(document, panel) {
      const editor: ActiveEditor = { panel, document, installed: await installed(context) };
      active = editor;
      panel.webview.options = {
        enableScripts: true,
        localResourceRoots: [vscode.Uri.file(editor.installed.root), vscode.Uri.file(path.dirname(document.uri.fsPath))],
      };
      const watcher = vscode.workspace.createFileSystemWatcher(document.uri.fsPath);
      watcher.onDidChange(() => {
        if (!writing) void render(context, editor).catch(error => vscode.window.showErrorMessage(String(error)));
      });
      panel.onDidDispose(() => {
        watcher.dispose();
        if (active === editor) active = undefined;
      });
      panel.webview.onDidReceiveMessage(message => {
        void (async () => {
          if (message.type === "ready") readyEmitter.fire(message.name);
          else if (message.type === "commit") await commit(editor, message);
          else if (message.type === "export") {
            const target = await vscode.window.showSaveDialog({
              defaultUri: vscode.Uri.file(path.join(path.dirname(editor.document.uri.fsPath), `part.${message.name}`)),
            });
            if (target) await vscode.workspace.fs.writeFile(target, Buffer.from(message.bytes, "base64"));
          } else if (message.type === "result") {
            const callback = pending.get(message.id);
            pending.delete(message.id);
            if (message.error) callback?.reject(new Error(String(message.error)));
            else callback?.resolve(message.result);
          } else if (message.type === "error") {
            await vscode.window.showErrorMessage(String(message.message));
          }
        })().catch(error => vscode.window.showErrorMessage(error instanceof Error ? error.message : String(error)));
      });
      await render(context, editor);
    },
  };
  context.subscriptions.push(vscode.window.registerCustomEditorProvider("partframe.design", provider, { supportsMultipleEditorsPerDocument: false }));
  context.subscriptions.push(vscode.commands.registerCommand("partframe.commit", () => active?.panel.webview.postMessage({ type: "commit" })));
  context.subscriptions.push(vscode.commands.registerCommand("partframe.export", async () => {
    const format = await vscode.window.showQuickPick(["step", "stl", "3mf", "glb"], { placeHolder: "Export format" });
    if (format && active) active.panel.webview.postMessage({ type: "export", format });
  }));
  context.subscriptions.push(vscode.commands.registerCommand("partframe.editInSolidCraft", () => {
    if (!active) return;
    spawn(desktopApp(), [active.document.uri.fsPath], { detached: true, stdio: "ignore" }).unref();
  }));
  context.subscriptions.push(vscode.commands.registerCommand("partframe.update", async () => {
    await ensureSolidcraft(context, true);
    installing = undefined;
    if (active) {
      active.installed = await installed(context);
      await render(context, active);
    }
  }));
}

export function deactivate(): void {
  readyEmitter.dispose();
  pending.clear();
}
