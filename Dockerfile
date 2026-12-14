FROM docker.io/library/node:22-bookworm-slim AS dependencies
WORKDIR /workspace
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund

FROM dependencies AS development
COPY . .
CMD ["npm", "run", "dev:vite", "--", "--host", "0.0.0.0", "--port", "5173", "--strictPort"]

FROM dependencies AS functions-emulator
COPY functions/package.json functions/package-lock.json ./functions/
RUN npm --prefix functions ci --no-audit --no-fund
COPY functions/src ./functions/src
COPY functions/assets ./functions/assets
COPY functions/tsconfig.json ./functions/tsconfig.json
COPY firebase.functions-local.json ./firebase.functions-local.json
RUN npm --prefix functions run build
CMD ["node", "node_modules/firebase-tools/lib/bin/firebase.js", "emulators:start", "--only", "functions", "--project", "campanha-ulissis-lima-hml", "--config", "firebase.functions-local.json", "--non-interactive"]
