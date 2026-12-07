# LM Store Phase 4 — Public marketplace and Razorpay checkout

## Included

- Approved digital products are displayed in the existing LM Store alongside the existing artwork catalogue.
- Public search and category filtering for digital products.
- Product detail pages for approved products from approved merchants.
- Direct contact details are shown for products whose sales channel includes DIRECT.
- Razorpay Standard Checkout order creation for products whose sales channel includes CHECKOUT.
- Server-side HMAC payment signature verification followed by a Razorpay payment API lookup; payment is marked PAID only when the payment is captured and order, amount and currency match.
- Razorpay webhook signature verification for `payment.captured` and `payment.failed`.
- Buyer-only paid-order download endpoint streams files from private storage. The storage key is never returned to the browser.
- Admin can set or clear each merchant's percentage commission. The rate is snapshotted onto an order at checkout.

## Important configuration

Set these only in the environment used by the app; never commit real values:

```env
RAZORPAY_KEY_ID=rzp_test_...
RAZORPAY_KEY_SECRET=...
RAZORPAY_WEBHOOK_SECRET=...
LM_STORE_PRODUCT_STORAGE_DIR=/var/lib/lost-monk-tales/lm-store-products
LM_STORE_PRODUCT_MAX_FILE_SIZE_BYTES=104857600
```

Start with Razorpay Test Mode credentials. Configure the Razorpay webhook URL as `https://YOUR_DOMAIN/api/store/webhook` and subscribe to `payment.captured` and `payment.failed`. The webhook secret configured in Razorpay must match `RAZORPAY_WEBHOOK_SECRET`.

## Commission and settlement

Commission is a percentage and remains unset until an admin configures it per merchant. Checkout is blocked for a merchant with no commission rate. The order stores the percentage, commission amount and merchant net amount as a snapshot.

This phase does not automatically transfer funds to merchants or implement payouts/refunds/disputes. Merchant settlement is still a manual operational process and must be reconciled against Razorpay settlements. Do not promise instant merchant payouts.

## Migration

Additive migration: `20261207020000_lm_store_checkout`. It creates a new order-status enum and `digital_product_orders` table with foreign keys to users, digital products and merchants. Existing tables and rows are not modified.

Before running any migration, inspect the active `DATABASE_URL`. For Codespaces testing, run `pnpm exec prisma migrate deploy` and `pnpm exec prisma generate` only after confirming that it points to the intended development database. Do not run from Codespaces against the VPS production database. VPS deployment must follow a separate reviewed backup and migration procedure.

## Test checklist

1. Use Razorpay Test Mode credentials only.
2. Configure a merchant commission rate in Admin > Merchant applications.
3. Confirm an approved product appears in the public LM Store.
4. Open the product page, sign in as a buyer, and complete a test payment.
5. Confirm payment verification succeeds and the order page offers a download.
6. Confirm another user's account cannot download that order.
7. Confirm a direct-only product shows seller contact and does not show Buy now.

## Not included

- Razorpay Route or automated merchant payouts.
- Refund/dispute workflows, GST/tax invoices, settlement reconciliation dashboard.
- Download expiry/quotas or multi-device licensing.
- Cover image upload or public merchant storefront pages.
