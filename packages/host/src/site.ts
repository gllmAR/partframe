// SPDX-FileCopyrightText: 2026 partframe contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

/**
 * The site contract shared by every partframe workflow.
 *
 * `partframe update` writes one `partframe.web.json` beside the pages it
 * serves, and the element, the docsify plugin and the CLI all read the same
 * names and defaults from here. A page therefore needs no configuration: the
 * installed build and each design's baked folder are found, not declared.
 */

/** The manifest a page fetches, relative to its own base URL. */
export const WEB_MANIFEST_NAME = "partframe.web.json";

/** Where a site keeps the web build when it has no manifest (`solidcraft/`). */
export const DEFAULT_SOLIDCRAFT_DIR = "solidcraft/";

/** Where `partframe bake` writes beside a design. */
export const DEFAULT_BAKED_DIR = "out/";

export interface WebManifest {
  schema: "partframe.web/1";
  /** The SolidCraft release installed for this site. */
  solidcraft: string;
  /** The web build's folder, relative to the folder holding this manifest. */
  base: string;
  /** The baked folder's name, used beside each design. */
  baked: string;
}

/** A path for use in a manifest or URL: forward slashes, one trailing slash. */
export function webPath(value: string): string {
  const slashes = value.split("\\").join("/");
  return `${slashes.replace(/\/+$/, "")}/`;
}

/** Read a manifest response, refusing anything but this schema. */
export function parseWebManifest(value: unknown): WebManifest | undefined {
  if (typeof value !== "object" || value === null) return undefined;
  const manifest = value as Partial<WebManifest>;
  if (manifest.schema !== "partframe.web/1" || typeof manifest.base !== "string" || manifest.base.length === 0) return undefined;
  return {
    schema: "partframe.web/1",
    solidcraft: typeof manifest.solidcraft === "string" ? manifest.solidcraft : "unknown",
    base: webPath(manifest.base),
    baked: typeof manifest.baked === "string" && manifest.baked.length > 0 ? webPath(manifest.baked) : DEFAULT_BAKED_DIR,
  };
}
