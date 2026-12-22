FROM oven/bun:1.3.11-slim AS base

FROM base AS build
WORKDIR /src/admin
COPY admin/package.json admin/bun.lock ./
RUN bun install --frozen-lockfile
COPY themes/matfyz/assets/css/cyrillic.css ../themes/matfyz/assets/css/
COPY themes/matfyz/static/licenses/Geologica-OFL.txt ../themes/matfyz/static/licenses/
COPY themes/matfyz/assets/fonts/ ../themes/matfyz/assets/fonts/
COPY themes/matfyz/assets/logos/ ../themes/matfyz/assets/logos/
COPY admin/build.js ./
COPY admin/src/ src/
RUN bun run build

FROM base AS production
WORKDIR /app
COPY admin/package.json admin/bun.lock ./
RUN bun install --frozen-lockfile --production
COPY --from=build /src/admin/dist ./dist
COPY admin/src/events.js ./src/events.js
COPY admin/app.js admin/animation.js admin/server.js admin/github.js ./
USER bun
EXPOSE 3000
CMD ["bun", "server.js"]
