# syntax=docker/dockerfile:1
# Organizy web image (Next.js). Three stages:
#   1. deps:    npm ci from the lockfile (cached until package*.json change)
#   2. build:   next build with output: "standalone"
#   3. runtime: only .next/standalone + static files, run as the non-root
#               "node" user. No source, no dev dependencies, no npm cache.
# Build: docker build -t organizy-frontend ./frontend

# The image is written out in each FROM (no ARG) so Dependabot can update it.

# --- 1. deps ------------------------------------------------------------------
FROM node:24-alpine AS deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN --mount=type=cache,target=/root/.npm \
    npm ci --no-audit --no-fund

# --- 2. build -----------------------------------------------------------------
FROM node:24-alpine AS build
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1
# Where Next.js forwards /api and /health. rewrites() is evaluated at BUILD
# time, so this must be known here: "backend" is the compose service name.
ARG BACKEND_URL=http://backend:8000
ENV BACKEND_URL=${BACKEND_URL}
COPY --from=deps /app/node_modules ./node_modules
COPY . .
RUN npm run build

# --- 3. runtime ---------------------------------------------------------------
FROM node:24-alpine AS runtime
WORKDIR /app
ARG BACKEND_URL=http://backend:8000
# BACKEND_URL is also read at run time by server-side API calls.
ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    PORT=3000 \
    HOSTNAME=0.0.0.0 \
    BACKEND_URL=${BACKEND_URL}

# Files stay owned by root (read-only for the app); only Next's cache folder
# is writable by the "node" user that ships with the official image.
COPY --from=build /app/public ./public
COPY --from=build /app/.next/standalone ./
COPY --from=build /app/.next/static ./.next/static
# The runtime only runs `node server.js`. The package managers that ship with
# the base image (npm, npx, corepack, yarn) are unused here and carry their
# own CVEs (Trivy in CI), so they go. apk upgrade applies Alpine security fixes.
# CI passes today's date (YYYY-MM-DD) as SECURITY_REFRESH: a new value reruns
# this step once a day, so the layer cache can't keep packages whose security
# fix is already out. Local builds leave it empty and keep their cache.
ARG SECURITY_REFRESH=
RUN echo "security refresh: ${SECURITY_REFRESH:-local}" \
    && apk upgrade --no-cache \
    && rm -rf /usr/local/lib/node_modules/npm /usr/local/lib/node_modules/corepack \
        /usr/local/bin/npm /usr/local/bin/npx /usr/local/bin/corepack \
        /usr/local/bin/yarn /usr/local/bin/yarnpkg /opt/yarn-* \
    && mkdir -p .next/cache && chown node:node .next/cache

USER node
EXPOSE 3000

# A public PWA file: proves the Next.js server answers, without needing the API.
HEALTHCHECK --interval=10s --timeout=5s --start-period=15s --retries=3 \
    CMD ["wget", "-q", "-O", "/dev/null", "http://127.0.0.1:3000/manifest.webmanifest"]

CMD ["node", "server.js"]
