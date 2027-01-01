FROM oven/bun:1.5 AS build
WORKDIR /app
COPY package.json bun.lock ./
RUN bun install --frozen-lockfile
COPY . .
RUN bun run build && rm -rf node_modules && bun install --frozen-lockfile --production

FROM oven/bun:1.5-slim
WORKDIR /app
COPY --from=build --chown=bun:bun /app /app
RUN mkdir -p /data && chown bun:bun /data
USER bun
ENV HOST=0.0.0.0 PORT=4310 DATA_DIR=/data NODE_ENV=production
VOLUME /data
EXPOSE 4310
# Dokploy sends visitors only to a healthy container, so check often while starting. The site waits up to a minute for Postgres.
HEALTHCHECK --interval=30s --timeout=4s --start-period=90s --start-interval=1s CMD bun -e "fetch('http://127.0.0.1:4310/healthz').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"
CMD ["bun", "src/server.ts"]
