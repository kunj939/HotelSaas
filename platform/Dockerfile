# The API. Build from the platform/ folder.
FROM node:22-slim AS build
WORKDIR /app
COPY . .
RUN npm ci && npm run build:api && npm prune --omit=dev

FROM node:22-slim
ENV NODE_ENV=production
WORKDIR /app
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/apps/api/dist ./apps/api/dist
COPY --from=build /app/apps/api/migrations ./apps/api/migrations
COPY --from=build /app/apps/api/package.json ./apps/api/package.json
USER node
EXPOSE 4000
CMD ["sh", "-c", "node apps/api/dist/cli.js migrate && exec node apps/api/dist/server.js"]
