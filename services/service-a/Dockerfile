FROM node:20-alpine
WORKDIR /app
COPY package.json ./
RUN npm install --omit=dev --no-audit --no-fund
COPY shared ./shared
COPY service-a ./service-a
RUN mkdir -p /data && chown node:node /data
USER node
EXPOSE 3001
CMD ["node", "service-a/server.js"]
