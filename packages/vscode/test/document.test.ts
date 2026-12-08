// SPDX-FileCopyrightText: 2026 partframe contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

import { describe, expect, it } from "vitest";
import { editorDocument } from "../src/document.js";

const upstream = '<!doctype html><html><head><meta charset="utf-8"><link rel="manifest" href="manifest.webmanifest"></head><body><div id="app"></div></body></html>';
const options = {
  upstream,
  base: "https://example.test/build/",
  design: "https://example.test/design/plate.sc.json",
  contentSecurityPolicy: "default-src 'none'; frame-src https://example.test",
  script: "<script>ready();</script>",
};

describe("editorDocument", () => {
  it("puts upstream's page into the editing embed on one design", () => {
    const html = editorDocument(options);
    expect(html).toContain('<base href="https://example.test/build/">');
    expect(html).toContain("u.searchParams.set('embed','editor')");
    expect(html).toContain('u.searchParams.set(\'open\',"https://example.test/design/plate.sc.json")');
    expect(html).toContain('<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; frame-src https://example.test">');
    expect(html).toContain("<script>ready();</script></body>");
  });

  it("keeps upstream's own markup and drops its manifest", () => {
    const html = editorDocument(options);
    expect(html).toContain('<div id="app"></div>');
    expect(html).not.toContain("manifest.webmanifest");
    expect(html.match(/<base /g)).toHaveLength(1);
    expect(html.match(/<meta charset="utf-8">/g)).toHaveLength(1);
  });

  it("wires no baked preview and no partframe element: the editor shows the design", () => {
    const html = editorDocument(options);
    for (const forbidden of ["baked", "part-frame", "manifest.json", "data-partframe-preview", "<model-viewer", ".glb"]) {
      expect(html.toLowerCase(), `the editor document must not mention ${forbidden}`).not.toContain(forbidden.toLowerCase());
    }
  });
});
