-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "StoreItemFulfillmentStatus" ADD VALUE 'ACCEPTED';
ALTER TYPE "StoreItemFulfillmentStatus" ADD VALUE 'PACKED';
ALTER TYPE "StoreItemFulfillmentStatus" ADD VALUE 'OUT_FOR_DELIVERY';
ALTER TYPE "StoreItemFulfillmentStatus" ADD VALUE 'REJECTED';
ALTER TYPE "StoreItemFulfillmentStatus" ADD VALUE 'DELIVERY_FAILED';
ALTER TYPE "StoreItemFulfillmentStatus" ADD VALUE 'RETURNED_TO_ORIGIN';

-- AlterTable
ALTER TABLE "store_order_items" ADD COLUMN     "expectedDeliveryAt" TIMESTAMP(3),
ADD COLUMN     "fileKey" TEXT,
ADD COLUMN     "fileName" TEXT,
ADD COLUMN     "fileType" TEXT,
ADD COLUMN     "version" INTEGER NOT NULL DEFAULT 0;

-- CreateTable
CREATE TABLE "OrderEvent" (
    "id" TEXT NOT NULL,
    "itemId" TEXT NOT NULL,
    "version" INTEGER NOT NULL,
    "previous" "StoreItemFulfillmentStatus" NOT NULL,
    "status" "StoreItemFulfillmentStatus" NOT NULL,
    "actorId" TEXT NOT NULL,
    "role" TEXT NOT NULL,
    "reason" TEXT,
    "courier" TEXT,
    "tracking" TEXT,
    "eta" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "OrderEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CodCollection" (
    "itemId" TEXT NOT NULL,
    "reference" TEXT NOT NULL,
    "amount" DECIMAL(12,2) NOT NULL,
    "actorId" TEXT NOT NULL,
    "receivedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CodCollection_pkey" PRIMARY KEY ("itemId")
);

-- CreateTable
CREATE TABLE "DownloadEntitlement" (
    "id" TEXT NOT NULL,
    "itemId" TEXT,
    "legacyOrderId" TEXT,
    "fileKey" TEXT NOT NULL,
    "fileName" TEXT NOT NULL,
    "fileType" TEXT,
    "maxDownloads" INTEGER,
    "usedCount" INTEGER NOT NULL DEFAULT 0,
    "expiresAt" TIMESTAMP(3),
    "revokedAt" TIMESTAMP(3),

    CONSTRAINT "DownloadEntitlement_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DownloadActivity" (
    "id" TEXT NOT NULL,
    "grantId" TEXT NOT NULL,
    "outcome" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "DownloadActivity_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "OrderEvent_itemId_version_key" ON "OrderEvent"("itemId", "version");

-- CreateIndex
CREATE UNIQUE INDEX "CodCollection_reference_key" ON "CodCollection"("reference");

-- CreateIndex
CREATE UNIQUE INDEX "DownloadEntitlement_itemId_key" ON "DownloadEntitlement"("itemId");

-- CreateIndex
CREATE UNIQUE INDEX "DownloadEntitlement_legacyOrderId_key" ON "DownloadEntitlement"("legacyOrderId");

-- CreateIndex
CREATE INDEX "DownloadActivity_grantId_createdAt_idx" ON "DownloadActivity"("grantId", "createdAt");

-- AddForeignKey
ALTER TABLE "OrderEvent" ADD CONSTRAINT "OrderEvent_itemId_fkey" FOREIGN KEY ("itemId") REFERENCES "store_order_items"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CodCollection" ADD CONSTRAINT "CodCollection_itemId_fkey" FOREIGN KEY ("itemId") REFERENCES "store_order_items"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DownloadEntitlement" ADD CONSTRAINT "DownloadEntitlement_itemId_fkey" FOREIGN KEY ("itemId") REFERENCES "store_order_items"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DownloadEntitlement" ADD CONSTRAINT "DownloadEntitlement_legacyOrderId_fkey" FOREIGN KEY ("legacyOrderId") REFERENCES "digital_product_orders"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DownloadActivity" ADD CONSTRAINT "DownloadActivity_grantId_fkey" FOREIGN KEY ("grantId") REFERENCES "DownloadEntitlement"("id") ON DELETE CASCADE ON UPDATE CASCADE;


ALTER TABLE "DownloadEntitlement" ADD CHECK (num_nonnulls("itemId","legacyOrderId") = 1),
 ADD CHECK ("usedCount" >= 0 AND ("maxDownloads" IS NULL OR "maxDownloads" >= 0));

-- Only infer a purchased version when the product has not changed since checkout.
UPDATE store_order_items i SET "fileKey"=p."storageKey","fileName"=p."originalFileName","fileType"=p."mimeType"
FROM digital_products p WHERE i."productId"=p.id AND i."productType"='DIGITAL'
AND p."updatedAt" <= i."createdAt" AND p."merchantId"=i."merchantId";

INSERT INTO "DownloadEntitlement" (id,"itemId","fileKey","fileName","fileType")
SELECT 'cart-'||i.id,i.id,i."fileKey",i."fileName",i."fileType"
FROM store_order_items i JOIN store_orders o ON o.id=i."orderId"
JOIN store_payment_attempts a ON a."orderId"=o.id AND a."paymentId"=o."razorpayPaymentId"
WHERE a.state='captured' AND a."amountPaise"=o.total*100 AND a.currency=o.currency
AND o."paymentStatus"='PAID' AND NOT o."captureReview" AND o."paymentMethod"='RAZORPAY'
AND i."fileKey" IS NOT NULL AND i."fileName" IS NOT NULL AND i."fulfillmentStatus"<>'CANCELLED';

INSERT INTO "DownloadEntitlement" (id,"legacyOrderId","fileKey","fileName","fileType")
SELECT 'legacy-'||o.id,o.id,p."storageKey",p."originalFileName",p."mimeType"
FROM digital_product_orders o JOIN digital_products p ON p.id=o."productId"
WHERE o.status='PAID' AND p."storageKey" IS NOT NULL AND p."originalFileName" IS NOT NULL;
