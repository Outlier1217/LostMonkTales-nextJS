import { Prisma } from '@prisma/client'
import { prisma } from '@/lib/db'

type Balance = {
  id: string; currency: string; gross: Prisma.Decimal; commission: Prisma.Decimal | null
  payable: Prisma.Decimal | null; refunded: Prisma.Decimal; netShipping: Prisma.Decimal
  collected: Prisma.Decimal; online: Prisma.Decimal; codDue: Prisma.Decimal
}

export function balances(source: string, orderId: string, merchantId?: string) {
  return prisma.$queryRaw<Balance[]>`SELECT * FROM store_finance WHERE source=${source}
    AND "orderId"=${orderId} ${merchantId ? Prisma.sql`AND "merchantId"=${merchantId}` : Prisma.empty}`
}

export function merchantSales(merchantId: string) {
  return prisma.$queryRaw<(Omit<Balance,'id'> & { orders: number; paid: number })[]>`
    SELECT currency, count(DISTINCT (source,"orderId"))::int AS orders,
      (count(DISTINCT (source,"orderId")) FILTER (WHERE paid))::int AS paid,
      sum(gross) AS gross, sum(refunded) AS refunded, sum("netShipping") AS "netShipping",
      sum(collected) AS collected, sum(online) AS online, sum("codDue") AS "codDue",
      CASE WHEN count(commission)=count(*) THEN sum(commission) END AS commission,
      CASE WHEN count(payable)=count(*) THEN sum(payable) END AS payable
    FROM store_finance WHERE "merchantId"=${merchantId} GROUP BY currency ORDER BY currency`
}

export function requests(source: string, orderId: string, admin: boolean) {
  return prisma.refund.findMany({
    where: source === 'legacy' ? { legacyOrderId: orderId } : { item: { orderId } },
    orderBy: { createdAt: 'asc' },
    select: { id: true, status: true, amount: true, currency: true, itemId: true, isReturn: true,
      manualReference: admin, gatewayId: admin, collectionRef: admin,
      events: { orderBy: { createdAt: 'asc' }, select: { status: true, reason: true, createdAt: true, actor: admin } } },
  })
}
