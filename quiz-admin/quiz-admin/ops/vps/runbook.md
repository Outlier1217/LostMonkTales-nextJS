# Hostinger rehearsal, cutover and rollback

These are preparation instructions. Nothing here authorizes remote access or production changes. Run commands from quiz-admin/quiz-admin. Require a reviewed staging rehearsal, followed by explicit approval for final migration and deployment. Keep public access and payment routes closed throughout verification.

## Backup gate

1. Identify the exact Neon project, branch and database by independent inventory. Use a frozen read-only branch at an identified snapshot for rehearsal. Record branch, timestamp, server version, storage size, encoding, locale provider, collation versions, installed extensions, non-public schemas, RLS, roles, grants, default privileges and ownership. Check sequences, large objects and dependencies outside the database. A database dump excludes cluster roles and external media. Preserve a restricted ACL and owner mapping separately. Stop on incomplete visibility.
2. Use a non-pooled Neon endpoint, TLS verify-full with trusted CA, and a read-only account able to read all data including protected tables. Require PostgreSQL client tools compatible with both servers, preferably the same major as the intended target. Keep PGSERVICEFILE and PGPASSFILE outside the checkout, owned by the operator, mode 0600. Use separate service entries. No secrets in command arguments, shell history or service definitions.

~~~ini
[lm_source]
host=<direct-read-only-endpoint>
dbname=<verified-source>
user=<backup-user>
sslmode=verify-full
sslrootcert=<ca-path>
[lm_stage]
host=127.0.0.1
port=<local-or-tunnel-port>
dbname=<fresh-staging-name>
user=lm_owner
~~~

3. On an encrypted volume use a unique absolute BACKUP path that does not exist. The helper refuses existing paths. Keep the archive, individual exports, catalog and signed checksum manifest in separate protected storage with tested recovery access. Treat partial directories as incomplete. Verify package provenance, dump catalog and restore SQL in isolation before executing anything.

~~~sh
set -eu
umask 077
export PGSERVICEFILE=/secure/services PGPASSFILE=/secure/pgpass
bash ops/vps/backup.sh "$BACKUP"
(cd "$BACKUP" && sha256sum -c SHA256SUMS)
~~~

## Fresh staging only

- Provision an isolated supported PostgreSQL instance on Hostinger. Match source major, encoding, locale provider, collation and extensions first. The local version is not evidence of the Neon version. Reserve space for database, indexes, WAL, sort spill, media, backups and rollback. Encrypt backups and restrict OS, SSH and backup accounts. Bind PostgreSQL to loopback. Firewall public 5432, 3030 and 3021. Use SCRAM with separate narrow pg_hba entries by user/database and loopback address. Use local peer authentication for maintenance or a host-key-verified SSH tunnel. Never use trust authentication.
- On a new cluster create lm_owner and lm_app as distinct LOGIN roles with no superuser, role creation, database creation, replication, bypass RLS or inherited privileged memberships. Set SCRAM passwords interactively with psql backslash-password. Keep owner credentials away from Next. Verify the target host and service mapping independently before creation. Choose a unique name and match template0 encoding and locale to the verified source. Example for a matching default locale, from the target host with an authorized local maintenance login and STAGE set to the reviewed new name. Stop on any failure, including a name collision.

~~~sh
set -eu
: "${STAGE:?new staging name required}"
createdb -h 127.0.0.1 -T template0 -O lm_owner "$STAGE"
psql -X -h 127.0.0.1 -d postgres -v ON_ERROR_STOP=1 -v db="$STAGE" <<'SQL'
REVOKE ALL ON DATABASE :"db" FROM PUBLIC;
SQL
test "$(PGSERVICE=lm_stage psql -XAtc 'SELECT current_database()')" = "$STAGE"
test "$(PGSERVICE=lm_stage psql -XAtc 'SELECT current_user')" = lm_owner
test "$(PGSERVICE=lm_stage psql -XAtc "SELECT count(*) FROM pg_class WHERE relnamespace='public'::regnamespace")" = 0
pg_restore --exit-on-error --single-transaction --no-owner --no-privileges --dbname=service=lm_stage "$BACKUP/full.dump"
python3 ops/vps/compare.py
~~~

- Use the same verified target cluster for createdb, maintenance and lm_stage. Confirm identity, port and absence of user objects in every schema before restore. Never use clean, overwrite, reset, db push, automatic deploy scripts or migration repair. Do not restore the derivative SQL files again. Reconcile trusted owners, ACLs, extension privileges and RLS explicitly. Inspect security-definer functions and view ownership.
- Compare against the frozen snapshot. The Python 3.11+ script uses independent read-only connections and requires quiescent databases. Budget time and scratch disk for full scans and sorting. Investigate every difference, including extra tables, invalid constraints, changed enum order, pending migrations and view text. Compare schema dumps produced by the same client without owner or ACL output. A nonzero result blocks automatic continuation. Check business totals per merchant, currency, method, status and refund against source and reconcile outstanding events before opening traffic.
- Inject the target owner URL as DATABASE_URL only into a restricted CLI session. Run local node_modules/.bin/prisma validate, migrate status and migrate diff --from-schema-datasource prisma/schema.prisma --to-schema-datamodel prisma/schema.prisma --script for inspection only. Preserve the ledger. If behind, first verify raw parity with the source. Review pending scripts and data changes separately on a disposable clone before considering an approved migrate deploy. Stop on unexplained drift, missing legacy objects, failed history or changed hashes.
- Keep a pristine restore. Use a separate new validation clone for writes. Review runtime.sql for the actual schema and apply on that clone as owner using psql -X -1 -v ON_ERROR_STOP=1 -f ops/vps/runtime.sql. Revoke public database access, grant CONNECT to lm_app only as needed and verify no DDL, ledger, cross-database or elevated access. Recheck grants after migrations. Use synthetic tests only on isolated fixtures with external traffic disabled.

## Files and application

1. Freeze uploads with database writes. Snapshot both private roots, original public service storage and any host-local public uploads. Preserve keys, paths, case, sizes, timestamps and ownership mapping. Copy over authenticated encrypted transport to new empty versioned directories, without deletion or replacement. Reject symlinks and traversal. Record per-file SHA-256 on both ends and compare manifests. Store private files outside all static roots with lmt-only 0700 directories and 0600 files. Never serve private storage via a proxy alias.
2. With lm_stage pointed at the restore, run python3 ops/vps/media.py "$SOURCE_STORE" "$COPIED_STORE" "$COPIED_COURSES" public. Separately compare the course and external service manifests against originals. Inspect rich text, uploaded artwork, blogs and external URLs against an approved host-to-file map. The script never crawls arbitrary URLs. Check authorized byte downloads, unauthorized denials, unpublished gallery restrictions and historical URLs. Stop for missing files, mismatched sizes, unexpected public access or unresolved links. Recover originals from the source owner, never synthesize placeholders.
3. Use runtime.env.example as a checklist for a private /etc/lmt/runtime.env (root 0600). Preserve the exact historical salt and session secret. Supply the exact HTTPS origin without trailing slash and public media URL at build and runtime. Verify the separate upload service and its URL rewriting. Set storage quotas and proxy limits for permitted multipart bodies. Validate mail with a sandbox recipient only. Keep gateway secrets unset outside isolated testing. src/lib/razorpay.ts and src/app/api/store/webhook/route.ts require test keys. Live enablement requires separate review and approval.
4. Build a versioned release using the reviewed Node and pnpm versions and frozen lockfile in isolation. Run pnpm install --frozen-lockfile, pnpm run build, pnpm exec tsc --noEmit and pnpm exec next lint against staging. Stop if the lockfile cannot reproduce the build. Do not run scripts/deploy.sh. Verify the Node path, cache ownership and writable paths in lmt.service.example. Use only one process manager. Test privately through a TLS reverse proxy with a fixed allowed host, forwarded protocol and host headers, private cache bypass and enforced Secure session cookies (admin login currently sets secure false). Reject unknown hosts. Keep the entire service private until approved, including checkout and webhook routes. Smoke-test auth, admin, merchant, content, downloads, financial workflows and both themes before release.

## Final approval and recovery

- Record rollback owners, maintenance window, recovery time and loss limits. Retain the old release, secrets, DNS/proxy settings, media snapshot and untouched Neon database. Rehearse restore from an independent backup. Require approval before beginning the production window.
- Quiesce all writers, jobs, uploads and checkout. Drain in-flight work and preserve webhook retries or durably queue events with original signatures and IDs. Take a final consistent snapshot and file manifests. Restore into a **new** target following the verified staging procedure. Repeat all comparisons, access tests and financial reconciliation. Never promote mutated test data.
- Require explicit go/no-go before routing traffic. Switch database, storage and application as one versioned set. Start with writes disabled. Check TLS, login, private downloads, logs, latency, backup jobs and reconciliation. Enable writes only after acceptance. Keep live payments independently gated.
- On discrepancies before writes, keep maintenance active, revert routing and configuration to the preserved old set and verify it before resuming. After any new writes, freeze both sides, snapshot the target and files, reconcile all deltas including payments, webhook IDs, stock, refunds and grants on a separate recovery copy. Require approval of a lossless recovery plan before reopening. Never blindly switch back, replay charges, overwrite Neon or discard either side.
