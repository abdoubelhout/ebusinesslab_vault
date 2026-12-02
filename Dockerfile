# ---------- 1. install dependencies and build ----------
FROM node:22-trixie-slim AS build
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
# No secrets are needed at build time: .env is excluded by .dockerignore
RUN npm run build && npm prune --omit=dev

# ---------- 2. small runtime image ----------
FROM node:22-trixie-slim
WORKDIR /app
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1
# pg_dump, used by "npm run backup" (client 17 can dump a PostgreSQL 16 server)
RUN apt-get update && apt-get install -y --no-install-recommends postgresql-client && rm -rf /var/lib/apt/lists/*
COPY --from=build /app/package.json /app/next.config.mjs ./
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/public ./public
COPY --from=build /app/scripts ./scripts
COPY --from=build /app/db ./db
COPY --from=build --chown=node:node /app/.next ./.next
RUN mkdir backups && chown node:node backups
USER node
EXPOSE 3000
# migrate and setup are safe to repeat: they skip what is already done
CMD ["sh", "-c", "node scripts/migrate.mjs && node scripts/setup.mjs && exec node_modules/.bin/next start -H 0.0.0.0 -p 3000"]
