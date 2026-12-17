-- Expand LM Store from downloadable-only items to digital and physical products.
ALTER TYPE "MerchantBusinessType" ADD VALUE IF NOT EXISTS 'PHYSICAL';
ALTER TYPE "MerchantBusinessType" ADD VALUE IF NOT EXISTS 'BOTH';

ALTER TYPE "DigitalProductCategory" ADD VALUE IF NOT EXISTS 'PHYSICAL_GOODS';
ALTER TYPE "DigitalProductCategory" ADD VALUE IF NOT EXISTS 'CLOTHING';
ALTER TYPE "DigitalProductCategory" ADD VALUE IF NOT EXISTS 'HOME_LIVING';
ALTER TYPE "DigitalProductCategory" ADD VALUE IF NOT EXISTS 'ELECTRONICS';
ALTER TYPE "DigitalProductCategory" ADD VALUE IF NOT EXISTS 'ACCESSORIES';

ALTER TYPE "DigitalProductOrderStatus" ADD VALUE IF NOT EXISTS 'CANCELLED';

CREATE TYPE "StoreProductType" AS ENUM ('DIGITAL', 'PHYSICAL');
CREATE TYPE "StoreOrderStatus" AS ENUM ('PENDING', 'CONFIRMED', 'PROCESSING', 'PARTIALLY_SHIPPED', 'SHIPPED', 'DELIVERED', 'CANCELLED', 'FAILED', 'REFUNDED');
CREATE TYPE "StorePaymentMethod" AS ENUM ('RAZORPAY', 'COD');
CREATE TYPE "StorePaymentStatus" AS ENUM ('PENDING', 'PAID', 'COD_PENDING', 'FAILED', 'REFUNDED');
CREATE TYPE "StoreItemFulfillmentStatus" AS ENUM ('PENDING', 'PROCESSING', 'SHIPPED', 'DELIVERED', 'CANCELLED');

ALTER TABLE "merchants" ALTER COLUMN "salesChannel" SET DEFAULT 'CHECKOUT';
UPDATE "merchants" SET "salesChannel" = 'CHECKOUT';

ALTER TABLE "digital_products" ALTER COLUMN "salesChannel" SET DEFAULT 'CHECKOUT';
UPDATE "digital_products" SET "salesChannel" = 'CHECKOUT';

ALTER TABLE "digital_products"
  ADD COLUMN "productType" "StoreProductType" NOT NULL DEFAULT 'DIGITAL',
  ADD COLUMN "deliveryMinDays" INTEGER,
  ADD COLUMN "deliveryMaxDays" INTEGER,
  ADD COLUMN "codAvailable" BOOLEAN NOT NULL DEFAULT FALSE;

ALTER TABLE "digital_products"
  ALTER COLUMN "originalFileName" DROP NOT NULL,
  ALTER COLUMN "storageKey" DROP NOT NULL,
  ALTER COLUMN "mimeType" DROP NOT NULL,
  ALTER COLUMN "extension" DROP NOT NULL,
  ALTER COLUMN "fileSize" DROP NOT NULL;

CREATE TABLE "store_orders" (
  "id" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "subtotal" DECIMAL(10,2) NOT NULL,
  "shippingFee" DECIMAL(10,2) NOT NULL DEFAULT 0,
  "total" DECIMAL(10,2) NOT NULL,
  "currency" TEXT NOT NULL DEFAULT 'INR',
  "status" "StoreOrderStatus" NOT NULL DEFAULT 'PENDING',
  "paymentMethod" "StorePaymentMethod" NOT NULL,
  "paymentStatus" "StorePaymentStatus" NOT NULL DEFAULT 'PENDING',
  "razorpayOrderId" TEXT,
  "razorpayPaymentId" TEXT,
  "recipientName" TEXT,
  "recipientEmail" TEXT,
  "recipientPhone" TEXT,
  "addressLine1" TEXT,
  "addressLine2" TEXT,
  "city" TEXT,
  "state" TEXT,
  "postalCode" TEXT,
  "country" TEXT DEFAULT 'India',
  "deliveryNotes" TEXT,
  "paidAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "store_orders_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "store_order_items" (
  "id" TEXT NOT NULL,
  "orderId" TEXT NOT NULL,
  "productId" TEXT NOT NULL,
  "merchantId" TEXT NOT NULL,
  "title" TEXT NOT NULL,
  "productType" "StoreProductType" NOT NULL,
  "category" "DigitalProductCategory" NOT NULL,
  "coverImageUrl" TEXT,
  "quantity" INTEGER NOT NULL DEFAULT 1,
  "unitPrice" DECIMAL(10,2) NOT NULL,
  "lineTotal" DECIMAL(10,2) NOT NULL,
  "commissionRate" DECIMAL(5,2),
  "commissionAmount" DECIMAL(10,2),
  "merchantAmount" DECIMAL(10,2),
  "deliveryMinDays" INTEGER,
  "deliveryMaxDays" INTEGER,
  "codAvailable" BOOLEAN NOT NULL DEFAULT FALSE,
  "fulfillmentStatus" "StoreItemFulfillmentStatus" NOT NULL DEFAULT 'PENDING',
  "trackingNumber" TEXT,
  "courierName" TEXT,
  "shippedAt" TIMESTAMP(3),
  "deliveredAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "store_order_items_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "store_orders_razorpayOrderId_key" ON "store_orders"("razorpayOrderId");
CREATE UNIQUE INDEX "store_orders_razorpayPaymentId_key" ON "store_orders"("razorpayPaymentId");
CREATE INDEX "store_orders_userId_createdAt_idx" ON "store_orders"("userId", "createdAt");
CREATE INDEX "store_orders_status_createdAt_idx" ON "store_orders"("status", "createdAt");
CREATE INDEX "store_orders_paymentStatus_createdAt_idx" ON "store_orders"("paymentStatus", "createdAt");
CREATE INDEX "store_order_items_orderId_idx" ON "store_order_items"("orderId");
CREATE INDEX "store_order_items_merchantId_fulfillmentStatus_createdAt_idx" ON "store_order_items"("merchantId", "fulfillmentStatus", "createdAt");
CREATE INDEX "store_order_items_productId_idx" ON "store_order_items"("productId");

ALTER TABLE "store_orders"
  ADD CONSTRAINT "store_orders_userId_fkey"
  FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "store_order_items"
  ADD CONSTRAINT "store_order_items_orderId_fkey"
  FOREIGN KEY ("orderId") REFERENCES "store_orders"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  ADD CONSTRAINT "store_order_items_productId_fkey"
  FOREIGN KEY ("productId") REFERENCES "digital_products"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "store_order_items_merchantId_fkey"
  FOREIGN KEY ("merchantId") REFERENCES "merchants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
