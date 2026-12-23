# ---- build stage ----
FROM node:24.15.0-alpine AS build
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY . .
RUN npm run build

# ---- serve stage (unprivileged nginx — runs as non-root, no chown) ----
FROM nginxinc/nginx-unprivileged:1.27-alpine
COPY --from=build /app/dist/sar-frontend/browser /usr/share/nginx/html
COPY nginx.conf /etc/nginx/conf.d/default.conf
EXPOSE 8080
CMD ["nginx", "-g", "daemon off;"]
