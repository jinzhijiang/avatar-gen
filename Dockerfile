FROM node:20-slim AS builder

WORKDIR /app

COPY server/package.json server/package-lock.json* ./server/
RUN cd server && npm ci || (cd /app/server && npm install)

COPY src/views/AvatarCreator ./src/views/AvatarCreator
COPY server/src ./server/src

RUN cd server && npm run build

FROM node:20-slim AS runner

WORKDIR /app
ENV NODE_ENV=production
ENV PORT=3001

COPY server/package.json server/package-lock.json* ./server/
RUN cd server && npm install --omit=dev && npm cache clean --force

COPY --from=builder /app/server/dist ./server/dist
COPY src/views/AvatarCreator/resource ./src/views/AvatarCreator/resource
COPY server/assets/guofeng ./server/assets/guofeng

EXPOSE 3001

CMD ["node", "server/dist/index.cjs"]
