# syntax=docker/dockerfile:1.7
# Bank Sports League (BSL) — Multi-Stage Production Container
#
# Targets:
#   runner (default): Minimal non-root Next.js standalone production server
#                     (no devDependencies, no demo seeds, no migration credentials)
#   ops:              On-demand one-shot container for `npm run db:migrate` and
#                     `npm run db:bootstrap-admin` (never exposed to public traffic)

FROM node:24-alpine AS base
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1

# 1. Install full dependencies for clean reproducible build
FROM base AS deps
COPY package.json package-lock.json ./
RUN npm ci

# 2. Compile production Next.js standalone bundle (no .env, no demo seeds)
FROM base AS builder
COPY --from=deps /app/node_modules ./node_modules
COPY package.json package-lock.json next.config.ts tsconfig.json postcss.config.mjs ./
COPY public ./public
COPY src ./src
ENV NODE_ENV=production
ENV NEXT_OUTPUT_STANDALONE=true
RUN npm run build

# 3. Dedicated one-shot ops target for schema migrations & initial Super Admin bootstrap
#    Intentionally excludes scripts/seed-dev.ts and scripts/seed-demo.ts.
FROM base AS ops
ENV NODE_ENV=production
COPY --from=deps /app/node_modules ./node_modules
COPY package.json tsconfig.json ./
COPY src ./src
COPY supabase/migrations ./supabase/migrations
COPY scripts/migrate.ts scripts/bootstrap-admin.ts ./scripts/
RUN addgroup -S -g 1001 nodejs && adduser -S -u 1001 -G nodejs nextjs \
  && chown -R nextjs:nodejs /app
USER nextjs
CMD ["npm", "run", "db:migrate"]

# 4. Minimal non-root production web runtime
FROM base AS runner
ENV NODE_ENV=production
ENV PORT=3000
ENV HOSTNAME=0.0.0.0
ENV BSL_AUTO_MIGRATE=false
ENV BSL_STORAGE_DRIVER=local
ENV BSL_UPLOAD_DIR=/var/lib/bsl/uploads/banks

RUN addgroup -S -g 1001 nodejs && adduser -S -u 1001 -G nodejs nextjs \
  && mkdir -p /var/lib/bsl/uploads/banks /app/.next/cache \
  && chown -R nextjs:nodejs /var/lib/bsl/uploads /app

COPY --from=builder --chown=nextjs:nodejs /app/.next/standalone ./
COPY --from=builder --chown=nextjs:nodejs /app/.next/static ./.next/static
COPY --from=builder --chown=nextjs:nodejs /app/public ./public

USER nextjs
EXPOSE 3000

HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:3000/api/health').then((r)=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

CMD ["node", "server.js"]
