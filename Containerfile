FROM docker.io/oven/bun:1-slim AS build
WORKDIR /app
COPY package.json bun.lock ./
RUN bun ci
COPY . .
ARG BASE_PATH=/
RUN bun run build
# Fails if the rule is not found.
RUN assets=$(ls dist/client/assets | paste -sd,) \
    && sed -i "s|\"/assets/\*\*\"|\"/assets/{$assets}\"|" static-web-server.toml \
    && grep -q '"/assets/{..*}"' static-web-server.toml

FROM docker.io/joseluisq/static-web-server:2
COPY --from=build /app/static-web-server.toml /etc/static-web-server.toml
COPY --from=build /app/dist/client /public
ENV SERVER_CONFIG_FILE=/etc/static-web-server.toml
# nobody
USER 65534:65534
EXPOSE 8080
