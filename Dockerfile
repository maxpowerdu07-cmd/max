# DryDock Safety site server: builds the web app, then runs the server, which has no dependencies.
#   docker build -t drydock-safety .
#   docker run -d --name drydock --restart unless-stopped -p 8080:8080 -v drydock-data:/data drydock-safety
#   docker logs drydock     (the install code is printed on the first start)
# Installation, HTTPS and nightly backups: docs/installation.md.
FROM node:22-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY . .
RUN npm run build

FROM node:22-slim
ENV NODE_ENV=production DD_DATA=/data DD_PORT=8080
WORKDIR /app
COPY package.json ./
COPY server ./server
COPY src/lib ./src/lib
COPY --from=build /app/dist ./dist
RUN mkdir -p /data && chown node:node /data
VOLUME /data
EXPOSE 8080
USER node
CMD ["node", "--disable-warning=ExperimentalWarning", "server/index.js"]
