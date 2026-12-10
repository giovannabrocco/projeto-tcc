# Instruções para o Railway montar o BACK do Conectus
FROM node:22-slim
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates \
    && rm -rf /var/lib/apt/lists/*
WORKDIR /app

COPY package*.json ./
RUN npm ci

COPY . .
RUN DATABASE_URL=postgresql://build:build@localhost:5432/build \
    npx prisma generate --config prisma7.config.ts \
 && npm run build

ENV NODE_ENV=production
# cria/atualiza as tabelas do banco e liga a API
CMD ["sh", "-c", "npx prisma migrate deploy --config prisma7.config.ts && node dist/src/main"]
