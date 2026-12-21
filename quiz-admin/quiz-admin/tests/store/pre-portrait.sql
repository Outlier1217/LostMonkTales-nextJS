-- Isolated PostgreSQL replay fixture only. After migration 12, before 13.
-- Reconstruct missing prerequisites. Never apply to a populated database.
CREATE TYPE "PortraitCategory" AS ENUM ('PENCIL_PORTRAITS', 'PAINTING', 'OIL_ACRYLIC_PORTRAITS');

CREATE TYPE "ArchitectureCategory" AS ENUM ('INTERIOR', 'COMMERCIAL', 'RESIDENTIAL');

CREATE TABLE "portraits" (
    "id" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "image" TEXT NOT NULL,
    "category" "PortraitCategory" NOT NULL,
    "isPublished" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "portraits_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "architecture_projects" (
    "id" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT,
    "location" TEXT,
    "size" TEXT,
    "price" TEXT,
    "category" "ArchitectureCategory" NOT NULL,
    "images" JSONB NOT NULL,
    "isPublished" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "architecture_projects_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "newsletter_subscribers" (
    "id" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "confirmationToken" TEXT,
    "unsubscribeToken" TEXT NOT NULL,
    "confirmedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "newsletter_subscribers_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "portraits_category_idx" ON "portraits"("category");

CREATE INDEX "architecture_projects_category_idx" ON "architecture_projects"("category");

CREATE UNIQUE INDEX "newsletter_subscribers_email_key" ON "newsletter_subscribers"("email");

CREATE UNIQUE INDEX "newsletter_subscribers_confirmationToken_key" ON "newsletter_subscribers"("confirmationToken");

CREATE UNIQUE INDEX "newsletter_subscribers_unsubscribeToken_key" ON "newsletter_subscribers"("unsubscribeToken");

CREATE INDEX "newsletter_subscribers_confirmedAt_createdAt_idx" ON "newsletter_subscribers"("confirmedAt", "createdAt");
