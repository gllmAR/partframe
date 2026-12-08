// SPDX-FileCopyrightText: 2026 partframe contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

/** Attributes a fence may set: the element's own, and nothing else. */
const ATTRIBUTES = new Set(["src", "solidcraft", "baked", "preset", "params", "loading", "mode", "chrome", "id"]);

/** Fence info string, e.g. ```` ```part-frame ````. */
const INFO = "part-frame";

function escape(value: string): string {
  return value.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

/** One fence body → one `<part-frame>`, attributes allow-listed and escaped. */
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

interface Fence {
  marker: string;
  info: string;
  body: string;
  end: number;
}

/**
 * Read the fence opening at *line*, if any: three or more backticks or tildes,
 * then an info string. A longer fence contains a shorter one, so a page can
 * show a `part-frame` fence as an example without mounting it.
 */
const OPENING = /^(`{3,}|~{3,})[ \t]*(\S*)[ \t]*$/;

function readFence(lines: string[], start: number): Fence | undefined {
  const opening = OPENING.exec(lines[start] ?? "");
  if (!opening) return undefined;
  const marker = opening[1]!;
  const closing = new RegExp(`^${marker[0]}{${marker.length},}[ \\t]*$`);
  const body: string[] = [];
  let end = start + 1;
  for (; end < lines.length && !closing.test(lines[end]!); end++) body.push(lines[end]!);
  return { marker, info: opening[2] ?? "", body: body.join("\n"), end: Math.min(end, lines.length - 1) };
}

/**
 * Replace every ```part-frame fence with one `<part-frame>`, and leave every
 * other fenced block exactly as it was — including a `part-frame` fence shown
 * inside a longer fence, which is how documentation quotes its own syntax.
 */
export function substituteFences(markdown: string): string {
  const lines = markdown.split("\n");
  const out: string[] = [];
  for (let index = 0; index < lines.length; index++) {
    const fence = readFence(lines, index);
    if (!fence) {
      out.push(lines[index]!);
      continue;
    }
    if (fence.marker.length === 3 && fence.info === INFO) out.push(renderFence(fence.body));
    else out.push(...lines.slice(index, fence.end + 1));
    index = fence.end;
  }
  return out.join("\n");
}
