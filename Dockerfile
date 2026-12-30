FROM node:26.15.1-bookworm-slim AS manifests

WORKDIR /app

COPY package.json package-lock.json ./
COPY apps/server/package.json ./apps/server/
COPY apps/web/package.json ./apps/web/
COPY packages/cli/package.json ./packages/cli/
COPY packages/core/package.json ./packages/core/

FROM manifests AS build

RUN npm ci --engine-strict --no-audit --no-fund

COPY LICENSE NOTICE tsconfig.base.json ./
COPY apps/server/ ./apps/server/
COPY apps/web/ ./apps/web/
COPY packages/core/ ./packages/core/

RUN npm run build --workspace @quiz/core --workspace @quiz/server --workspace @quiz/web

FROM manifests AS runtime-dependencies

RUN npm ci --omit=dev --engine-strict --no-audit --no-fund --workspace @quiz/core --workspace @quiz/server

FROM node:26.15.1-bookworm-slim

WORKDIR /app
ENV NODE_ENV=production PORT=4317 KTETHER_PUBLISHED_DIR=/data/published

RUN rm -rf /usr/local/lib/node_modules/npm /usr/local/bin/npm /usr/local/bin/npx

COPY --from=runtime-dependencies /app/node_modules ./node_modules
COPY --from=runtime-dependencies /app/apps/server ./apps/server
COPY --from=runtime-dependencies /app/packages/core ./packages/core
COPY --from=build /app/apps/server/dist ./apps/server/dist
COPY --from=build /app/apps/web/dist ./apps/web/dist
COPY --from=build /app/packages/core/dist ./packages/core/dist
COPY --from=build /app/packages/core/schemas ./packages/core/schemas
COPY --from=build /app/LICENSE /app/NOTICE ./
COPY --chown=1000:1000 published/ /data/published/

USER 1000:1000
RUN node --input-type=module -e '\
  import { formatValidationErrors } from "@quiz/core"; \
  import { loadPublishedPackageIndex } from "./apps/server/dist/published-package-index.js"; \
  const { packages, diagnostics } = await loadPublishedPackageIndex(process.env.KTETHER_PUBLISHED_DIR); \
  if (diagnostics.length || packages.size === 0) { \
    for (const diagnostic of diagnostics) console.error(formatValidationErrors(diagnostic)); \
    console.error("Check the reviewed exports selected in .dockerignore."); \
    process.exitCode = 1; \
  } else { \
    console.log("Published quizzes in image:", packages.size); \
  }'
EXPOSE 4317

HEALTHCHECK --interval=30s --timeout=5s CMD ["node", "-e", "fetch('http://127.0.0.1:' + process.env.PORT + '/').then(response => process.exit(response.ok ? 0 : 1), () => process.exit(1))"]
CMD ["node", "apps/server/dist/container.js"]
