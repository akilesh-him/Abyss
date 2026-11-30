FROM caddy:2.10.2 AS caddy
FROM quay.io/oauth2-proxy/oauth2-proxy:v7.15.6 AS oauth2-proxy
FROM node:22-bookworm-slim

WORKDIR /app

COPY --from=caddy /usr/bin/caddy /usr/bin/caddy
COPY --from=oauth2-proxy /bin/oauth2-proxy /usr/local/bin/oauth2-proxy

COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force

COPY src/server.mjs src/server-origins.mjs src/ai-service.mjs src/ai-account-access.mjs src/vm-service.mjs src/vm-ws-proxy.mjs src/vm-docker.mjs src/vm-sandbox.mjs src/xcloud-provider.mjs src/desktops-sandbox.mjs ./src/
COPY static/index.html static/sw.js static/vm-desktop.html ./static/
COPY static/account ./static/account
COPY static/ai ./static/ai
COPY static/browser ./static/browser
COPY static/chat ./static/chat
COPY static/ide ./static/ide
COPY static/media ./static/media
COPY static/os ./static/os
COPY static/desktops-page ./static/desktops-page
COPY static/runtimes ./static/runtimes
COPY static/shared ./static/shared
COPY static/vm ./static/vm
COPY static/games/*.js static/games/*.css ./static/games/
COPY static/img ./static/img
COPY static/apps ./static/apps
COPY static/links ./static/links
COPY static/terminal ./static/terminal
COPY static/game-pictures ./static/game-pictures
COPY config/Caddyfile /etc/caddy/Caddyfile
COPY src/auth-entrypoint.sh /app/src/auth-entrypoint.sh

RUN chmod 0755 /app/src/auth-entrypoint.sh && mkdir -p /app/data && chown node:node /app/data

ENV NODE_ENV=production \
    HOST=127.0.0.1 \
    NODE_PORT=8080 \
    PORT=10000 \
    VM_STATE_FILE=/app/data/vm-state.json

USER node
EXPOSE 10000

ENTRYPOINT ["/app/src/auth-entrypoint.sh"]
