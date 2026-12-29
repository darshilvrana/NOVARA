FROM node:22-slim AS base
WORKDIR /app

COPY package.json package-lock.json tsconfig.base.json ./
COPY packages ./packages
COPY apps/worker ./apps/worker

RUN npm ci --workspace=@novara/worker --include-workspace-root

EXPOSE 4100
CMD ["npm", "run", "start", "--workspace=@novara/worker"]
