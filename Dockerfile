FROM docker.io/library/node:22-bookworm-slim
COPY --from=docker.io/library/eclipse-temurin:21-jre /opt/java/openjdk /opt/java/openjdk
ENV JAVA_HOME=/opt/java/openjdk
ENV PATH="/opt/java/openjdk/bin:${PATH}"
ENV CI=true FIREBASE_CLI_DISABLE_UPDATE_CHECK=true
WORKDIR /workspace
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates && rm -rf /var/lib/apt/lists/*
COPY package.json package-lock.json ./
COPY functions/package.json functions/package-lock.json ./functions/
RUN npm ci --no-audit --no-fund && npm --prefix functions ci --no-audit --no-fund
COPY . .
RUN npm --prefix functions run build
CMD ["node", "scripts/docker-dev.mjs", "emulators"]
