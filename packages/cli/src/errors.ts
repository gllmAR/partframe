// SPDX-FileCopyrightText: 2026 partframe contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

export class PartframeError extends Error {
  readonly exitCode: number;

  constructor(message: string, exitCode = 1, options?: ErrorOptions) {
    super(message, options);
    this.name = "PartframeError";
    this.exitCode = exitCode;
  }
}

export class ChecksumError extends PartframeError {
  constructor(message: string) {
    super(message, 2);
    this.name = "ChecksumError";
  }
}

export class UnsupportedVersionError extends PartframeError {
  constructor(version: string, range: string) {
    super(`SolidCraft ${version} is outside this partframe release's supported range ${range}; install a partframe release that supports it`, 3);
    this.name = "UnsupportedVersionError";
  }
}
