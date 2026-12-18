# @repo/db

Prisma 7 + PostgreSQL for ProductiveHix. The schema intentionally starts with the smallest domain needed for identity, tasks, sessions, check-ins, learning validation, and incremental ActivityWatch synchronization.

```sh
pnpm db:generate
pnpm db:validate
pnpm db:push
```

Runtime traffic uses `DATABASE_URL`. Schema commands prefer `DIRECT_URL`, as configured in `prisma.config.ts`. Both values belong only in the local `packages/db/.env`; never commit secrets.

For an initialized database, use `pnpm db:status` to inspect migration state and
`pnpm db:deploy` to apply committed migrations. The checked-in migration history
starts after the core tables were created, so a brand-new empty database must
first be synchronized to `schema.prisma` with `pnpm db:push`; then baseline the
existing migration history with `prisma migrate resolve --applied <migration>`
for each migration already represented by that schema. Apply the custom RLS
migration SQL (`20260928000000_enable_rls_and_harden_grants`) during that
bootstrap before marking it applied. Do not run `db:push` against an existing
database as a substitute for migrations.
