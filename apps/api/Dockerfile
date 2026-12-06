FROM node:22-alpine
WORKDIR /app
# مكتبات الإنتاج والتطوير (البناء محتاج typescript)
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
CMD ["node", "dist/main.js"]
