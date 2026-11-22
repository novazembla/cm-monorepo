import dotenv from "dotenv";
import { defineConfig } from "prisma/config";

// Prisma no longer reads `.env` by itself. Load it from the working directory, as the API does
// (`npm run …` and the deploy script run from the repo root); variables already set win.
dotenv.config({ quiet: true });

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: { path: "prisma/migrations" },
  datasource: {
    // Not needed by `generate`/`validate`; `migrate deploy` stops with a clear message without it.
    url: process.env.DATABASE_URL,
    // Only `migrate diff --from-migrations` needs it (the drift test sets it); `migrate dev` creates its own.
    shadowDatabaseUrl: process.env.SHADOW_DATABASE_URL || undefined,
  },
});
