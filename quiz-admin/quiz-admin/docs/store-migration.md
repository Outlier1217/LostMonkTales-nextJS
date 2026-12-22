# Phase 0 • Local migration baseline

Baseline commit 1e9bd0a3225a5cb5d88e1c1074b97ab741d0e378 on fix/digital-product-metadata.
The feature/store-baseline branch builds on that commit. Preserve this chain until reviewed.
Create feature/store-order-compat from the reviewed baseline only after separate approval.
Use a branch per later phase and review the preceding dependency before integration.
Do not deploy, merge or overwrite shared history as part of verification.

## Evidence and limits

Prisma 5.22.0 validated schema.prisma. On a new loopback-only PostgreSQL 18.4 cluster,
12 original migrations succeeded before 20261114010000_add_portrait_descriptions
failed with P3018 / 42P01 (portraits absent). This failure is reproducible on an empty
database. It does not establish the state of any deployed database.

In a different empty database, running the fixture between migrations 12 and 13
allowed all 19 original scripts to complete. All 19 SHA-256 values matched the
finished, non-rolled-back _prisma_migrations rows. PostgreSQL reported 29 public
application tables. After a clean server stop, a separate physical copy started
on a second loopback port. All checksums matched again and a second migrate deploy
found no pending work. This was a local physical copy of synthetic schema state.
No Neon backup, customer records, VPS, provider credentials or live files were used.

## Safe replay recipe

Use only a newly initialized, empty local cluster with a unique data directory,
private random password, loopback listener and dedicated port. Use an explicit
local DATABASE_URL for each process and verify the target before writing. Never
use a default project connection or a shared schema. Use the local Prisma CLI.
Do not run scripts/deploy.sh, db push, reset or migrate resolve for this test.

1. Run prisma validate. For the negative control run prisma migrate deploy
   on a disposable empty database. Keep its failed ledger separate.
2. Create a second empty database. In a temporary directory copy schema.prisma,
   migrations/migration_lock.toml and the first 12 sorted migration directories
   up to 20261114000000_add_quiz_featured. Run prisma migrate deploy with
   --schema pointing at the temporary schema, using the second database.
3. Confirm 12 completed migrations and absence of the three fixture tables.
   Run prisma db execute --schema prisma/schema.prisma --file tests/store/pre-portrait.sql
   on that same second database. This test fixture adds two enums, three tables
   and their indexes from the current datamodel. It intentionally omits
   portraits.description so the historical migration adds it. The fixture is
   outside the migration chain and is not evidence of original production DDL.
4. Run prisma migrate deploy and prisma migrate status against the full tracked
   schema. Match each migration_name and checksum to the corresponding migration.sql
   bytes. Require finished_at and no rolled_back_at. Check table counts separately.
5. Run prisma migrate diff --from-schema-datasource prisma/schema.prisma
   --to-schema-datamodel prisma/schema.prisma --exit-code. Expect drift described
   below. Never execute generated diff SQL. Compare again using a temporary
   datamodel with CANCELLED appended only to DigitalProductOrderStatus.
6. Stop the disposable cluster cleanly. Copy the complete stopped data directory
   to an independent private path on the same PostgreSQL version. Start the copy
   on a different local port, recheck the ledger, replay idempotence and diff,
   then stop it. Do not copy a running data directory.

## Open compatibility decisions

20261217000000_expand_lm_store_physical_cart_orders adds CANCELLED to
DigitalProductOrderStatus. The committed datamodel omits it. The only Prisma
diff would rebuild this enum without CANCELLED, risking existing values.
A scratch datamodel retaining CANCELLED produced zero diff on both databases.
Prefer preserving the SQL value in the Prisma model after approval and checking
consumers. No existing migration should be edited. The fresh database still
requires the test prerequisites. Before production use, review actual catalog
and ledger on an authorized isolated restore, verify data and agree on a separate
bootstrap or corrective migration. Neither the fixture nor the negative-control
failure justifies blanket changes to an existing database.

## Frozen dependency check

The lockfile records nodemailer and its type declarations already in package.json.
No manifest or build-policy change. In a clean temporary directory with cached
packages, pnpm 11.25.0 install --offline --frozen-lockfile --ignore-scripts followed
by node_modules/.bin/prisma generate succeeded. The normal pnpm 11 install still
reports ERR_PNPM_IGNORED_BUILDS because pnpm-workspace.yaml has an undecided
tesseract.js build policy. The scripts-disabled check only verifies dependency
resolution and explicit Prisma generation. It does not validate OCR or replace
a normal clean build. Review the policy before changing it.
