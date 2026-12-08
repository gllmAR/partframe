// SPDX-FileCopyrightText: 2026 partframe contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

/**
 * The editor document: upstream's own `index.html`, with a `<base>` and the
 * bootstrap that puts it in `?embed=editor` on one design. Nothing here knows
 * about baked assets — the editor never shows a preview (R10) — so this module
 * stays pure and testable without a VS Code host.
 */
export interface EditorDocumentOptions {
  /** The upstream web build's `index.html`, byte for byte. */
  upstream: string;
  /** Webview URI of the installed build, with a trailing slash. */
  base: string;
  /** Webview URI of the design file. */
  design: string;
  contentSecurityPolicy: string;
  /** The bridge script appended before `</body>`. */
  script: string;
}

export function editorDocument(options: EditorDocumentOptions): string {
  const bootstrap = `<base href="${options.base}"><meta http-equiv="Content-Security-Policy" content="${options.contentSecurityPolicy}"><script>const u=new URL(location.href);u.searchParams.set('embed','editor');u.searchParams.set('open',${JSON.stringify(options.design)});history.replaceState(null,'',u);</script>`;
  return options.upstream
    .replace('<meta charset="utf-8">', `<meta charset="utf-8">${bootstrap}`)
    .replace('<link rel="manifest" href="manifest.webmanifest">', "")
    .replace("</body>", `${options.script}</body>`);
}
