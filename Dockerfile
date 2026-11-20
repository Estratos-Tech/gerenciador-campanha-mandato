FROM docker.io/library/node:22-bookworm-slim AS dependencies
WORKDIR /workspace
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund

FROM dependencies AS development
COPY . .
CMD ["npm", "run", "dev", "--", "--host", "0.0.0.0", "--port", "5173", "--strictPort"]

FROM dependencies AS build
COPY . .
ARG VITE_DEPLOY_ENVIRONMENT
ARG VITE_FIREBASE_CONFIG
ENV VITE_DEPLOY_ENVIRONMENT=$VITE_DEPLOY_ENVIRONMENT
ENV VITE_FIREBASE_CONFIG=$VITE_FIREBASE_CONFIG
RUN npm run build:firebase

FROM docker.io/library/nginx:alpine AS production
COPY docker/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /workspace/firebase-dist /usr/share/nginx/html
EXPOSE 8080
