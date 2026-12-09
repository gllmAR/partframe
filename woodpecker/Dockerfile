# SPDX-FileCopyrightText: 2026 partframe contributors
# SPDX-License-Identifier: AGPL-3.0-or-later
#
# The Woodpecker CI plugin image (WP10): `bake` on every push, `update` on a
# schedule that opens one pull request with the new lock and its rebaked assets.
#
# Build from the repository root:
#   docker build -f woodpecker/Dockerfile -t partframe/plugin .

FROM node:22-bookworm-slim AS build
ENV PLAYWRIGHT_BROWSERS_PATH=/ms-playwright \
    COREPACK_ENABLE_DOWNLOAD_PROMPT=0
RUN apt-get update \
 && apt-get install -y --no-install-recommends ca-certificates git \
 && rm -rf /var/lib/apt/lists/*
WORKDIR /src
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml tsconfig.base.json ./
COPY packages ./packages
RUN corepack enable && corepack prepare pnpm@10.33.0 --activate \
 && pnpm install --frozen-lockfile \
 && pnpm build \
 && pnpm exec playwright install --with-deps chromium

FROM node:22-bookworm-slim
ENV PLAYWRIGHT_BROWSERS_PATH=/ms-playwright
RUN apt-get update \
 && apt-get install -y --no-install-recommends ca-certificates curl git jq unzip \
 && rm -rf /var/lib/apt/lists/*
COPY --from=build /ms-playwright /ms-playwright
WORKDIR /partframe
COPY --from=build /src/node_modules ./node_modules
COPY --from=build /src/package.json /src/pnpm-workspace.yaml ./
COPY --from=build /src/packages ./packages
# Chromium's own shared libraries for this base image. `install-deps` only
# installs system packages; the browser binaries came from the build stage.
RUN ./node_modules/.bin/playwright install-deps chromium
COPY --chmod=0755 woodpecker/entrypoint.sh /usr/local/bin/partframe-plugin
RUN ln -s /partframe/packages/cli/dist/cli.js /usr/local/bin/partframe
WORKDIR /woodpecker
# No default argument: a Woodpecker step selects the work with `settings: step: …`
# (PLUGIN_STEP), and a manual run may pass `bake`, `update` or `doctor`.
ENTRYPOINT ["/usr/local/bin/partframe-plugin"]
