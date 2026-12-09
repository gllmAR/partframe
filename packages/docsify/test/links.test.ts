// SPDX-FileCopyrightText: 2026 partframe contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

import { describe, expect, it } from "vitest";
import { frameAttributes } from "../src/links.js";

const base = new URL("https://docs.example.test/examples/parts/plate/");

const attributes = (href: string, options = {}) => frameAttributes(href, new URL(href, base), options);

describe("links to mount", () => {
  it("opens a design as a configurator, on interaction by default", () => {
    expect(attributes("plate.sc.json")).toEqual({
      src: "https://docs.example.test/examples/parts/plate/plate.sc.json",
      mode: "configure",
      loading: "interaction",
    });
  });

  it("opens a drawing and an exchange model in view mode", () => {
    for (const href of ["plate.scdwg", "small.step", "small.stl", "small.3mf", "bracket.obj"]) {
      expect(attributes(href)).toMatchObject({ mode: "view", loading: "interaction" });
    }
  });

  it("carries the site's options: build, loading, chrome and baked folder", () => {
    expect(attributes("plate.sc.json", {
      solidcraft: "solidcraft/0.59.0/",
      loading: "eager",
      chrome: "minimal",
      baked: () => "out/",
    })).toEqual({
      src: "https://docs.example.test/examples/parts/plate/plate.sc.json",
      mode: "configure",
      loading: "eager",
      solidcraft: "solidcraft/0.59.0/",
      chrome: "minimal",
      baked: "out/",
    });
  });

  it("omits an empty bake answer instead of pointing at nowhere", () => {
    expect(attributes("plate.sc.json", { baked: () => undefined })).not.toHaveProperty("baked");
    expect(attributes("plate.sc.json", { baked: () => "" })).not.toHaveProperty("baked");
  });

  it("leaves documents, GLB and ordinary links alone", () => {
    for (const href of ["sheet.svg", "sheet.pdf", "default.glb", "index.html", "readme.md", ""]) {
      expect(attributes(href), href).toBeUndefined();
    }
  });
});
