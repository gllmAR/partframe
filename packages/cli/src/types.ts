// SPDX-FileCopyrightText: 2026 partframe contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

import { DEFAULT_BAKED_DIR, DEFAULT_SOLIDCRAFT_DIR } from "@partframe/host";

export type Channel = "stable" | "edge";

export interface ProjectConfig {
  parts: string[];
  webRoot: string;
  solidcraftDir: string;
  bakedDir: string;
  channel: Channel;
  allowOrigins: string[];
}

export interface LockedFile {
  name: string;
  sha256: string;
}

export interface PartframeLock {
  schema: "partframe.lock/1";
  solidcraft: string;
  channel: Channel;
  installed: string;
  cli: string;
  files: LockedFile[];
}

export interface SourceRecord {
  path: string;
  sha256: string;
  linked: Record<string, string>;
}

export interface PanelModel {
  source: "design-form" | "config-inputs" | "config-table" | "favourites" | "all";
  parameters: Array<{
    name: string;
    unit: string;
    expression: string;
    value: string;
    comment?: string;
    range?: { min: string; max: string };
    choices?: string[];
    step: string;
  }>;
  presets: Array<{ name: string; active: boolean }>;
  switches: Array<{ feature: string; on: boolean }>;
  readouts: Array<{ name: string; value: string }>;
}

export interface PartManifest {
  schema: "partframe.manifest/1";
  solidcraft: string;
  source: SourceRecord;
  panel: PanelModel;
  default: { glb: string };
  presets: Record<string, { glb: string; step: string; stl: string; "3mf": string }>;
  sheets: Array<{
    drawing: string;
    sheet: string;
    svg: string;
    pdf: string;
    status: string;
  }>;
}

// Defaults come from the site contract every host reads, so the CLI cannot
// install the web build somewhere the element does not look for it.
export const DEFAULT_CONFIG: ProjectConfig = {
  parts: ["parts/**/*.sc.json"],
  webRoot: "docs/",
  solidcraftDir: `docs/${DEFAULT_SOLIDCRAFT_DIR}`,
  bakedDir: DEFAULT_BAKED_DIR,
  channel: "stable",
  allowOrigins: ["self"],
};

export const SUPPORTED_SOLIDCRAFT_RANGE = ">=0.57.0 <0.60.0";
export const MAX_DESIGN_BYTES = 16 * 1024 * 1024;
