# CultureMap API package

The library behind the API app (GraphQL schema, DAOs, uploads, cron jobs, Prisma schema and migrations).

Configuration, database setup and deploy: [apps/api/README.md](../../apps/api/README.md). Every Prisma CLI call needs `--config ./packages/api/prisma.config.ts`; the `npm run package:api:db:*` scripts at the repo root carry it.
