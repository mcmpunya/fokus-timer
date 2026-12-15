# ── Fokus production image ────────────────────────────────────────────────────
# Node 24: node:sqlite (DatabaseSync) is available without flags.
# Build:  docker build -t fokus .
# Run:    docker run -p 3000:3000 -v fokus-data:/app/data fokus

FROM node:24-alpine AS deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci

FROM node:24-alpine AS build
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY package.json package-lock.json next.config.mjs instrumentation.js ./
COPY app ./app
COPY components ./components
COPY lib ./lib
COPY public ./public
RUN npm run build

FROM node:24-alpine
WORKDIR /app
ENV NODE_ENV=production
ENV FOKUS_DB=/app/data/fokus.db
RUN addgroup -S fokus && adduser -S fokus -G fokus
COPY --from=build /app/.next ./.next
COPY --from=build /app/public ./public
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/package.json ./package.json
COPY --from=build /app/next.config.mjs ./next.config.mjs
COPY --from=build /app/instrumentation.js ./instrumentation.js
RUN mkdir -p /app/data && chown -R fokus:fokus /app
USER fokus
VOLUME ["/app/data"]
EXPOSE 3000
CMD ["npm", "start"]
