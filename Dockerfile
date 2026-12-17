# Production image for SynthX.
# Build:  docker build -t synthx .
# Run:    docker run -p 3000:3000 -e DATABASE_URL=postgresql://... synthx
FROM node:22-alpine

WORKDIR /app

# Install dependencies first so the layer is cached across code changes.
COPY package.json package-lock.json ./
RUN npm ci

# Copy the source and build the production bundle.
# .env is excluded by .dockerignore, so give the build a harmless placeholder —
# the platform injects the real DATABASE_URL at runtime and overrides this.
COPY . .
ENV DATABASE_URL=postgresql://postgres:postgres@127.0.0.1:5432/app_db
RUN npx next typegen && npm run build

ENV NODE_ENV=production
ENV PORT=3000
EXPOSE 3000

# Creates/updates the database schema (idempotent), then serves the app.
# If the database is not reachable yet the container exits and the platform
# restarts it until the database is up.
CMD ["sh", "-c", "for i in $(seq 1 10); do npx drizzle-kit push --force && break; echo \"Database not ready yet, retrying ($i/10)...\"; sleep 3; done; npm start"]
