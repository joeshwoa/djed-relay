FROM node:24-bookworm-slim
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1
COPY package*.json ./
RUN npm ci --no-audit --no-fund
COPY . .
RUN npm test && npm run build && mkdir -p .data && chown -R node:node .data .next
USER node
ENV NODE_ENV=production
EXPOSE 3000
CMD ["bash","-c","node crm.ts & node node_modules/next/dist/bin/next start -H 0.0.0.0 & wait -n"]
