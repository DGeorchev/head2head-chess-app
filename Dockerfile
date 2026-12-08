# --- Stage 1: build the React frontend ---
FROM node:22-trixie-slim AS frontend-build
WORKDIR /app/frontend
COPY frontend/package*.json ./
RUN npm ci
COPY frontend/ ./
RUN npm run build

# --- Stage 2: backend runtime, serving the built frontend ---
FROM node:22-trixie-slim
ENV NODE_ENV=production
WORKDIR /app/backend
COPY backend/package*.json ./
RUN npm ci --omit=dev
COPY backend/src ./src
# Same relative layout as the repo, so the default STATIC_DIR (../../frontend/dist) just works.
COPY --from=frontend-build /app/frontend/dist /app/frontend/dist

# Run as the unprivileged "node" user; it needs to own the SQLite folder.
RUN mkdir -p data && chown -R node:node /app
USER node

EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||3000)+'/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node", "src/server.js"]
