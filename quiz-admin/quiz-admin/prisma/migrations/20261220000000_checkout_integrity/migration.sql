BEGIN;

-- AlterTable
ALTER TABLE "store_orders" ADD COLUMN     "captureReview" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "requestDigest" TEXT,
ADD COLUMN     "requestKey" TEXT,
ADD COLUMN     "reservationUntil" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "store_order_items" ADD COLUMN     "discountAmount" DECIMAL(12,2) NOT NULL DEFAULT 0,
ADD COLUMN     "shippingAmount" DECIMAL(12,2) NOT NULL DEFAULT 0;

-- CreateTable
CREATE TABLE "store_payment_attempts" (
    "paymentId" TEXT NOT NULL,
    "providerOrder" TEXT NOT NULL,
    "orderId" TEXT,
    "legacyOrderId" TEXT,
    "amountPaise" INTEGER NOT NULL,
    "currency" TEXT NOT NULL,
    "state" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "store_payment_attempts_pkey" PRIMARY KEY ("paymentId")
);

-- CreateTable
CREATE TABLE "store_webhook_receipts" (
    "eventId" TEXT NOT NULL,
    "digest" TEXT NOT NULL,
    "receivedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "store_webhook_receipts_pkey" PRIMARY KEY ("eventId")
);

-- CreateIndex
CREATE INDEX "store_payment_attempts_providerOrder_idx" ON "store_payment_attempts"("providerOrder");

-- CreateIndex
CREATE UNIQUE INDEX "store_webhook_receipts_digest_key" ON "store_webhook_receipts"("digest");

-- CreateIndex
CREATE INDEX "store_orders_paymentStatus_reservationUntil_idx" ON "store_orders"("paymentStatus", "reservationUntil");

-- CreateIndex
CREATE UNIQUE INDEX "store_orders_userId_requestKey_key" ON "store_orders"("userId", "requestKey");

-- AddForeignKey
ALTER TABLE "store_payment_attempts" ADD CONSTRAINT "store_payment_attempts_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "store_orders"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "store_payment_attempts" ADD CONSTRAINT "store_payment_attempts_legacyOrderId_fkey" FOREIGN KEY ("legacyOrderId") REFERENCES "digital_product_orders"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "store_payment_attempts" ADD CONSTRAINT "store_payment_source"
  CHECK (num_nonnulls("orderId", "legacyOrderId") = 1);
COMMIT;
