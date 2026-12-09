# partframe CLI

Verified SolidCraft installation, updates, baking, and diagnostics for Node 22.
Supported range for this package: SolidCraft `>=0.57.0 <0.60.0`.

```sh
partframe init
partframe update [--check] [--to 0.59.0] [--channel stable|edge]
partframe bake [paths…]
partframe doctor
```

`partframe.json` selects native `.sc.json` parts, the static web root,
SolidCraft directory, baked directory, channel, and allowed origins. Updates
verify upstream archives, rebake, pass a real embed smoke test, and commit
atomically. `doctor` verifies installed web checksums, CLI version, notices,
and baked source hashes.

License: AGPL-3.0-or-later. Upstream files remain MIT OR Apache-2.0 with notices.
