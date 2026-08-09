# ---- build stage ----
FROM node:20-alpine AS build
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY . .
# environment.ts already carries deployed values (apiBaseUrl, MSAL, redirectUri)
RUN npm run build

# ---- serve stage ----
FROM nginx:1.27-alpine
# Angular build output → nginx web root
COPY --from=build /app/dist/sar-frontend/browser /usr/share/nginx/html
COPY nginx.conf /etc/nginx/conf.d/default.conf
EXPOSE 80
CMD ["nginx", "-g", "daemon off;"]
