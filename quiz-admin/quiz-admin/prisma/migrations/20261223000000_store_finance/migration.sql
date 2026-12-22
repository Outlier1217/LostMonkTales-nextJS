-- CreateEnum
CREATE TYPE "RefundStatus" AS ENUM ('REQUESTED', 'RETURN_APPROVED', 'RECEIVED', 'APPROVED', 'PROCESSING', 'REJECTED', 'FAILED', 'SUCCESS');

-- CreateTable
CREATE TABLE "Refund" (
    "id" TEXT NOT NULL,
    "requestKey" TEXT NOT NULL,
    "itemId" TEXT,
    "legacyOrderId" TEXT,
    "paymentId" TEXT,
    "collectionRef" TEXT,
    "gatewayId" TEXT,
    "manualReference" TEXT,
    "amount" DECIMAL(12,2) NOT NULL,
    "currency" TEXT NOT NULL,
    "isReturn" BOOLEAN NOT NULL,
    "reason" TEXT NOT NULL,
    "status" "RefundStatus" NOT NULL DEFAULT 'REQUESTED',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Refund_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RefundEvent" (
    "id" TEXT NOT NULL,
    "refundId" TEXT NOT NULL,
    "actor" TEXT NOT NULL,
    "status" "RefundStatus" NOT NULL,
    "reason" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "RefundEvent_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Refund_requestKey_key" ON "Refund"("requestKey");

-- CreateIndex
CREATE UNIQUE INDEX "Refund_gatewayId_key" ON "Refund"("gatewayId");

-- CreateIndex
CREATE UNIQUE INDEX "Refund_manualReference_key" ON "Refund"("manualReference");

-- CreateIndex
CREATE INDEX "Refund_itemId_status_idx" ON "Refund"("itemId", "status");

-- CreateIndex
CREATE INDEX "Refund_legacyOrderId_status_idx" ON "Refund"("legacyOrderId", "status");

-- CreateIndex
CREATE INDEX "Refund_paymentId_idx" ON "Refund"("paymentId");

-- CreateIndex
CREATE UNIQUE INDEX "RefundEvent_refundId_status_key" ON "RefundEvent"("refundId", "status");

-- AddForeignKey
ALTER TABLE "Refund" ADD CONSTRAINT "Refund_itemId_fkey" FOREIGN KEY ("itemId") REFERENCES "store_order_items"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Refund" ADD CONSTRAINT "Refund_legacyOrderId_fkey" FOREIGN KEY ("legacyOrderId") REFERENCES "digital_product_orders"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RefundEvent" ADD CONSTRAINT "RefundEvent_refundId_fkey" FOREIGN KEY ("refundId") REFERENCES "Refund"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


ALTER TABLE "Refund"
  ADD CHECK (num_nonnulls("itemId","legacyOrderId")=1),
  ADD CHECK (num_nonnulls("paymentId","collectionRef")=1),
  ADD CHECK (amount>0),
  ADD CHECK (status<>'SUCCESS' OR
    ("paymentId" IS NOT NULL AND "gatewayId" IS NOT NULL) OR
    ("collectionRef" IS NOT NULL AND "manualReference" IS NOT NULL));
CREATE UNIQUE INDEX one_active_item ON "Refund" ("itemId") WHERE status NOT IN ('SUCCESS','REJECTED','FAILED');
CREATE UNIQUE INDEX one_active_legacy ON "Refund" ("legacyOrderId") WHERE status NOT IN ('SUCCESS','REJECTED','FAILED');

-- One row per purchase line. Aggregate successful operations before joining so
-- retries, multiple decisions and partial refunds cannot multiply sales.
CREATE VIEW store_finance AS
WITH lines AS (
  SELECT 'store' AS source,i.id,o.id AS "orderId",i."merchantId",o.currency,
    o."paymentMethod"::text AS method,i."lineTotal" AS price,i."shippingAmount" AS shipping,
    i."commissionAmount" AS fee,i."merchantAmount" AS share,
    CASE WHEN o."paymentMethod"='COD' THEN c.amount=i."lineTotal"+i."shippingAmount"
         ELSE o."paymentStatus" IN ('PAID','REFUNDED') END IS TRUE AS paid,
    o."paymentStatus"='REFUNDED' AS reversed,
    o."paymentMethod"='COD' AND c."itemId" IS NULL AND o.status<>'CANCELLED'
      AND i."fulfillmentStatus" NOT IN ('CANCELLED','REJECTED','RETURNED_TO_ORIGIN') AS outstanding
  FROM store_order_items i JOIN store_orders o ON o.id=i."orderId"
  LEFT JOIN "CodCollection" c ON c."itemId"=i.id
  UNION ALL
  SELECT 'legacy',id,id,"merchantId",currency,'RAZORPAY',amount,0,"commissionAmount","merchantAmount",
    status IN ('PAID','REFUNDED'),status='REFUNDED',false FROM digital_product_orders
), refunds AS (
  SELECT CASE WHEN "itemId" IS NULL THEN 'legacy' ELSE 'store' END AS source,
    coalesce("itemId","legacyOrderId") AS id,sum(amount) AS amount FROM "Refund"
  WHERE status='SUCCESS' GROUP BY 1,2
), sales AS (
  SELECT l.*,CASE WHEN paid THEN price ELSE 0 END AS gross,
    CASE WHEN paid THEN shipping ELSE 0 END AS freight,
    CASE WHEN reversed AND paid THEN price+shipping ELSE coalesce(r.amount,0) END AS refunded
  FROM lines l LEFT JOIN refunds r USING(source,id)
), net AS (
  SELECT *,gross-least(gross,refunded) AS merchandise,
    freight-greatest(0,refunded-gross) AS "netShipping" FROM sales
), balances AS (
  SELECT *,CASE WHEN merchandise=0 THEN 0
    WHEN fee BETWEEN 0 AND price AND (share IS NULL OR share+fee=price)
    THEN round(fee*merchandise/nullif(price,0),2) END AS commission
  FROM net
)
SELECT source,id,"orderId","merchantId",currency,method,paid,gross,freight,refunded,
  "netShipping",commission,merchandise-commission AS payable,
  CASE WHEN outstanding THEN price+shipping ELSE 0 END AS "codDue",
  CASE WHEN paid AND method='COD' THEN gross+freight ELSE 0 END AS collected,
  CASE WHEN paid AND method='RAZORPAY' THEN gross+freight ELSE 0 END AS online
FROM balances;
