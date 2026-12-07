CREATE TYPE "DigitalProductOrderStatus" AS ENUM ('PENDING', 'PAID', 'FAILED', 'REFUNDED');

CREATE TABLE "digital_product_orders" (
  "id" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "productId" TEXT NOT NULL,
  "merchantId" TEXT NOT NULL,
  "amount" DECIMAL(10,2) NOT NULL,
  "currency" TEXT NOT NULL DEFAULT 'INR',
  "status" "DigitalProductOrderStatus" NOT NULL DEFAULT 'PENDING',
  "razorpayOrderId" TEXT NOT NULL,
  "razorpayPaymentId" TEXT,
  "commissionRate" DECIMAL(5,2),
  "commissionAmount" DECIMAL(10,2),
  "merchantAmount" DECIMAL(10,2),
  "verifiedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "digital_product_orders_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "digital_product_orders_razorpayOrderId_key" ON "digital_product_orders"("razorpayOrderId");
CREATE UNIQUE INDEX "digital_product_orders_razorpayPaymentId_key" ON "digital_product_orders"("razorpayPaymentId");
CREATE INDEX "digital_product_orders_userId_status_createdAt_idx" ON "digital_product_orders"("userId","status","createdAt");
CREATE INDEX "digital_product_orders_productId_status_idx" ON "digital_product_orders"("productId","status");
CREATE INDEX "digital_product_orders_merchantId_status_createdAt_idx" ON "digital_product_orders"("merchantId","status","createdAt");

ALTER TABLE "digital_product_orders" ADD CONSTRAINT "digital_product_orders_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "digital_product_orders" ADD CONSTRAINT "digital_product_orders_productId_fkey" FOREIGN KEY ("productId") REFERENCES "digital_products"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "digital_product_orders" ADD CONSTRAINT "digital_product_orders_merchantId_fkey" FOREIGN KEY ("merchantId") REFERENCES "merchants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
