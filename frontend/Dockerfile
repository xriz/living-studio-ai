FROM node:22-slim
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --no-fund
COPY . .
ENV NEXT_TELEMETRY_DISABLED=1
RUN npm run build && chown -R node .next
USER node
CMD ["node", "node_modules/next/dist/bin/next", "start"]
