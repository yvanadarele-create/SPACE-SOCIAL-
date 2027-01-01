# One image for the website, the database commands and the scheduled jobs.
FROM node:22-bookworm-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npm run build

FROM node:22-bookworm-slim
WORKDIR /app
ENV NODE_ENV=production PORT=3000
COPY --from=build --chown=node:node /app ./
# A volume mounted here keeps uploaded files, and the node user may write to it.
RUN mkdir /data && chown node:node /data
USER node
EXPOSE 3000
# scripts/start.mjs listens on 0.0.0.0. Next.js redirects for ever behind a proxy when it listens on 127.0.0.1.
CMD ["node", "scripts/start.mjs"]
