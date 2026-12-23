# Phase 8 • Local rehearsal and release gates

**Production decision — hold.** No Neon connection, Hostinger session, production media inventory or external service verification was available. No production backup, VPS restore, migration, cutover or live payment took place. Results below describe isolated fixtures only. The [operator procedure](runbook.md) requires separate approval before any production action.

## Evidence preserved

Base ce8bfc83aedafe01aceabd514ee221951b68fc0d (PR #24) includes Phase 7 b986a6601b03d1493c244c73c21c4ad6a733e065. Branch feature/store-deployment-prep. No application, schema, migration or dependency edits.

Private Cloud directory /workspace/.lostmonk/phase0/p8 holds the prior source and restored target clusters, their logs, init.log, media and comparison.md. The archive directory contains full.dump (240,173 bytes), schema.sql, data.sql, history.sql, catalog.txt, source.txt and SHA256SUMS. All six entries rechecked successfully. Full archive SHA-256 is 4a0554c4d138095010989cc06164dc32c81a99634ec6d3616f395b219ec900bf. The earlier run restored the custom archive into a new database in one transaction. This continuation used working copies under resume, without another dump or restore. The old comparison stopped after extensions. Its working files and original clusters remain intact. Keep this directory private, including service files, keys and logs.

## Restore and migration verification

PostgreSQL 18.4, UTF8, C collation and character classification. Loopback source 55447 with transactions read-only by default, restore 55446, both database replay. The comparison used read-only sessions. See [all counts](comparison.md) and [script hashes](migrations.md).

- 41 tables on both sides, 2,191 rows each including migration history. Ordered SHA-256 comparisons of complete row JSON matched per table, covering IDs, timestamps, content, authentication, legacy and current orders, refunds, COD, payments and entitlements. Empty tables provide schema coverage only.
- 41 primary keys, 47 foreign keys, 82 unique indexes including primary keys, 95 enum labels and one extension matched. No large objects. The earlier index comparison included 41 PostgreSQL TOAST indexes with cluster-specific numeric names. Only those internal names differed. Public indexes match.
- The raw schema check deliberately remains nonzero. The entire owner/ACL-free DDL difference is in store_finance. Two UNION literals ('legacy' and 'RAZORPAY') gained AS text aliases and the grouping of two adjacent AND terms in the commission condition was flattened. No operator, operand or output column changed. All 461 financial rows match. Review any future diff independently. Never disable the schema check.
- Prisma 5.22 validate and migrate status passed. Both ledgers have all 24 exact file hashes, no pending, duplicate, unfinished or rolled-back entries. No migrations applied. Checksum agreement does not prove empty-database replay is safe.
- Historical gap documented in docs/store-migration.md. Migration 20261114010000 alters portraits without creating it. Blank replay previously failed at step 13 (42P01). The chain also lacks creation of architecture_projects, newsletter_subscribers, PortraitCategory and ArchitectureCategory. All exist on these copies. Never seed production with tests/store/pre-portrait.sql. Restore complete schema, data and ledger together.
- Migration 20261217000000 added CANCELLED to DigitalProductOrderStatus. The stored Prisma model lacks it. Twelve of 179 local historical orders use it. The read-only Prisma diff proposed rebuilding the enum without that label. Never apply that SQL. A temporary model with only CANCELLED added gave an empty Prisma diff. Preserve the label and historical read path. Resolve the model discrepancy in separate reviewed work before generating future schema changes.
- Review pending SQL individually on any other source. The quiz featured migration publishes previously hidden rows and the next publication migration only changes the default. Merchant upgrades change channels and business types. Application/review and download entitlement backfills depend on existing records. Never replay those changes just to match a ledger.

## Storage

[Results](media-results.txt) use truncated SHA-256 identifiers for missing keys. All 65 files in the previous local store directory matched their copies by relative key, length and SHA-256. No extra files, symlinks or open group/world permissions on the copy. Of 246 checked references, 225 resolved. All 78 gallery entries, 20 revision file references, 12 gallery covers and three public assets resolved. **12 distinct keys were missing on both sides**, affecting 12 product references, six item snapshots and three entitlements. No records were changed or files substituted. This blocks full local download parity and says nothing about Neon file availability. No course resources were present. The separate upload service, external URLs, rich text beyond basic image patterns, live permissions and real course storage remain unverified.

## Application checks

A new validation database cloned from replay and disposable media copies were used for writes. The runtime login could insert orders but could neither update Prisma history nor create objects in public. The archive comparison database was kept separate. A clean export of the base commit used existing dependencies, Node 24.22.3 and Next 14.2.5. No external credentials used.

- Production build, TypeScript --noEmit and Next lint passed. 32 lint warnings plus officeparser dynamic dependency, jose Edge API and stale Browserslist warnings. A fresh lockfile install on the VPS remains unverified.
- A preliminary empty export and an early start before prerender manifest completion were corrected before testing. The first suite rejected merchant submissions with HTTP 403 without the matching site origin. Setting NEXT_PUBLIC_SITE_URL to the exact local origin fixed the configuration. Preserve origin checks.
- Final Node test run passed 50/50 including parent suites. Temporary copies of the store tests and simulator targeted the validation database and local port 3045. Covered customer authentication, merchant lifecycle, product moderation and storage, checkout, mocked Razorpay, COD, fulfillment, orders, refunds, returns, historical downloads and authorization. Browser theme tests passed at 360, 820 and 1440 pixels, including persistence and navigation. Separate synthetic admin login and authenticated GETs returned 200 for /admin, /admin/orders, /admin/merchants, /admin/digital-products and /store.
- These checks do not validate SMTP, DNS, VPS TLS, real storage, live payment readiness or production records. The current gateway client and webhook both require rzp_test_ keys. Live credentials alone cannot enable payments. Keep public payments closed.

The local backup helper passed Bash syntax checking. Both temporary PostgreSQL servers were stopped after testing. The service template is uninstalled and unverified. Cloud denied systemd-analyze access to /run/systemd. Verify the unit and paths on an isolated systemd staging host before use.
