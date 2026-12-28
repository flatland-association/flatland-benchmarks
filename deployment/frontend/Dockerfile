FROM node:23.5.0-alpine3.20 AS builder
RUN npm install -g @angular/cli

WORKDIR /usr/src/app

COPY ./*.json /usr/src/app
COPY .npmrc /usr/src/app

RUN npm ci

COPY ts /usr/src/app/ts

RUN cd ts/frontend && npm run build



# nginx's own non-root image (user nginx, uid 101, numeric so that Kubernetes' runAsNonRoot can check it), the stable
# release pinned by digest; it listens on 8080, as a non-root user can't bind port 80
FROM nginxinc/nginx-unprivileged:1.30.6@sha256:ec0f7ecb1fbd84959ac114e65fb36074ffc97d4d51db0f18ee925162d889dcef

COPY ./deployment/frontend/nginx.conf /etc/nginx/nginx.conf
# the bundle belongs to nginx's user: deployments patch main*.js at start through /docker-entrypoint.d (a Keycloak
# client of their own, the local API address in docker compose), which runs as that user
COPY --from=builder --chown=101:101 /usr/src/app/dist/frontend/browser /usr/share/nginx/html

EXPOSE 8080
