"""Compare two offline store trees and audit restored references without URL fetches."""
from collections import Counter
from pathlib import Path
from urllib.parse import urlsplit, unquote
import hashlib
import json
import re
import sys
from compare import TARGET, query


def inventory(root):
    if not root.is_dir() or root.is_symlink():
        raise ValueError("Expected a real storage directory")
    files = {}
    for path in root.rglob("*"):
        if path.is_symlink() or not (path.is_file() or path.is_dir()):
            raise ValueError("Unexpected storage entry")
        if path.is_file():
            with path.open("rb") as stream:
                files[path.relative_to(root).as_posix()] = (
                    path.stat().st_size, hashlib.file_digest(stream, "sha256").digest())
    return files


def rows(sql):
    for row in query(TARGET, sql):
        yield json.loads(row)


source, destination, course, public = map(Path, sys.argv[1:])
original, store, courses, static = map(inventory, [source, destination, course, public])
if source.samefile(destination):
    raise ValueError("Source and destination must be distinct")
issues = Counter()
checked = Counter()
used = set()


def issue(kind, key):
    issues[kind, hashlib.sha256(key.encode()).hexdigest()[:16]] += 1


for key in original.keys() | store.keys():
    if original.get(key) != store.get(key):
        issue("transfer", key)
for path in [destination, *destination.rglob("*"), course, *course.rglob("*")]:
    if path.stat().st_mode & 0o077:
        issue("permissions", str(path))


def verify(group, tree, key, size=None):
    checked[group] += 1
    if tree is store:
        used.add(key)
    if key not in tree:
        issue(group + " missing", key)
    elif size is not None and tree[key][0] != size:
        issue(group + " size", key)


for table, key, size in [
    ("digital_products", "storageKey", '"fileSize"'),
    ("product_revisions", "storageKey", '"fileSize"'),
    ("store_order_items", "fileKey", "NULL"),
    ('"DownloadEntitlement"', "fileKey", "NULL"),
    ("course_resources", "storageKey", "size"),
]:
    for name, length in rows(f'SELECT json_build_array("{key}",{size}) FROM {table} WHERE "{key}" IS NOT NULL'):
        verify(table, courses if table == "course_resources" else store, name, length)

gallery = {}
for revision, keys in rows('SELECT json_build_array(id,"imageKeys") FROM product_revisions'):
    for index, key in enumerate(keys):
        gallery[f"/api/store/images/{revision}/{index}"] = key
        verify("gallery", store, key)


def url(value):
    if not isinstance(value, str):
        issue("review media JSON", json.dumps(value))
        return
    parsed = urlsplit(value)
    path = unquote(parsed.path)
    if parsed.scheme or parsed.netloc:
        issue("external URL needs review", value)
    elif path.startswith("/api/course-thumbnails/"):
        verify("thumbnail", courses, path.removeprefix("/api/course-thumbnails/"))
    elif path in gallery:
        verify("cover", store, gallery[path])
    else:
        verify("public", static, path.lstrip("/"))


for table, field in [
    ("blogs","thumbnailUrl"), ("quizzes","coverImage"), ("about_pages","founderImage"),
    ("about_people","image"), ("users","image"), ("portraits","image"), ("courses","thumbnailUrl"),
    ("artworks","images"), ("architecture_projects","images"),
    *((t,"coverImageUrl") for t in ["product_revisions","digital_products","store_order_items"])
]:
    for value in rows(f'SELECT to_json("{field}") FROM {table} WHERE "{field}" IS NOT NULL'):
        for link in value if isinstance(value, list) else [value]:
            if link:
                url(link)
for table in ["blogs", "course_lessons"]:
    for content in rows(f'SELECT to_json(content) FROM {table} WHERE content IS NOT NULL'):
        for link in re.findall(r"""(?:src=["']|!\[[^\]]*\]\()([^"')\s]+)""", content, re.I):
            url(link)
print("Store inventory", len(original), len(store), "unreferenced on destination", len(store.keys()-used))
for group, count in checked.items():
    print(group, count, "references")
for (kind, token), count in sorted(issues.items()):
    print(kind, token, count)
sys.exit(bool(issues))
