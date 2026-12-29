FROM node:22-slim AS base
WORKDIR /app

COPY package.json package-lock.json tsconfig.base.json ./
COPY packages ./packages
COPY apps/server ./apps/server

RUN npm ci --workspace=@novara/server --include-workspace-root

EXPOSE 4000
CMD ["npm", "run", "start", "--workspace=@novara/server"]
