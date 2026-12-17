FROM node:24-alpine AS builder
WORKDIR /app

COPY apps/web/package.json apps/web/package-lock.json* ./
RUN npm ci || npm install

COPY apps/web/ ./
ARG VITE_API_BASE_URL=/api/v1
ARG VITE_ACTOR_SURVEY_TEST=false
ENV VITE_ACTOR_SURVEY_TEST=${VITE_ACTOR_SURVEY_TEST}
ENV VITE_API_BASE_URL=${VITE_API_BASE_URL}
RUN npm run build

FROM nginx:1.27-alpine
ENV API_UPSTREAM=http://api:8080
ENV NGINX_ENTRYPOINT_LOCAL_RESOLVERS=1
ENV NGINX_ENVSUBST_FILTER="^(API_UPSTREAM|NGINX_LOCAL_RESOLVERS)$"
COPY infrastructure/web/nginx.conf /etc/nginx/templates/default.conf.template
COPY infrastructure/web/security-headers.conf /etc/nginx/snippets/security-headers.conf
COPY --from=builder /app/dist /usr/share/nginx/html
EXPOSE 80
