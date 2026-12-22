import { balances, requests } from './finance'
import { Prisma } from '@prisma/client'
import { getSession, getUserSession } from '@/lib/auth'
import { prisma } from '@/lib/db'
import { closed, progress } from './transitions'

export type Role = 'store' | 'merchant' | 'admin'
export async function viewer(role: Role) {
  if (role === 'admin') return await getSession() ? { role, id: '' } : null
  const id = (await getUserSession())?.userId
  if (typeof id !== 'string') return null
  if (role === 'store') return { role, id }
  const merchant = await prisma.merchant.findFirst({ where: { userId: id, status: 'APPROVED' }, select: { id: true } })
  return merchant && { role, id: merchant.id }
}

export const lineFields = {
  id: true, title: true, productType: true, quantity: true, lineTotal: true, discountAmount: true,
  shippingAmount: true, merchant: { select: { storeName: true } },
  version: true, fulfillmentStatus: true, courierName: true, trackingNumber: true,
  deliveryMinDays: true, deliveryMaxDays: true, expectedDeliveryAt: true, shippedAt: true, deliveredAt: true,
  events: { orderBy: { version: 'asc' }, select: {
    version: true, previous: true, status: true, reason: true, role: true, createdAt: true,
    courier: true, tracking: true, eta: true,
  } },
  collection: { select: { amount: true, receivedAt: true } },
} satisfies Prisma.StoreOrderItemSelect

export const grantFields = { id: true, usedCount: true, expiresAt: true, maxDownloads: true, revokedAt: true }
export const addressFields = {
  recipientName: true, recipientPhone: true, addressLine1: true, addressLine2: true,
  city: true, state: true, country: true, postalCode: true, deliveryNotes: true,
}

type Key = { id: string; source: 'store' | 'legacy'; createdAt: Date; review: boolean }
type Legacy = { id: string; title: string; storeName: string; status: string; amount: Prisma.Decimal;
  currency: string; verifiedAt: Date | null; paymentId: string | null; providerOrder: string }

export async function history(actor: { role: Role; id: string }, params: URLSearchParams, orderId?: string) {
  const { role, id } = actor
  const admin = role === 'admin'
  const merchant = role === 'merchant'
  const source = params.get('source')
  const after = params.get('after')
  const [date, kind, key] = after?.split('|') ?? []
  const cursor = !orderId && date && kind && key && Number.isFinite(Date.parse(date))
    ? Prisma.sql`AND ("createdAt", source, id) < (${new Date(date)}::timestamp, ${kind}, ${key})` : Prisma.empty
  const cartScope = admin ? Prisma.sql`TRUE` : merchant ?
    Prisma.sql`EXISTS (SELECT 1 FROM store_order_items i WHERE i."orderId"=o.id AND i."merchantId"=${id})` :
    Prisma.sql`o."userId"=${id}`
  const legacyScope = admin ? Prisma.sql`TRUE` : merchant ? Prisma.sql`o."merchantId"=${id}` : Prisma.sql`o."userId"=${id}`
  // Only administrators need discrepancy scans. Keep them out of the customer and seller queries.
  const cartReview = admin ? Prisma.sql`(
    EXISTS (SELECT 1 FROM "Refund" r JOIN store_order_items i ON r."itemId"=i.id
      WHERE i."orderId"=o.id AND r.status NOT IN ('SUCCESS','REJECTED','FAILED'))
    OR (o."captureReview" AND o."paymentStatus"<>'REFUNDED')
    OR (o.status='DELIVERED' AND o."paymentStatus"='COD_PENDING')
    OR (o."paymentStatus"='PAID' AND o."paymentMethod"='RAZORPAY' AND (
      o."razorpayPaymentId" IS NULL OR EXISTS (
        SELECT 1 FROM store_order_items i LEFT JOIN "DownloadEntitlement" g ON g."itemId"=i.id
        WHERE i."orderId"=o.id AND (
          i."fulfillmentStatus" IN ('CANCELLED','REJECTED','RETURNED_TO_ORIGIN')
          OR (i."productType"='DIGITAL' AND (g.id IS NULL OR g."fileKey" IS DISTINCT FROM i."fileKey"
            OR (SELECT outcome FROM "DownloadActivity" WHERE "grantId"=g.id AND outcome IN ('UNAVAILABLE','SENT')
                ORDER BY "createdAt" DESC LIMIT 1)='UNAVAILABLE'))
        )
      )
    ))
  )` : Prisma.sql`FALSE`
  const legacyReview = admin ? Prisma.sql`EXISTS (SELECT 1 FROM "Refund" r WHERE r."legacyOrderId"=o.id
    AND r.status NOT IN ('SUCCESS','REJECTED','FAILED')) OR status='PAID' AND (
    "razorpayPaymentId" IS NULL OR NOT EXISTS (
      SELECT 1 FROM "DownloadEntitlement" g WHERE g."legacyOrderId"=o.id
      AND (SELECT outcome FROM "DownloadActivity" WHERE "grantId"=g.id AND outcome IN ('UNAVAILABLE','SENT')
           ORDER BY "createdAt" DESC LIMIT 1) IS DISTINCT FROM 'UNAVAILABLE'
    ))` : Prisma.sql`FALSE`
  const keys = await prisma.$queryRaw<Key[]>`
    SELECT * FROM (
      SELECT id, 'store' AS source, "createdAt", ${cartReview} AS review
      FROM store_orders o WHERE ${cartScope}
      UNION ALL
      SELECT id, 'legacy', "createdAt", ${legacyReview}
      FROM digital_product_orders o WHERE ${legacyScope}
    ) purchases WHERE TRUE ${cursor}
    ${orderId ? Prisma.sql`AND id=${orderId}` : Prisma.empty}
    ${source ? Prisma.sql`AND source=${source}` : Prisma.empty}
    ${admin && params.get('review') === '1' ? Prisma.sql`AND review` : Prisma.empty}
    ORDER BY "createdAt" DESC, source DESC, id DESC LIMIT 16`
  const page = keys.slice(0,15)
  const last = page[14]
  const recentActivity = { take: 5, orderBy: { createdAt: 'desc' }, select: { id: true, outcome: true, createdAt: true } } as const
  const orders = await Promise.all(page.map(async row => {
    const { id: purchaseId, createdAt } = row
    const refunds = merchant ? [] : await requests(row.source, purchaseId, admin)
    const finance = role === 'store' ? [] : await balances(row.source, purchaseId, merchant ? id : undefined)
    const base = { refunds, finance, id: purchaseId, createdAt, review: admin && row.review }
    if (row.source === 'legacy') {
      const [order] = await prisma.$queryRaw<Legacy[]>`
        SELECT o.id,p.title,m."storeName",o.status::text AS status,o.amount,o.currency,o."verifiedAt",
          o."razorpayPaymentId" AS "paymentId",o."razorpayOrderId" AS "providerOrder"
        FROM digital_product_orders o JOIN digital_products p ON p.id=o."productId"
        JOIN merchants m ON m.id=o."merchantId" WHERE o.id=${purchaseId} AND ${legacyScope}`
      const grant = admin ? await prisma.downloadEntitlement.findUnique({
        where: { legacyOrderId: purchaseId }, select: { activity: recentActivity },
      }) : null
      const attempts = admin ? await prisma.paymentAttempt.findMany({ where: { legacyOrderId: purchaseId }, orderBy: { createdAt: 'asc' } }) : []
      return { ...base, source: 'legacy' as const, grant, title: order.title, storeName: order.storeName,
        total: order.amount, currency: order.currency, paymentStatus: order.status, paidAt: order.verifiedAt,
        attempts, paymentId: admin ? order.paymentId : undefined, providerOrder: admin ? order.providerOrder : undefined }
    }
    const order = await prisma.storeOrder.findUniqueOrThrow({
      where: { id: purchaseId, userId: role === 'store' ? id : undefined },
      select: { ...addressFields, paymentStatus: true, status: true, currency: true, total: true, paymentMethod: true,
        paidAt: true, captureReview: true, razorpayOrderId: true, razorpayPaymentId: true,
        attempts: admin && { orderBy: { createdAt: 'asc' } },
        items: { where: merchant ? { merchantId: id } : {}, orderBy: { id: 'asc' }, select: {
          ...lineFields, grant: { select: { ...grantFields,
            activity: admin && recentActivity } },
          collection: { select: { amount: true, receivedAt: true, reference: role !== 'store' } },
          events: { ...lineFields.events, select: { ...lineFields.events.select, actorId: admin } },
        } },
      },
    })
    const { items, status, currency, total, paymentMethod, paymentStatus, paidAt, captureReview,
      attempts, razorpayOrderId, razorpayPaymentId, ...address } = order
    const physical = items.filter(i => i.productType === 'PHYSICAL')
    const ready = !captureReview && ['PAID','COD_PENDING'].includes(paymentStatus) &&
      !['PENDING','FAILED','CANCELLED','REFUNDED'].includes(status)
    return { ...base, source: 'store' as const, currency, paymentMethod, paymentStatus, paidAt, captureReview, ready,
      items: items.map(item => ({ ...item, grant: merchant ? null : item.grant })),
      attempts: attempts ?? [], providerOrder: admin ? razorpayOrderId : undefined, paymentId: admin ? razorpayPaymentId : undefined,
      address: !merchant || (ready && physical.some(i => !closed.includes(i.fulfillmentStatus))) ? address : undefined,
      status: merchant && ready ? progress(physical.map(i => i.fulfillmentStatus), physical.length < items.length) : status,
      total: merchant ? items.reduce((sum,i) => sum.plus(i.lineTotal).plus(i.shippingAmount), new Prisma.Decimal(0)) : total }
  }))
  return { orders, next: keys.length > 15 ? [last.createdAt.toISOString(),last.source,last.id].join('|') : null }
}

export async function orderApi(role: Role, request: Request, id?: string) {
  const actor = await viewer(role)
  if (!actor) return Response.json({ error: 'Unauthorized' }, { status: 401 })
  const result = await history(actor, new URL(request.url).searchParams, id)
  if (id && result.orders.length !== 1) return Response.json({ error: 'Specify a valid purchase source.' },
    { status: result.orders.length ? 409 : 404 })
  return Response.json(id ? result.orders[0] : result, { headers: { 'Cache-Control': 'private, no-store' } })
}
