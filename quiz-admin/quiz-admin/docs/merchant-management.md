# Merchant management

The authenticated customer's account ID determines merchant ownership. The existing
unique Merchant.userId constraint handles simultaneous applications. POST on
/api/merchant/application creates a pending application. GET returns the caller's
own history without reviewer identities. PATCH accepts a corrected application only
after rejection, retaining the same merchant and store slug. The registration page
serves as the application status page until approval.

Applicants provide a business registration reference or public profile URL for
manual review. Format checks do not establish business identity. Do not collect
personal identity or banking documents. Reviewers should verify the business
reference independently and avoid including private information in the rejection
reason visible to the applicant.

The admin list and /admin/merchants show application snapshots and decisions.
Send the current reviewVersion from the list on each admin PATCH and applicant
resubmission. A 409 requires reloading before trying again. Allowed decisions are
pending to approved or rejected, approved to suspended and suspended to approved.
Commission updates preserve the latest decision. Merchant dashboard and existing
product access require approved status on the server.

Total orders count distinct assigned carts plus single-product historical orders,
including unpaid attempts. Sales use paid item amounts only, grouped by currency,
before commission. No settlement, payout or payment processing is performed.

## Migration 20261218000000_merchant_applications

Apply the migration before enabling the updated routes. Coordinate a pause in
merchant submissions and reviews when switching versions so older writers cannot
bypass history. The transaction adds reviewVersion, creates two indexed tables,
and copies the current profile and most recent recorded non-pending decision when
a review timestamp exists. Earlier decisions cannot be reconstructed. Unavailable
fields remain null. Restrictive foreign keys preserve history. There are no changes
to prior SQL files. Plan for a table lock during the initial copy. Compare merchant
and initial revision counts and preserve the new history on rollback.

Use a disposable PostgreSQL copy of the Phase 0 baseline with synthetic data.
After migration, start the production build on 127.0.0.1:3042 against the copy on
127.0.0.1:55442/replay. Run node --test tests/store/merchants.mjs with the same
test AUTH_SECRET and DATABASE_URL. Tests create synthetic records in that copy.
