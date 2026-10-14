FROM node:22-bookworm-slim AS web-build
WORKDIR /app/mobile
COPY mobile/package.json mobile/package-lock.json ./
RUN npm ci --include=dev
COPY mobile/ ./
ENV EXPO_NO_DOTENV=1 EXPO_PUBLIC_API_URL=/api
RUN npx expo export --platform web --output-dir dist

FROM node:22-bookworm-slim AS runtime
WORKDIR /app/backend
COPY backend/package.json backend/package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force
COPY backend/src ./src
COPY backend/sql ./sql
COPY --from=web-build /app/mobile/dist /app/web
ENV NODE_ENV=production WEB_DIRECTORY=/app/web PORT=3000
USER node
EXPOSE 3000
CMD ["npm", "run", "start:production"]
