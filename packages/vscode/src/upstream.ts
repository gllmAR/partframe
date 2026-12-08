// SPDX-FileCopyrightText: 2026 partframe contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

import * as vscode from "vscode";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import type { Channel, PartframeLock } from "partframe";

export interface InstalledSolidcraft { root: string; cli: string; lock: PartframeLock }

export async function ensureSolidcraft(context: vscode.ExtensionContext, ask = false): Promise<InstalledSolidcraft> {
  const channel = vscode.workspace.getConfiguration("partframe").get<Channel>("channel", "stable");
  if (ask) {
    const answer = await vscode.window.showInformationMessage(`Update partframe's verified SolidCraft ${channel} build?`, "Update");
    if (answer !== "Update") throw new Error("Update cancelled");
  }
  const cwd = context.globalStorageUri.fsPath;
  await mkdir(cwd, { recursive: true });
  const config = path.join(cwd, "partframe.json");
  await writeFile(config, `${JSON.stringify({ parts: [], webRoot: ".", solidcraftDir: "solidcraft/", bakedDir: "out/", channel, allowOrigins: ["self"] }, null, 2)}\n`, "utf8");
  const { updateProject } = await import("partframe");
  const lock = await updateProject({ cwd, channel, log: message => vscode.window.setStatusBarMessage(message, 5000) });
  if (!lock) throw new Error("No SolidCraft release was installed");
  return {
    root: path.join(cwd, lock.installed),
    cli: path.join(cwd, lock.cli),
    lock,
  };
}
