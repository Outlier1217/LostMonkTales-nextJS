# LM Store — Phase 1: Merchant data foundation

## Confirmed marketplace decisions
- Product scope: digital products only.
- Selling channels: both direct seller contact and LM Store checkout.
- Commission: percentage-based. The rate is intentionally configurable per merchant and nullable until the platform's commercial rate is finalized.

## Data model
Adds a one-to-one Merchant profile for each existing User. New applications default to PENDING and are not implicitly approved. Statuses: PENDING, APPROVED, REJECTED, SUSPENDED.

Merchant profile data includes store name/slug, legal/business name, description, support contact details, optional website, chosen sales channel, digital-only business type, optional commission rate, terms acceptance timestamp, and review audit fields.

## Migration safety
- Adds new enums and a new merchants table only.
- Does not rewrite, delete, or reclassify existing users, artworks, categories, or other records.
- Does not attach existing Artwork records to merchants.
- No production database was accessed and no migration was executed.

## Next phase
Build authenticated merchant application submission and admin review UI/API. Product creation, digital asset delivery, checkout, commission calculation/settlement, and public listing remain out of scope for Phase 1. Enforce merchant approval before any merchant listing is exposed in later phases.
