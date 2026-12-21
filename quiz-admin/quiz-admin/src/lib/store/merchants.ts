import { prisma } from '@/lib/db'
import type { Prisma } from '@prisma/client'

export const applicationHistory = {
  orderBy: { revision: 'desc' },
  include: {
    reviews: {
      orderBy: { reviewedAt: 'desc' },
      select: { status: true, reason: true, reviewedAt: true },
    },
  },
} satisfies Prisma.MerchantApplicationFindManyArgs

export function ownApplication(userId: string) {
  return prisma.merchant.findUnique({
    where: { userId },
    select: {
      id: true, storeName: true, storeSlug: true, businessName: true, description: true,
      supportEmail: true, supportPhone: true, websiteUrl: true, status: true, businessType: true,
      commissionRate: true, rejectionReason: true, reviewedAt: true, createdAt: true,
      reviewVersion: true, applications: applicationHistory,
    },
  })
}

export function acceptsMerchantWrite(request: Request) {
  return request.headers.get('content-type')?.split(';')[0].trim().toLowerCase() === 'application/json'
    && request.headers.get('sec-fetch-site') !== 'cross-site'
}

export function validateApplication(body: Record<string, unknown>) {
  function text(key: string) {
    const value = body[key]
    return typeof value === 'string' ? value.trim() : ''
  }
  const storeName = text('storeName')
  const businessName = text('businessName')
  const ownerName = text('ownerName')
  const businessAddress = text('businessAddress')
  const legalStructure = text('legalStructure')
  const supportEmail = text('supportEmail').toLowerCase()
  const supportPhone = text('supportPhone')
  const websiteUrl = text('websiteUrl')
  const description = text('description')
  const verificationType = text('verificationType')
  const verificationRef = text('verificationRef')
  const businessType = text('businessType')
  if (storeName.length < 3 || storeName.length > 60 || businessName.length < 2 || businessName.length > 100)
    return { error: 'Enter a store name (3–60 characters) and business name (2–100).' }
  if (ownerName.length < 2 || ownerName.length > 100 || businessAddress.length < 10 || businessAddress.length > 500)
    return { error: 'Provide the owner’s full name and complete business address.' }
  if (!['Individual', 'Sole proprietorship', 'Partnership', 'Company', 'Other'].includes(legalStructure))
    return { error: 'Choose a business structure.' }
  if (businessType !== 'DIGITAL' && businessType !== 'PHYSICAL' && businessType !== 'BOTH')
    return { error: 'Choose the products you sell.' }
  if (!description || description.length > 1000) return { error: 'Describe your business in up to 1,000 characters.' }
  if (supportEmail.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(supportEmail))
    return { error: 'Enter a valid business email.' }
  if (!/^\+?[\d ()-]{7,25}$/.test(supportPhone) || !/^\d{7,15}$/.test(supportPhone.replace(/\D/g, '')))
    return { error: 'Enter a phone number with 7–15 digits.' }
  if (websiteUrl && !webAddress(websiteUrl)) return { error: 'Enter a valid website URL.' }
  if (verificationType === 'Public profile' ? !webAddress(verificationRef) :
    verificationType !== 'Business registration' || !/^[a-z0-9][a-z0-9 ./-]{3,79}$/i.test(verificationRef))
    return { error: 'Provide a public business profile URL or a registration reference.' }
  if (body.acceptTerms !== true) return { error: 'Accept the application terms to continue.' }

  const profile = { storeName, businessName, businessType, supportEmail, supportPhone,
    websiteUrl: websiteUrl || null, description, termsAcceptedAt: new Date() } satisfies Prisma.MerchantUpdateInput
  return { profile, details: { ownerName, businessAddress, legalStructure, verificationType, verificationRef } }
}

function webAddress(value: string) {
  try {
    const url = new URL(value)
    return value.length <= 500 && ['https:', 'http:'].includes(url.protocol) && !url.username && !url.password
  } catch {
    return false
  }
}

type Sales = { currency: string; orders: number; paid: number; gross: string }

export async function merchantOverview(userId: string) {
  const merchant = await prisma.merchant.findUnique({
    where: { userId, status: 'APPROVED' },
    select: {
      id: true, storeName: true, businessName: true, businessType: true, status: true,
      reviewedAt: true, supportEmail: true, supportPhone: true, commissionRate: true,
      applications: { ...applicationHistory, take: 1 },
    },
  })
  if (!merchant) return null
  const merchantId = merchant.id
  const [products, sales, productUpdates, cartUpdates, legacyUpdates] = await Promise.all([
    prisma.digitalProduct.groupBy({ by: ['status'], where: { merchantId }, _count: true }),
    // Group cart lines by order before counting. Never use the entire multi-seller total.
    prisma.$queryRaw<Sales[]>`
      WITH purchases AS (
        SELECT o.currency, o."paymentStatus" = 'PAID' AS paid, SUM(i."lineTotal") AS amount
        FROM store_order_items i JOIN store_orders o ON o.id = i."orderId"
        WHERE i."merchantId" = ${merchantId}
        GROUP BY o.id
        UNION ALL
        SELECT currency, status = 'PAID', amount
        FROM digital_product_orders WHERE "merchantId" = ${merchantId}
      )
      SELECT currency, COUNT(*)::int AS orders, (COUNT(*) FILTER (WHERE paid))::int AS paid,
        COALESCE(SUM(amount) FILTER (WHERE paid), 0.00)::text AS gross
      FROM purchases GROUP BY currency ORDER BY currency
    `,
    prisma.digitalProduct.findMany({ where: { merchantId }, take: 5, orderBy: { updatedAt: 'desc' },
      select: { title: true, status: true, updatedAt: true } }),
    prisma.storeOrderItem.findMany({ where: { merchantId }, take: 5, orderBy: { updatedAt: 'desc' },
      select: { title: true, quantity: true, fulfillmentStatus: true, updatedAt: true } }),
    prisma.digitalProductOrder.findMany({ where: { merchantId }, take: 5, orderBy: { updatedAt: 'desc' },
      select: { product: { select: { title: true } }, updatedAt: true } }),
  ])
  const application = merchant.applications[0]
  const activity = [
    ...productUpdates.map(p => ({ date: p.updatedAt, label: p.title, detail: 'Product · ' + p.status.replaceAll('_', ' ') })),
    ...cartUpdates.map(i => ({ date: i.updatedAt, label: i.title, detail: 'Order × ' + i.quantity + ' · ' + i.fulfillmentStatus })),
    ...legacyUpdates.map(o => ({ date: o.updatedAt, label: o.product.title, detail: 'Digital purchase updated' })),
    ...(application?.reviews ?? []).map(r => ({ date: r.reviewedAt, label: 'Merchant review', detail: r.status })),
  ].sort((a, b) => b.date.getTime() - a.date.getTime()).slice(0, 5)
  return { merchant, application, activity, products, sales }
}
