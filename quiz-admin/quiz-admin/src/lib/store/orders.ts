import { prisma } from '@/lib/db'

export type OrderSource = 'store' | 'legacy'

export async function readCustomerOrder(userId: string, id: string, source?: OrderSource) {
  if (!userId.trim() || !id.trim()) return null

  // Read legacy status as text because historical SQL also allows CANCELLED.
  const [store, legacyRows] = await Promise.all([
    source === 'legacy' ? null : prisma.storeOrder.findFirst({
      where: { id, userId },
      select: {
        id: true, status: true, paymentMethod: true, paymentStatus: true,
        total: true, currency: true, subtotal: true, shippingFee: true, reservationUntil: true, captureReview: true,
        items: {
          orderBy: { id: 'asc' },
          select: {
            id: true, title: true, productType: true, quantity: true, lineTotal: true, discountAmount: true,
          },
        },
      },
    }),
    source === 'store' ? [] : prisma.$queryRaw<{ id: string; title: string; status: string }[]>`
      SELECT o.id, p.title, o.status::text AS status
      FROM digital_product_orders o JOIN digital_products p ON p.id = o."productId"
      WHERE o.id = ${id} AND o."userId" = ${userId}
    `,
  ])
  const legacy = legacyRows[0]
  if (store && legacy) return { kind: 'ambiguous' } as const
  if (store) return { kind: 'store', order: store } as const
  if (legacy) return { kind: 'legacy', order: legacy } as const
  return null
}
