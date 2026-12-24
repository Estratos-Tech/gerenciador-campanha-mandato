FROM docker.io/library/node:22-bookworm-slim AS dependencies
ENV NEXT_TELEMETRY_DISABLED=1
RUN mkdir -p /workspace/frontend && chown -R node:node /workspace
WORKDIR /workspace/frontend
USER node
COPY --chown=node:node frontend/package.json frontend/package-lock.json ./
RUN npm ci --no-audit --no-fund

FROM dependencies AS source
COPY --chown=node:node frontend/src ./src
COPY --chown=node:node frontend/public ./public
COPY --chown=node:node frontend/next.config.ts frontend/tsconfig.json frontend/postcss.config.mjs ./
# Transport-only type imported by Session; no backend runtime or credentials.
COPY --chown=node:node functions/src/mandato-access-contract.ts /workspace/functions/src/mandato-access-contract.ts

COPY --chown=node:node functions/src/amendment-card /workspace/functions/src/amendment-card

FROM source AS development
ENV NODE_ENV=development
RUN mkdir -p .next
EXPOSE 3000
HEALTHCHECK --interval=10s --timeout=5s --start-period=45s --retries=6 \
  CMD node -e "fetch('http://127.0.0.1:3000/entrar',{signal:AbortSignal.timeout(4000)}).then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node_modules/.bin/next", "dev", "--hostname", "0.0.0.0", "--port", "3000"]

FROM source AS builder
ARG NEXT_PUBLIC_FIREBASE_API_KEY
ARG NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN
ARG NEXT_PUBLIC_FIREBASE_PROJECT_ID
ARG NEXT_PUBLIC_FIREBASE_APP_ID
ARG NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET
ARG NEXT_PUBLIC_ENABLE_IAM_ADMIN=false
# Public browser configuration is fixed by this build, independently of runtime env.
ENV NEXT_PUBLIC_FIREBASE_API_KEY=$NEXT_PUBLIC_FIREBASE_API_KEY \
    NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN=$NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN \
    NEXT_PUBLIC_FIREBASE_PROJECT_ID=$NEXT_PUBLIC_FIREBASE_PROJECT_ID \
    NEXT_PUBLIC_FIREBASE_APP_ID=$NEXT_PUBLIC_FIREBASE_APP_ID \
    NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET=$NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET \
    NEXT_PUBLIC_ENABLE_IAM_ADMIN=$NEXT_PUBLIC_ENABLE_IAM_ADMIN \
    NEXT_PUBLIC_USE_EMULATORS=false \
    NEXT_PUBLIC_USE_FUNCTIONS_EMULATOR=false \
    NODE_ENV=production
RUN node -e "for(const k of ['NEXT_PUBLIC_FIREBASE_API_KEY','NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN','NEXT_PUBLIC_FIREBASE_PROJECT_ID','NEXT_PUBLIC_FIREBASE_APP_ID'])if(!process.env[k])throw Error('Missing public build configuration: '+k)"
RUN npm run build

FROM docker.io/library/node:22-bookworm-slim AS production
WORKDIR /app/frontend
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 HOSTNAME=0.0.0.0 PORT=3000
COPY --from=builder --chown=node:node /workspace/frontend/.next/standalone /app/
COPY --from=builder --chown=node:node /workspace/frontend/.next/static ./.next/static
COPY --from=builder --chown=node:node /workspace/frontend/public ./public
USER node
EXPOSE 3000
HEALTHCHECK --interval=15s --timeout=5s --start-period=15s --retries=4 \
  CMD node -e "fetch('http://127.0.0.1:3000/entrar',{signal:AbortSignal.timeout(4000)}).then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node", "server.js"]
