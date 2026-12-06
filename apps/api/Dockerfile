# صورة ديبيان (مش alpine) عشان Prisma engine يلاقي OpenSSL 3
FROM node:22-slim
WORKDIR /app
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates \
    && rm -rf /var/lib/apt/lists/*
COPY package.json package-lock.json ./
RUN npm install --no-audit --no-fund
COPY tsconfig.json ./
COPY prisma ./prisma
COPY src ./src
# الواجهات الثابتة: لوحة الإدارة /admin وتطبيق الموبايل /app
COPY public ./public
COPY scripts ./scripts
RUN npx prisma generate && npm run build
ENV NODE_ENV=production
EXPOSE 3000
CMD ["sh", "-c", "npx prisma migrate deploy && node scripts/seed-areas.mjs && node dist/main.js"]
