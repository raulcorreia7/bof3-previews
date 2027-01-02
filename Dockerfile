# syntax=docker/dockerfile:1
# Multi-stage static preview gallery image.
# Zero retail game data, disc images, or private asset packs are bundled.

FROM node:26-slim@sha256:a74d637856659a6f5bb7e8e815a0c9c0be1901711ae0d0279c1e8a53e8d0c27e AS builder
WORKDIR /src

RUN apt-get update -qq \
  && apt-get install -y --no-install-recommends ffmpeg \
  && rm -rf /var/lib/apt/lists/*

COPY package.json package-lock.json tsconfig.json vite.config.ts index.html ./
COPY src ./src

RUN npm ci --no-audit --no-fund

COPY public/previews ./public/previews

RUN VITE_SKIP_PUBLIC_COPY=1 BOF3_REQUIRE_OG_COVERS=1 npx vite build --emptyOutDir

FROM ghcr.io/static-web-server/static-web-server:2@sha256:9816c7236b4ff2b591f0866870943efd56887803bf6fd4e7d7195790933b58d9

LABEL org.opencontainers.image.title="bof3-previews" \
      org.opencontainers.image.description="Static visual before/after preview gallery for Breath of Fire III remaster and engine captures" \
      org.opencontainers.image.source="https://github.com/raulcorreia7/bof3-previews" \
      org.opencontainers.image.licenses="LicenseRef-MITNC-1.0"

COPY public/previews /public
COPY --from=builder /src/dist /public
COPY docker/static-web-server.toml /etc/static-web-server/config.toml

ENV SERVER_CONFIG_FILE=/etc/static-web-server/config.toml
EXPOSE 8080

# The scratch runtime image contains no curl/wget; probe GET /health externally.
CMD ["--config-file", "/etc/static-web-server/config.toml"]
