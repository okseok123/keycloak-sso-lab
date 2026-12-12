FROM node:20-alpine
WORKDIR /app
COPY package.json ./
RUN npm install --omit=dev --no-audit --no-fund
COPY shared ./shared
COPY service-b ./service-b
RUN mkdir -p /data && chown node:node /data
USER node
EXPOSE 3002
CMD ["node", "service-b/server.js"]
