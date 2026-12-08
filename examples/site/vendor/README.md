# Vendored Docsify runtime for the sample

`docsify.min.js`, `themes/core.min.css`, and
`themes/addons/core-dark.min.css` are unmodified files from the npm
`docsify@5.1.0` package, with its `LICENSE` (MIT). They make the browser tests
and static example independent of CDN availability. The package is pinned in
the root `package.json` and `pnpm-lock.yaml`.

To update, change the pinned npm version, run `pnpm install`, and copy those
same files plus `LICENSE` from `node_modules/docsify/`. Do not edit the vendored
files in place.
