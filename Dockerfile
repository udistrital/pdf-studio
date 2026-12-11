# syntax=docker/dockerfile:1

FROM node:22-alpine AS base
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci

# Desarrollo (ng serve con recarga en vivo)
FROM base AS dev
EXPOSE 4200
CMD ["npx", "ng", "serve", "--host", "0.0.0.0", "--port", "4200", "--poll", "2000"]

# Pruebas unitarias (Vitest)
FROM base AS test
COPY . .
CMD ["npm", "test", "--", "--watch=false"]

# Compilación estática de producción
FROM base AS build
COPY . .
RUN npm run build

# Producción (Nginx sirviendo SPA + worker local de PDF.js)
FROM nginx:1.27-alpine AS prod
COPY nginx/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/dist/pdf-studio/browser /usr/share/nginx/html
EXPOSE 80
HEALTHCHECK --interval=30s --timeout=3s --start-period=5s --retries=3 \
  CMD wget -qO- http://127.0.0.1/health || exit 1
