# --- build stage: install, type-check and bundle the SPA --------------------
# Debian slim rather than Alpine: esbuild/rollup publish glibc binaries, and we
# cannot risk `docker compose up --build` failing on a musl-only platform.
FROM node:22-bookworm-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY . .
RUN npm run build

# --- runtime stage: static SPA + API server, no build toolchain -------------
FROM node:22-bookworm-slim AS runtime
WORKDIR /app
ENV NODE_ENV=production PORT=3000
# Only what the server actually needs: the bundle, the API handler and package.json.
COPY --from=build /app/dist ./dist
COPY --from=build /app/server ./server
COPY --from=build /app/package.json ./package.json
EXPOSE 3000
USER node
# Serves the app AND /api on one port. Runs with zero keys: without GROQ_API_KEY
# the UI loads normally and the mic reports "GROQ_API_KEY not set".
CMD ["node", "server/index.mjs"]
