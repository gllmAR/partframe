// SPDX-FileCopyrightText: 2026 partframe contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

export interface PartframeLinkOptions {
  solidcraft?: string;
  loading?: "visible" | "eager" | "interaction";
  /** Frame chrome for link-mounted elements: full, folded or minimal. */
  chrome?: "full" | "folded" | "minimal";
  baked?: (href: string) => string | undefined;
}

/** The attributes an upgraded link's `<part-frame>` gets, or none. */
export interface LinkFrameAttributes {
  src: string;
  mode: "configure" | "view";
  loading: "visible" | "eager" | "interaction";
  solidcraft?: string;
  chrome?: "full" | "folded" | "minimal";
  baked?: string;
}

const DESIGN = new Set([".sc", ".sc.json", ".solidcraft", ".scprt", ".scasm"]);
const DRAWING = new Set([".scdwg"]);
const MODEL = new Set([".step", ".stp", ".stl", ".3mf", ".obj", ".iges", ".igs"]);
const DOCUMENT = new Set([".svg", ".pdf"]);

function extension(url: URL): string {
  const pathname = url.pathname.toLowerCase();
  if (pathname.endsWith(".sc.json")) return ".sc.json";
  const dot = pathname.lastIndexOf(".");
  return dot >= 0 ? pathname.slice(dot) : "";
}

/**
 * What a link becomes, as data: a design opens a configurator, a drawing or an
 * exchange model opens the view, and every default is the element's own.
 */
export function frameAttributes(href: string, url: URL, options: PartframeLinkOptions = {}): LinkFrameAttributes | undefined {
  const kind = extension(url);
  if (!(DESIGN.has(kind) || DRAWING.has(kind) || MODEL.has(kind))) return undefined;
  const baked = options.baked?.(href);
  return {
    src: url.href,
    mode: DESIGN.has(kind) ? "configure" : "view",
    loading: options.loading ?? "interaction",
    ...(options.solidcraft ? { solidcraft: options.solidcraft } : {}),
    ...(options.chrome ? { chrome: options.chrome } : {}),
    ...(baked ? { baked } : {}),
  };
}

function caption(url: string, label: string): HTMLElement {
  const caption = document.createElement("figcaption");
  const link = document.createElement("a");
  link.href = url;
  link.textContent = label;
  link.setAttribute("download", "");
  caption.append(link);
  return caption;
}

function figure(anchor: HTMLAnchorElement, content: HTMLElement, url: string): HTMLElement {
  const figure = document.createElement("figure");
  figure.className = "partframe-markdown";
  figure.setAttribute("data-partframe-linked", "");
  const label = anchor.textContent?.trim() || decodeURIComponent(new URL(url, document.baseURI).pathname.split("/").pop() || "Download");
  content.setAttribute("aria-label", label);
  figure.append(content, caption(url, label));
  return figure;
}

/** Upgrade ordinary Markdown links into upstream-hosted viewers and configurators. */
export function mountMarkdownLinks(root: ParentNode, options: PartframeLinkOptions = {}): void {
  for (const anchor of root.querySelectorAll<HTMLAnchorElement>("a[href]")) {
    if (anchor.closest("[data-partframe-linked], part-frame")) continue;
    const href = anchor.getAttribute("data-partframe-href") ?? anchor.getAttribute("href")!;
    const url = new URL(href, document.baseURI);
    if (url.origin !== location.origin || url.protocol === "javascript:") continue;
    const kind = extension(url);
    let replacement: HTMLElement | undefined;
    if (kind === ".glb") {
      const viewer = document.createElement("model-viewer");
      viewer.setAttribute("src", url.href);
      viewer.setAttribute("camera-controls", "");
      viewer.setAttribute("interaction-prompt", "none");
      viewer.className = "partframe-glb";
      replacement = viewer;
    } else if (DOCUMENT.has(kind)) {
      const object = document.createElement("object");
      object.data = url.href;
      object.type = kind === ".pdf" ? "application/pdf" : "image/svg+xml";
      object.className = "partframe-document";
      object.textContent = "Open the drawing using the download link below.";
      replacement = object;
    } else {
      const attributes = frameAttributes(href, url, options);
      if (attributes) {
        const frame = document.createElement("part-frame");
        for (const [name, value] of Object.entries(attributes)) frame.setAttribute(name, value);
        replacement = frame;
      }
    }
    if (replacement) anchor.replaceWith(figure(anchor, replacement, href));
  }
}

export function installLinkStyles(): void {
  if (document.querySelector("style[data-partframe-docsify]")) return;
  const style = document.createElement("style");
  style.setAttribute("data-partframe-docsify", "");
  style.textContent = `
.partframe-markdown { margin:1rem 0; }
.partframe-markdown > part-frame, .partframe-glb, .partframe-document { display:block; width:100%; height:520px; border:1px solid var(--theme-color,#ccd1d8); border-radius:8px; }
.partframe-document { background:#fff; }
.partframe-markdown figcaption { margin-top:.35rem; font-size:.85rem; }
`;
  document.head.append(style);
}
