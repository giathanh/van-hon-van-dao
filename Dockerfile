# The stages down to prod-deps are the same, line for line, in test-server/Dockerfile: both images then share them in the build cache.

# The art changes only with scripts/assets.lock, so a change of the code never downloads it again.
FROM node:26-alpine AS assets
WORKDIR /app
RUN apk add --no-cache curl ca-certificates
COPY scripts/assets.lock scripts/fetch-assets.sh scripts/
RUN FETCH_ONLY=public/assets sh scripts/fetch-assets.sh

FROM node:26-alpine AS base
WORKDIR /app
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
# Node has no corepack since version 25: the pnpm that package.json names comes from npm.
RUN npm install -g "$(node -p "require('./package.json').packageManager")"

FROM base AS deps
RUN pnpm install --frozen-lockfile

FROM base AS prod-deps
RUN pnpm install --prod --frozen-lockfile

# Only what the build reads: other files must not start it again. A new input also needs a line in .dockerignore.
FROM deps AS build
COPY index.html admin.html donate.html vite.config.ts tsconfig.json tsconfig.server.json ./
COPY design/sprite-dung.ts design/
COPY public public
COPY src src
RUN --mount=type=bind,from=assets,source=/app/public/assets,target=/app/public/assets \
  pnpm run build && mv dist/assets dist-assets

# The Node that Alpine packages, half the size of node:26-alpine. Keep its major version (Alpine 3.25 has 26) the same as in the stages above.
# It knows only English: Vietnamese numbers and times come from src/server/vi-format.ts.
FROM alpine:3.25
RUN apk add --no-cache nodejs && adduser -D -u 1000 node
WORKDIR /app
ENV NODE_ENV=production
COPY package.json ./
COPY --from=prod-deps /app/node_modules ./node_modules
# The art is a layer of its own, shared by every image until a sprite changes. --link: a change of the lines above keeps it too.
COPY --link --from=build /app/dist-assets ./dist/assets
COPY db ./db
COPY --from=build /app/dist-server ./dist-server
COPY --from=build /app/dist ./dist
USER node
EXPOSE 2567
HEALTHCHECK --interval=10s --timeout=3s --start-period=20s CMD wget -qO- http://127.0.0.1:${PORT:-2567}/health || exit 1
CMD ["node", "dist-server/index.js"]
