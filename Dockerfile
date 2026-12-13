FROM node:20-alpine

WORKDIR /app

# Install & build client
COPY client/package*.json ./client/
RUN npm --prefix client install
COPY client/ ./client/
RUN npm --prefix client run build

# Install & build server
COPY server/package*.json ./server/
RUN npm --prefix server install
COPY server/ ./server/
RUN npm --prefix server run build

# Create data directory for SQLite persistence
RUN mkdir -p /app/server/data

EXPOSE 3001

ENV NODE_ENV=production
ENV PORT=3001

CMD ["node", "server/dist/index.js"]
