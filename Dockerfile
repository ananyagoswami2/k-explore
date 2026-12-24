FROM node:24-bookworm-slim AS build
WORKDIR /app
COPY package*.json ./
RUN --mount=type=secret,id=ca if [ -f /run/secrets/ca ]; then export NODE_EXTRA_CA_CERTS=/run/secrets/ca; fi && npm ci --no-audit --fetch-retries=1
COPY . .
RUN npm run build && npm prune --omit=dev --no-audit
FROM node:24-bookworm-slim
WORKDIR /app
ENV NODE_ENV=production PORT=3000
COPY --from=build /app/package*.json ./
COPY --from=build /app/node_modules node_modules
COPY --from=build /app/dist dist
COPY server server
COPY src/data src/data
USER node
EXPOSE 3000
CMD ["sh","-c","npm run migrate && exec node --use-system-ca server/index.js"]
