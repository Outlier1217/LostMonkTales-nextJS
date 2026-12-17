-- Existing merchants can continue selling digital products and may also submit physical products.
UPDATE "merchants" SET "businessType" = 'BOTH' WHERE "businessType" = 'DIGITAL';
