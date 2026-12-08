// SPDX-FileCopyrightText: 2026 partframe contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

import "@partframe/element";
import { installLinkStyles, mountMarkdownLinks } from "./links.js";
import type { PartframeLinkOptions } from "./links.js";

const ATTRIBUTES = new Set(["src", "solidcraft", "baked", "preset", "params", "loading", "mode", "id"]);

function escape(value: string): string {
  return value.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

export function renderFence(source: string): string {
  const attributes: string[] = [];
  for (const match of source.matchAll(/([a-zA-Z][\w-]*)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s]+))/g)) {
    const name = match[1];
    const value = match[2] ?? match[3] ?? match[4];
    if (name && ATTRIBUTES.has(name) && value !== undefined) attributes.push(`${name}="${escape(value)}"`);
  }
  if (!attributes.some(attribute => attribute.startsWith("src="))) throw new Error("part-frame fence requires src");
  return `<part-frame ${attributes.join(" ")}></part-frame>`;
}

interface DocsifyHook {
  beforeEach(callback: (markdown: string) => string): void;
  doneEach(callback: () => void): void;
}
interface DocsifyInstance {
  plugins?: Array<(hook: DocsifyHook) => void>;
  partframe?: PartframeLinkOptions;
}

function preserveMarkdownLinks(markdown: string): string {
  const code: string[] = [];
  const withoutCode = markdown.replace(/```[\s\S]*?```/g, block => `\u0000DOCSH_CODE_${code.push(block) - 1}\u0000`);
  const linked = withoutCode.replace(/(^|[^!])\[([^\]]+)\]\(([^)\s]+)(?:\s+(?:"[^"]*"|'[^']*'))?\)/gm, (_match, prefix: string, label: string, href: string) =>
    `${prefix}<a href="${escape(href)}" data-partframe-href="${escape(href)}">${escape(label)}</a>`);
  return linked.replace(/\u0000DOCSH_CODE_(\d+)\u0000/g, (_match, index: string) => code[Number(index)]!);
}

/** Mount the same element as hand-written HTML; fence attributes are allow-listed. */
export function docsifyPartframe(hook: DocsifyHook): void {
  hook.beforeEach(markdown => preserveMarkdownLinks(markdown.replace(/^```part-frame\s*\n([\s\S]*?)^```\s*$/gm, (_fence, source: string) => renderFence(source))));
  hook.doneEach(() => {
    installLinkStyles();
    mountMarkdownLinks(document, docsify?.partframe);
  });
}

const docsify = (globalThis as { $docsify?: DocsifyInstance }).$docsify;
if (docsify) {
  const plugins = docsify.plugins ?? [];
  plugins.push(docsifyPartframe);
  docsify.plugins = plugins;
}

export { mountMarkdownLinks } from "./links.js";
export type { PartframeLinkOptions } from "./links.js";
export default docsifyPartframe;
