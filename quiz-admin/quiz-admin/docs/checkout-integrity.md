# LM Checkout • Phase 4

## Razorpay Test Mode only

Set these in the Next.js server runtime environment or the ignored
quiz-admin/quiz-admin/.env.local file. Restart the isolated server after changing
bindings. Use the API key pair from the Razorpay dashboard in Test Mode and the
separate signing secret configured on the Test Mode webhook.

```dotenv
RAZORPAY_KEY_ID=<TEST_KEY_ID>
RAZORPAY_KEY_SECRET=<TEST_KEY_SECRET>
RAZORPAY_WEBHOOK_SECRET=<TEST_WEBHOOK_SIGNING_SECRET>
```

The server refuses a live key ID. It needs actual runtime values for local HMAC
and HTTP Basic authentication, not outbound proxy substitution tokens. Never
prefix these names with NEXT_PUBLIC_. Only the public test Key ID is supplied to
Razorpay Checkout. Keep both secrets out of source, logs and browser code.

The server requires outbound HTTPS to api.razorpay.com. The browser loads
checkout.razorpay.com/v1/checkout.js. For hosted testing, use a Test Mode webhook
pointing to https://<ISOLATED_TEST_HOST>/api/store/webhook and subscribe to
payment.authorized, payment.captured and payment.failed. Use automatic capture
for the normal success flow. A payment remains pending until captured. Verify
delivery and the matching order in the isolated database. Do not use a live
payment, production database or production webhook for this check.

## Behavior

- The cart requests a server quote. Checkout re-reads approved listings and
  commissions under row locks, validates the quote and recalculates in decimals.
  List price less fixed discount and shipping charge are per unit. Subtotal is
  already discounted. Existing single-product payloads remain supported.
- The LM cart reuses an Idempotency-Key for an unchanged request in the same
  browser tab. API callers should supply a unique key per checkout and reuse
  it only for the identical request. Legacy keyless calls are distinct attempts.
- Stock on the currently approved physical revision is on hand. Orders with
  PENDING payment and a future reservationUntil hold their item quantities for
  15 minutes. Expiry is evaluated at read time, so no cleanup job is needed.
  Failed payments release the hold. Unknown stock blocks new physical orders.
  An eligible physical-only COD cart deducts stock once at confirmation and
  remains COD_PENDING. Digital purchases require a private file and online payment.
- The server persists a pending order before contacting Razorpay. The local ID
  is the gateway receipt. The callback verifies the stored gateway order ID and
  checks the authenticated payment response. Webhooks use raw bytes before JSON
  parsing. Both paths serialize on the same order. Receipts, attempt status,
  inventory deductions and order updates commit together. No full webhook body,
  API credential or signature is stored.
- A late capture after failure or expiry rechecks stock. If fulfillment is unsafe,
  captureReview is true, payment is PAID and the order remains PENDING. Do not
  request payment again. Investigate before fulfillment. Historical purchases
  without reservations do not trigger retroactive inventory deductions.
- Existing orders and old digital links retain their identifiers. The migration
  adds nullable reservation and retry fields, zero-default line amounts and
  separate payment attempt and webhook receipt tables. No history is rewritten.

## Local tests

Use a disposable Phase 3 PostgreSQL copy on 127.0.0.1:55445/replay and a private
temporary product storage root. Apply the Phase 4 migration only on that copy.
For the local simulator generate temporary independent random signing values,
a synthetic test Key ID beginning with rzp_test_fixture and a local AUTH_SECRET.
Share these bindings between the test runner and the following local processes.
Never use real credentials with the simulator.

```sh
node --require ./tests/store/razorpay-fixture.cjs node_modules/next/dist/bin/next start -H 127.0.0.1 -p 3044
node --test tests/store/payments.mjs
```

The test preload intercepts Razorpay requests in the local test process.
It is never loaded by the application. Simulator success does not verify real
Test Mode credentials, hosted checkout, network access or webhook delivery.
