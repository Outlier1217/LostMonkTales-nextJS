BEGIN;

-- AlterTable
ALTER TABLE "digital_products" ADD COLUMN     "editVersion" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "publishedId" TEXT;

-- CreateTable
CREATE TABLE "product_revisions" (
    "id" TEXT NOT NULL,
    "productId" TEXT NOT NULL,
    "version" INTEGER NOT NULL,
    "status" "DigitalProductStatus" NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "category" "DigitalProductCategory" NOT NULL,
    "listPrice" DECIMAL(10,2) NOT NULL,
    "discount" DECIMAL(10,2) NOT NULL,
    "stock" INTEGER,
    "weightGrams" INTEGER,
    "lengthMm" INTEGER,
    "widthMm" INTEGER,
    "heightMm" INTEGER,
    "shippingCharge" DECIMAL(10,2),
    "deliveryMinDays" INTEGER,
    "deliveryMaxDays" INTEGER,
    "codAvailable" BOOLEAN NOT NULL,
    "returnInfo" TEXT,
    "coverImageUrl" TEXT,
    "imageKeys" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "originalFileName" TEXT,
    "storageKey" TEXT,
    "mimeType" TEXT,
    "extension" TEXT,
    "fileSize" INTEGER,
    "downloadInfo" TEXT,
    "rejectionReason" TEXT,
    "reviewedBy" TEXT,
    "reviewedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "product_revisions_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "product_revisions_status_createdAt_idx" ON "product_revisions"("status", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "product_revisions_productId_version_key" ON "product_revisions"("productId", "version");

-- CreateIndex
CREATE UNIQUE INDEX "digital_products_publishedId_key" ON "digital_products"("publishedId");

-- AddForeignKey
ALTER TABLE "digital_products" ADD CONSTRAINT "digital_products_publishedId_fkey" FOREIGN KEY ("publishedId") REFERENCES "product_revisions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "product_revisions" ADD CONSTRAINT "product_revisions_productId_fkey" FOREIGN KEY ("productId") REFERENCES "digital_products"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

COMMIT;
