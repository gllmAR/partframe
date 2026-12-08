// SPDX-FileCopyrightText: 2026 partframe contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

import "@partframe/element";
import { substituteFences } from "./fence.js";
import { installLinkStyles, mountMarkdownLinks } from "./links.js";
import type { PartframeLinkOptions } from "./links.js";

function escape(value: string): string {
  return value.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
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
  hook.beforeEach(markdown => preserveMarkdownLinks(substituteFences(markdown)));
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
export { renderFence, substituteFences } from "./fence.js";
export default docsifyPartframe;
