FROM node:22-alpine AS builder
WORKDIR /app
COPY package.json tsconfig.base.json ./
COPY packages ./packages
COPY apps/api ./apps/api
RUN npm install --workspace=@voltcharge/api --workspace=@voltcharge/shared-types --workspace=@voltcharge/shared-validators --include-workspace-root=false
RUN npm --workspace=@voltcharge/shared-types run build && npm --workspace=@voltcharge/shared-validators run build && npm --workspace=@voltcharge/api run build

FROM node:22-alpine
WORKDIR /app
ENV NODE_ENV=production
COPY --from=builder /app/package.json ./
COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/packages ./packages
COPY --from=builder /app/apps/api/package.json ./apps/api/
COPY --from=builder /app/apps/api/dist ./apps/api/dist
EXPOSE 5000
CMD ["node", "apps/api/dist/server.js"]
