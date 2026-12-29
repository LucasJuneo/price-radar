FROM node:22-alpine AS base

WORKDIR /app

FROM base AS dev

COPY package*.json ./
RUN npm install

EXPOSE 5173
CMD ["sh", "-c", "[ -d node_modules/react ] || npm install; exec npm run dev -- --host 0.0.0.0 --port 5173"]

FROM base AS builder

COPY package*.json ./
RUN npm ci
COPY . .
RUN npm run build

FROM nginxinc/nginx-unprivileged:1.27-alpine AS prod

COPY --from=builder /app/dist /usr/share/nginx/html
EXPOSE 8080
CMD ["nginx", "-g", "daemon off;"]
