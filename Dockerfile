ARG NODE_IMAGE=node:24-bookworm-slim
FROM ${NODE_IMAGE} AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY tsconfig*.json vite.config.ts index.html ./
COPY public/ public/
COPY src/ src/
ARG REVISION=local
RUN BUILD_REVISION="$REVISION" npm run build

FROM ghcr.io/nginx/nginx-unprivileged:1.30.8-alpine-slim
ARG REVISION=local
LABEL org.opencontainers.image.title="Architecture Desk" \
      org.opencontainers.image.source="https://github.com/MrAshki/c4hero-v1" \
      org.opencontainers.image.revision="$REVISION" \
      org.opencontainers.image.licenses="Apache-2.0"
COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/dist/ /srv/app/
COPY LICENSE NOTICE TRADEMARKS.md templates/AGENTS.md /srv/app/
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=4s --start-period=5s CMD wget -q -O /dev/null http://127.0.0.1:8080/index.html || exit 1
