-- Phase 3: merchant-owned digital product submissions.
-- Product files are stored privately on the application filesystem; no public URLs are created.

CREATE TYPE "DigitalProductCategory" AS ENUM ('EBOOK', 'TEMPLATE', 'DESIGN_ASSET', 'SOFTWARE', 'DOCUMENT', 'OTHER');
CREATE TYPE "DigitalProductStatus" AS ENUM ('DRAFT', 'PENDING_REVIEW', 'APPROVED', 'REJECTED', 'ARCHIVED');

CREATE TABLE "digital_products" (
  "id" TEXT NOT NULL,
  "merchantId" TEXT NOT NULL,
  "title" TEXT NOT NULL,
  "slug" TEXT NOT NULL,
  "description" TEXT NOT NULL,
  "category" "DigitalProductCategory" NOT NULL,
  "price" DECIMAL(10,2) NOT NULL,
  "currency" TEXT NOT NULL DEFAULT 'INR',
  "salesChannel" "MerchantSalesChannel" NOT NULL DEFAULT 'BOTH',
  "status" "DigitalProductStatus" NOT NULL DEFAULT 'DRAFT',
  "coverImageUrl" TEXT,
  "originalFileName" TEXT NOT NULL,
  "storageKey" TEXT NOT NULL,
  "mimeType" TEXT NOT NULL,
  "extension" TEXT NOT NULL,
  "fileSize" INTEGER NOT NULL,
  "rejectionReason" TEXT,
  "reviewedAt" TIMESTAMP(3),
  "reviewedBy" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "digital_products_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "digital_products_storageKey_key" ON "digital_products"("storageKey");
CREATE UNIQUE INDEX "digital_products_merchantId_slug_key" ON "digital_products"("merchantId", "slug");
CREATE INDEX "digital_products_merchantId_status_createdAt_idx" ON "digital_products"("merchantId", "status", "createdAt");
CREATE INDEX "digital_products_status_createdAt_idx" ON "digital_products"("status", "createdAt");

ALTER TABLE "digital_products" ADD CONSTRAINT "digital_products_merchantId_fkey"
FOREIGN KEY ("merchantId") REFERENCES "merchants"("id") ON DELETE CASCADE ON UPDATE CASCADE;
