# partframe VSCodium extension

Native SolidCraft custom editor for VSCodium / VS Code 1.100+ and SolidCraft
`>=0.57.0 <0.59.0`.

- `.sc.json` and `.sc` custom editor (`partframe.design`);
- verified web build and CLI in global storage on first use;
- SolidCraft as the top-level webview document (never a cross-origin iframe);
- external-save refresh and no baked previews;
- explicit Commit, with CLI conversion for container `.sc`;
- Edit in SolidCraft and explicit channel updates.

Build with `pnpm --filter partframe-vscode build`, package with
`pnpm --filter partframe-vscode package`, and verify in an actual VSCodium
profile with `test:integration`.

Linked `.scdwg` writing and live export bytes are gated by upstream #15274 and
are not advertised as complete. See `docs/IMPLEMENTATION.md`.

License: AGPL-3.0-or-later.
