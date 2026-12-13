FROM node:22-alpine AS builder
WORKDIR /app
COPY package.json tsconfig.base.json ./
COPY packages ./packages
COPY apps/ocpp-gateway ./apps/ocpp-gateway
RUN npm install --workspace=@voltcharge/ocpp-gateway --workspace=@voltcharge/shared-types --include-workspace-root=false
RUN npm --workspace=@voltcharge/shared-types run build && npm --workspace=@voltcharge/ocpp-gateway run build

FROM node:22-alpine
WORKDIR /app
ENV NODE_ENV=production
COPY --from=builder /app/package.json ./
COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/packages ./packages
COPY --from=builder /app/apps/ocpp-gateway/package.json ./apps/ocpp-gateway/
COPY --from=builder /app/apps/ocpp-gateway/dist ./apps/ocpp-gateway/dist
EXPOSE 9220
CMD ["node", "apps/ocpp-gateway/dist/server.js"]
