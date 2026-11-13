FROM caddy:2.10.2 AS caddy
FROM quay.io/oauth2-proxy/oauth2-proxy:v7.15.6 AS oauth2-proxy
FROM node:22-bookworm-slim

WORKDIR /app

COPY --from=caddy /usr/bin/caddy /usr/bin/caddy
COPY --from=oauth2-proxy /bin/oauth2-proxy /usr/local/bin/oauth2-proxy

COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force

COPY server.mjs server-origins.mjs ai-service.mjs ai-account-access.mjs ./
COPY index.html sw.js ./
COPY js ./js
COPY css ./css
COPY img ./img
COPY apps ./apps
COPY links ./links
COPY terminal ./terminal
COPY game-pictures ./game-pictures
COPY Caddyfile /etc/caddy/Caddyfile
COPY auth-entrypoint.sh /app/auth-entrypoint.sh

RUN chmod 0755 /app/auth-entrypoint.sh

ENV NODE_ENV=production \
    HOST=127.0.0.1 \
    NODE_PORT=8080 \
    PORT=10000

USER node
EXPOSE 10000

ENTRYPOINT ["/app/auth-entrypoint.sh"]
