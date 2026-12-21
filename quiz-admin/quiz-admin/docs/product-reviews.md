# LM Store product review

The merchant editor uses POST /api/merchant/products for a new listing and PATCH
for an owned edit. Both accept multipart forms. An edit includes id and the latest
editVersion. The draft action saves without moderation. The submit action (default)
queues the submitted snapshot. Rejected submissions can be revised. Pending edits
are locked. Product type is fixed after creation.

The admin queue reads the latest snapshot. PATCH /api/admin/digital-products/[id]
requires editVersion and a decision. Rejection requires a reason. Approval updates
the revision and the existing DigitalProduct projection atomically. Public readers
only use the approved projection and published revision for approved merchants.
While a revision is pending or rejected, the previous approved version stays live.
Archiving hides the listing. Existing rows with no revision remain readable.
The merchant dashboard still counts the published status for a live listing with
a pending edit. The editor shows the revision status separately.

## Data and files

20261219000000_product_revisions adds editVersion (default zero), nullable
publishedId and the product_revisions table with unique product/version pairs,
review queue index and restrictive foreign keys. Apply before running the new
code. Do not rewrite historical migrations or drop revisions during rollback.
The existing price field holds the approved list price less the fixed INR discount.
Shipping and stock are informational in this phase. No change to checkout totals,
stock reservation, payments or fulfillment is included.

Keep LM_STORE_PRODUCT_STORAGE_DIR private, outside the public web root, without
a static server mapping. Back up the directory with the database. Up to six
5 MiB JPEG, WebP or PNG images are decoded with sharp, restricted to 24 MP and
re-encoded as WebP. Replacing a gallery keeps existing revision files intact.
Image responses check publication or owner/admin authorization and disable caching.

Each digital listing supports one file using the existing configured limit and
format allowlist. Submissions check size, name extension, declared type and format
markers. These checks do not provide malware scanning. No archives are extracted.
Files use random keys and exclusive private writes. The review interface displays
metadata only. Published digital files are retained to preserve legacy downloads.
Use a separate listing for a different published file. Download instructions
are public text, never a place for private URLs, passwords or storage keys.

## Local integration tests

Use an isolated PostgreSQL Phase 2 copy on 127.0.0.1:55443/replay with the new
migration applied. Set a temporary LM_STORE_PRODUCT_STORAGE_DIR, test AUTH_SECRET
and NEXT_PUBLIC_SITE_URL=http://127.0.0.1:3043. Run the production build locally
on that port and run node --test tests/store/products.mjs in the same environment.
The suite creates synthetic merchants, products and files. Never use live data.
