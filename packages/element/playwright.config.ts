// SPDX-FileCopyrightText: 2026 partframe contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

import { defineConfig } from "@playwright/test";

const executablePath = process.env.PARTFRAME_CHROMIUM;
const firefox = process.env.PF_FIREFOX === "1";

export default defineConfig({
  testDir: "./test/browser",
  timeout: 360_000,
  expect: { timeout: 30_000 },
  workers: 1,
  reporter: "list",
  // A failed run must be diagnosable from its artifact alone: trace, screenshot
  // and video of the failing test, kept only when it fails (roadmap P0.2).
  outputDir: "./test-output",
  preserveOutput: "failures-only",
  use: {
    baseURL: "http://127.0.0.1:4173",
    viewport: { width: 1440, height: 1000 },
    actionTimeout: 60_000,
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
    video: "retain-on-failure",
    launchOptions: {
      ...(executablePath ? { executablePath } : {}),
      args: ["--enable-unsafe-swiftshader", "--no-sandbox"],
    },
  },
  projects: [
    { name: "chromium", use: { browserName: "chromium" } },
    ...(firefox ? [{ name: "firefox", use: { browserName: "firefox" as const, launchOptions: { firefoxUserPrefs: {
        "webgl.disabled": false,
        "webgl.force-enabled": true,
        "webgl.enable-webgl2": true,
        "webgl.forbid-software": false,
        "webgl.out-of-process": false,
        "gfx.webrender.software": true,
      } } } }] : []),
  ],
  webServer: {
    command: "node packages/element/test/server.mjs",
    cwd: "../..",
    url: "http://127.0.0.1:4173/examples/site/",
    reuseExistingServer: !process.env.CI,
    timeout: 30_000,
  },
});
