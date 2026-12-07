-- Phase 1: merchant application and marketplace configuration.
-- Existing users and artwork rows are intentionally left unchanged.

CREATE TYPE "MerchantStatus" AS ENUM (
  'PENDING',
  'APPROVED',
  'REJECTED',
  'SUSPENDED'
);

CREATE TYPE "MerchantSalesChannel" AS ENUM (
  'DIRECT',
  'CHECKOUT',
  'BOTH'
);

CREATE TYPE "MerchantBusinessType" AS ENUM (
  'DIGITAL'
);

CREATE TABLE "merchants" (
  "id" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "storeName" TEXT NOT NULL,
  "storeSlug" TEXT NOT NULL,
  "businessName" TEXT NOT NULL,
  "description" TEXT,
  "supportEmail" TEXT,
  "supportPhone" TEXT,
  "websiteUrl" TEXT,
  "status" "MerchantStatus" NOT NULL DEFAULT 'PENDING',
  "salesChannel" "MerchantSalesChannel" NOT NULL DEFAULT 'BOTH',
  "businessType" "MerchantBusinessType" NOT NULL DEFAULT 'DIGITAL',
  "commissionRate" DECIMAL(5,2),
  "rejectionReason" TEXT,
  "reviewedAt" TIMESTAMP(3),
  "reviewedBy" TEXT,
  "termsAcceptedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,

  CONSTRAINT "merchants_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "merchants_userId_key" ON "merchants"("userId");
CREATE UNIQUE INDEX "merchants_storeSlug_key" ON "merchants"("storeSlug");
CREATE INDEX "merchants_status_createdAt_idx" ON "merchants"("status", "createdAt");

ALTER TABLE "merchants"
  ADD CONSTRAINT "merchants_userId_fkey"
  FOREIGN KEY ("userId") REFERENCES "users"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;
