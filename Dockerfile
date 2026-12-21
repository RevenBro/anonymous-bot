FROM node:24-bookworm-slim
WORKDIR /app
RUN npm install -g pnpm@11.25.0
COPY backend /app/backend
COPY bot /app/bot
COPY webhook.mjs ./
RUN pnpm --dir backend install --prod --frozen-lockfile && pnpm --dir bot install --prod --frozen-lockfile
ENV NODE_ENV=production TRUST_PROXY_HOPS=1
USER node
CMD ["node","backend/src/index.js"]
