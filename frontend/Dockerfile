# Frontend de FeriaBot Pro: se compila con Node y se sirve con nginx, que además reenvía /api al backend.

# ---------- 1. Compilar ----------
FROM node:20-alpine AS build
WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci

COPY . .
# El navegador llama a /api en el mismo dominio y nginx lo reenvía al backend (sin problemas de CORS).
ARG VITE_API_URL=/api
ARG VITE_SITE_URL=
ENV VITE_API_URL=$VITE_API_URL VITE_SITE_URL=$VITE_SITE_URL
RUN npm run build

# ---------- 2. Servir ----------
FROM nginx:1.27-alpine
COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY nginx-seguridad.conf /etc/nginx/feriabot/seguridad.conf
COPY --from=build /app/dist /usr/share/nginx/html
# Content-Security-Policy completa (la genera el build desde vite.config.ts): a la config de nginx, no a lo público.
RUN mv /usr/share/nginx/html/nginx-csp.conf /etc/nginx/feriabot/csp.conf
EXPOSE 80
