# Upstream SolidCraft fixtures

Byte-identical copies of command scripts from the SolidCraft repository, kept
here as the provenance of the reference parts and as ready-made smoke
fixtures. They are **not** partframe code: SolidCraft built them, SolidCraft
runs them, and their licences and notices stay upstream's.

| File | Upstream path | Bytes | SHA-256 |
| --- | --- | ---: | --- |
| `drawing_m2.json` | [`examples/acceptance/drawing_m2.json`](https://github.com/tangency-labs/solidcraft/blob/main/examples/acceptance/drawing_m2.json) | 4,662 | `9689dd802a59d753d457d229e8b18e0c5775d2bb73ef36199e128be69c5eb9a3` |
| `bracket.json` | [`examples/bracket.json`](https://github.com/tangency-labs/solidcraft/blob/main/examples/bracket.json) | 1,087 | `79dfc10932c808dc95888c5b001bdab440f7507e0c2ddcba0502cf521241785d` |

- **Fetched from:** `tangency-labs/solidcraft` at commit
  `4fffc659fa863c423ea3cf761cbdd80fe0822d9f` (SolidCraft 0.59.0, 7 December 2026).
- **Licence:** MIT OR Apache-2.0 (`LICENSES/MIT.txt`,
  `LICENSES/Apache-2.0.txt`); copyright 2026 SolidCraft contributors. See
  `ATTRIBUTION.md` in the SolidCraft repository for its third-party notices.
- **Do not edit these files.** A change belongs upstream first (R7); when a
  new release arrives, replace the copies and update the hashes above.

## Why these two

`drawing_m2.json` is acceptance case 84 of SolidCraft's drawing milestone
(#4894): a 100 × 80 × 20 mm plate with two Ø10 bores, then a 1:2 top view on
an A3 sheet. The drawing acceptance suite
(`tests/fixtures/w23a-drawing-updates/`, cases E2E-01…04 and the fifteen
native dimension tests) reuses this exact file, so it is the best available
proof that a pinned release can build a plate and a sheet headlessly. The
spike in [`docs/spikes.md`](../../docs/spikes.md) also started from it (S1,
S4).

`bracket.json` is SolidCraft's own bracket example: an L-profile extruded
across its width, a filleted outer corner and two Ø8 holes. The reference
bracket in [`../parts/bracket`](../parts/bracket) takes its profile and hole
positions from this file.

## Running them

Both are ordinary SolidCraft command scripts and need nothing from partframe:

```sh
solidcraft-cli run examples/upstream/drawing_m2.json --save /tmp/plate.sc.json
solidcraft-cli run examples/upstream/bracket.json --save /tmp/bracket.sc.json
solidcraft-cli eval /tmp/plate.sc.json            # measures the result
```

`drawing_m2.json` leaves a drawing inside the design; `partframe bake` finds
it through `drawing.list`. To check the sheet, open the drawing before
exporting (S4):

```sh
solidcraft-cli run - --in /tmp/plate.sc.json <<'EOF'
{"commands": [
  {"command": "drawing.open", "params": {}},
  {"command": "drawing.export", "params": {"sheet": "Sheet 1", "format": "svg"}}
]}
EOF
```

A script can also set a parameter it never declared: `parameters.change` on
`length` with no `parameters.add` first creates it. That is why these two
files need no `parameters.add` steps at all. The reference parts in
[`../parts/`](../parts/) do declare every parameter instead, because their
panel needs the comments, favourites and text units that only
`parameters.add` records.

## Compatibility with the pinned release

The files match the `v0.59.0` tag byte-for-byte. Both build cleanly on
**0.59.0** — `examples/parts/build.mjs` checks the version before it builds
anything, and `examples/verify-upstream.mjs` verifies these hashes, builds
native `.sc.json` designs, evaluates them and exports the drawing sheet. The
`SHA256SUMS.txt` of the release installed by partframe is what CI verifies (R1).
