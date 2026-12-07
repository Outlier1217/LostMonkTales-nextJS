# LM Store Phase 3 — Digital product submissions

## Scope

This phase adds merchant-owned digital product submissions and admin moderation. It does not enable customer checkout, payment capture, public product pages, or customer downloads. Products remain private files and are not exposed through a public URL.

## Product rules

- Only merchants with status `APPROVED` can submit products.
- Each product belongs to one merchant.
- Product categories: eBook, template, design asset, software, document, other.
- Product status begins at `PENDING_REVIEW`; only an admin can approve, reject, or archive it.
- An admin cannot approve a product if its merchant is not approved.
- The merchant can select direct contact, LM Store checkout, or both per product. Actual checkout is not implemented in this phase.
- Commission rate remains unset/configurable; this phase does not calculate or charge commission.

## Private file storage

Product files are stored outside the public media directory. Configure:

```env
LM_STORE_PRODUCT_STORAGE_DIR=/var/lib/lost-monk-tales/lm-store-products
LM_STORE_PRODUCT_MAX_FILE_SIZE_BYTES=104857600
```

Allowed file formats: PDF, ZIP, DOC/DOCX, XLS/XLSX, PPT/PPTX, TXT, EPUB. The default limit is 100 MiB. The API generates random storage keys and does not return the key to the merchant UI.

Create the directory on the VPS during the eventual production deployment, owned by the same OS account that runs the Next.js PM2 process, with restrictive permissions (for example 0750 directory and 0640 files). Do not place these files in `/var/www/art-uploads/files`.

## Database migration

Migration: `20261207010000_add_digital_products`.

It creates two enums and the `digital_products` table, with a foreign key to `merchants`. It does not modify existing users, quizzes, artworks, courses, or merchant applications.

For Codespaces development only, after reviewing the connected `DATABASE_URL`:

```bash
pnpm exec prisma migrate deploy
pnpm exec prisma generate
```

Do not run these commands against the VPS from Codespaces. Production migration must happen only through the reviewed VPS deployment procedure with a verified database backup.

## Routes

- Merchant page: `/merchant/products`
- Merchant API: `GET/POST /api/merchant/products`
- Admin page: `/admin/digital-products`
- Admin API: `GET /api/admin/digital-products`, `PATCH /api/admin/digital-products/:id`

## Not included yet

Public catalog/product detail pages, cover-image upload, direct-contact presentation, payment checkout, commission settlement, purchase records, customer entitlements, and protected customer downloads are future phases. No product is publicly listed or purchasable as a result of this phase.
