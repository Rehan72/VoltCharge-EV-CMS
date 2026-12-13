FROM node:22-alpine AS builder
WORKDIR /app
COPY package.json tsconfig.base.json ./
COPY packages ./packages
COPY apps/admin-web ./apps/admin-web
RUN npm install --workspace=@voltcharge/admin-web --include-workspace-root=false
RUN npm --workspace=@voltcharge/admin-web run build

FROM nginx:1.27-alpine
COPY --from=builder /app/apps/admin-web/dist /usr/share/nginx/html
EXPOSE 80
CMD ["nginx", "-g", "daemon off;"]
