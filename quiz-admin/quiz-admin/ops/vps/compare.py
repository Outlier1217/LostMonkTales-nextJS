"""Read-only comparison of quiescent PostgreSQL services. Run from the app root."""
import hashlib
import json
import os
from pathlib import Path
import subprocess
import sys

SOURCE, TARGET = "lm_source", "lm_stage"


def env(service):
    return dict(os.environ, PGSERVICE=service, PGOPTIONS="-c default_transaction_read_only=on -c timezone=UTC -c datestyle=ISO,YMD -c extra_float_digits=3")


def query(service, sql):
    return subprocess.check_output(["psql", "-XqAt", "-v", "ON_ERROR_STOP=1", "-c", sql],
                                   env=env(service), text=True).splitlines()


def digest(service, sql):
    # Stream ordered, escaped COPY data without persisting any row values.
    cmd = ["psql", "-XqAt", "-v", "ON_ERROR_STOP=1", "-c", f"COPY ({sql}) TO STDOUT"]
    with subprocess.Popen(cmd, env=env(service), stdout=subprocess.PIPE) as process:
        result = hashlib.file_digest(process.stdout, "sha256")
        if process.wait():
            raise RuntimeError("COPY failed")
    return result.digest()


def schema(service):
    cmd = ["pg_dump", "--schema-only", "--no-owner", "--no-privileges"]
    return [line for line in subprocess.check_output(cmd, env=env(service)).splitlines()
            if not line.startswith((b"\\restrict ", b"\\unrestrict ", b"-- Dumped from database version"))]


def check():
    errors = []
    def compare(title, left, right):
        if left != right:
            errors.append(title)
        return "match" if left == right else "DIFFER"

    relations = """SELECT format('%I.%I',n.nspname,c.relname) FROM pg_class c
      JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname NOT IN ('pg_catalog','information_schema')
      AND n.nspname !~ '^pg_' AND (c.relkind IN ('r','p','m','S') OR (n.nspname='public' AND c.relname='store_finance')) ORDER BY 1"""
    a, b = (set(query(db, relations)) for db in (SOURCE, TARGET))
    print("### Restore comparison\n")
    print("| Relation | Source | Restore | All row values |")
    print("|---|---:|---:|---|")
    for name in sorted(a | b):
        counts, hashes = [], []
        for db, names in [(SOURCE,a),(TARGET,b)]:
            if name not in names:
                counts.append("absent")
                hashes.append(None)
                continue
            counts.append(query(db, f"SELECT count(*) FROM {name}")[0])
            hashes.append(digest(db, f"""SELECT row_to_json(t)::text AS r FROM {name} t
                ORDER BY row_to_json(t)::text COLLATE "C" """))
        match = compare(name, *hashes)
        print(f"| `{name}` | {counts[0]} | {counts[1]} | {match} |")
    print()
    print("Schema definitions including indexes, views and constraints", compare("schema", schema(SOURCE), schema(TARGET)))
    for label, sql in {
        "Primary keys": "SELECT conrelid::regclass,conname,pg_get_constraintdef(oid) FROM pg_constraint WHERE connamespace='public'::regnamespace AND contype='p'",
        "Foreign keys": "SELECT conrelid::regclass,conname,pg_get_constraintdef(oid),convalidated FROM pg_constraint WHERE connamespace='public'::regnamespace AND contype='f'",
        "Unique indexes including primary keys": "SELECT indrelid::regclass,pg_get_indexdef(indexrelid),indisvalid FROM pg_index WHERE indisunique AND indrelid IN (SELECT oid FROM pg_class WHERE relnamespace='public'::regnamespace)",
        "Enum labels": "SELECT enumtypid::regtype,enumlabel,enumsortorder FROM pg_enum",
        "Extensions": "SELECT extname,extversion FROM pg_extension",
        "Large object IDs": "SELECT oid FROM pg_largeobject_metadata",
    }.items():
        left, right = (sorted(query(db, sql)) for db in (SOURCE,TARGET))
        print(f"\n{label} ({len(left)} / {len(right)})", compare(label,left,right))
    if any(query(db, "SELECT 1 FROM pg_largeobject_metadata LIMIT 1") for db in (SOURCE, TARGET)):
        print("Large object contents", compare("large objects", *(
            digest(db, "SELECT oid,lo_get(oid) FROM pg_largeobject_metadata ORDER BY oid")
            for db in (SOURCE, TARGET))))
    print("\n### Prisma history\n")
    scripts = {p.parent.name:hashlib.sha256(p.read_bytes()).hexdigest()
               for p in Path("prisma/migrations").glob("*/migration.sql")}
    sql = """SELECT json_build_array(migration_name,checksum,finished_at IS NOT NULL,rolled_back_at IS NOT NULL)
             FROM public._prisma_migrations ORDER BY started_at"""
    for db in (SOURCE,TARGET):
        seen = set()
        for line in query(db, sql):
            name, checksum, done, rolled = json.loads(line)
            if rolled or not done or name in seen or scripts.get(name) != checksum:
                errors.append(db+" migration review "+name)
            seen.add(name)
        print(f"{db} has {len(seen)} migration names against {len(scripts)} scripts.\n")
        for name in sorted(scripts.keys() - seen):
            errors.append(db+" pending "+name)
    for error in errors:
        print("Review required —", error)
    return bool(errors)


if __name__ == "__main__":
    sys.exit(check())
