BEGIN;

-- AlterTable
ALTER TABLE "merchants" ADD COLUMN     "reviewVersion" INTEGER NOT NULL DEFAULT 0;

-- CreateTable
CREATE TABLE "merchant_applications" (
    "id" TEXT NOT NULL,
    "merchantId" TEXT NOT NULL,
    "revision" INTEGER NOT NULL,
    "storeName" TEXT NOT NULL,
    "businessName" TEXT NOT NULL,
    "businessType" "MerchantBusinessType" NOT NULL,
    "description" TEXT,
    "supportEmail" TEXT,
    "supportPhone" TEXT,
    "websiteUrl" TEXT,
    "ownerName" TEXT,
    "businessAddress" TEXT,
    "legalStructure" TEXT,
    "verificationType" TEXT,
    "verificationRef" TEXT,
    "termsAcceptedAt" TIMESTAMP(3),
    "submittedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "merchant_applications_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "merchant_reviews" (
    "id" TEXT NOT NULL,
    "applicationId" TEXT NOT NULL,
    "status" "MerchantStatus" NOT NULL,
    "reason" TEXT,
    "reviewer" TEXT,
    "reviewedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "merchant_reviews_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "merchant_applications_merchantId_revision_key" ON "merchant_applications"("merchantId", "revision");

-- CreateIndex
CREATE INDEX "merchant_reviews_applicationId_reviewedAt_idx" ON "merchant_reviews"("applicationId", "reviewedAt");

-- AddForeignKey
ALTER TABLE "merchant_applications" ADD CONSTRAINT "merchant_applications_merchantId_fkey" FOREIGN KEY ("merchantId") REFERENCES "merchants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "merchant_reviews" ADD CONSTRAINT "merchant_reviews_applicationId_fkey" FOREIGN KEY ("applicationId") REFERENCES "merchant_applications"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Preserve the known application and latest recorded decision only.
INSERT INTO merchant_applications
  (id, "merchantId", revision, "storeName", "businessName", "businessType", description,
   "supportEmail", "supportPhone", "websiteUrl", "termsAcceptedAt", "submittedAt")
SELECT 'initial-' || id, id, 1, "storeName", "businessName", "businessType", description,
       "supportEmail", "supportPhone", "websiteUrl", "termsAcceptedAt", "createdAt"
FROM merchants;

INSERT INTO merchant_reviews (id, "applicationId", status, reason, reviewer, "reviewedAt")
SELECT 'initial-' || id, 'initial-' || id, status, "rejectionReason", "reviewedBy", "reviewedAt"
FROM merchants WHERE "reviewedAt" IS NOT NULL AND status <> 'PENDING';

COMMIT;
