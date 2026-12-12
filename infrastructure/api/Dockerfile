FROM golang:1.26-alpine AS builder
WORKDIR /app

COPY apps/api/go.mod apps/api/go.sum* ./
RUN go mod download

COPY apps/api/ ./
RUN CGO_ENABLED=0 GOOS=linux go build -o /api-server ./cmd/server

FROM alpine:3.21
RUN apk add --no-cache ca-certificates tzdata postgresql16-client
WORKDIR /app
COPY --from=builder /api-server /app/api-server
COPY database/migrations/ /app/database/migrations/
COPY database/seeds/001_territorios_medellin.sql /app/database/seeds/001_territorios_medellin.sql
COPY infrastructure/postgres/migrate.sh /app/migrate.sh
RUN mkdir -p /app/storage
EXPOSE 8080
ENTRYPOINT ["/app/api-server"]
