import { Prisma } from '@prisma/client'
import { getUserSession } from '@/lib/auth'
import { prisma } from '@/lib/db'
import { checkoutBody, CheckoutError, lockProducts, problem } from './checkout'
import { closed, progress, requiresReason, transitions } from './transitions'

function required(value: unknown, max = 120) {
  if (typeof value !== 'string' || !value.trim() || value.length > max || /[\x00-\x1f]/.test(value))
    throw new CheckoutError('Check the required details.')
  return value.trim()
}

export async function changeLine(request: Request, orderId: string, merchantItem?: string) {
  const actorId = (await getUserSession())?.userId
  if (typeof actorId !== 'string') return Response.json({ error: 'Sign in required.' }, { status: 401 })
  try {
    const body = await checkoutBody(request)
    const itemId = merchantItem ?? required(body.itemId)
    const result = await prisma.$transaction(async tx => {
      // Serialize siblings too, so aggregate shipment and collection states cannot race.
      await tx.$queryRaw`SELECT id FROM store_orders WHERE id = ${orderId} FOR UPDATE`
      const order = await tx.storeOrder.findUnique({ where: { id: orderId },
        include: { items: { include: { collection: true } } } })
      const line = order?.items.find(i => i.id === itemId)
      if (!order || !line || (!merchantItem && order.userId !== actorId))
        throw new CheckoutError('Order not found.', 404)
      if (merchantItem) {
        const allowed = await tx.$queryRaw`SELECT id FROM merchants WHERE id=${line.merchantId}
          AND "userId"=${actorId} AND status='APPROVED' FOR SHARE`
        if (!Array.isArray(allowed) || !allowed.length) throw new CheckoutError('Order not found.', 404)
      }
      const cod = order.paymentMethod === 'COD'
      if (order.captureReview || order.paymentStatus !== (cod ? 'COD_PENDING' : 'PAID') ||
          ['CANCELLED','FAILED','PENDING','REFUNDED'].includes(order.status) || line.productType !== 'PHYSICAL' ||
          line.version !== body.version) throw new CheckoutError('Order unavailable or changed. Refresh and retry.', 409)

      const previous = line.fulfillmentStatus
      const collect = merchantItem && body.status === 'COLLECTED'
      const next = collect && cod && previous === 'DELIVERED' && !line.collection ? previous :
        transitions[previous].find(s => s === (merchantItem ? body.status : 'CANCELLED'))
      if (!next) throw new CheckoutError('Invalid order transition.', 409)
      const reason = requiresReason.includes(next) ? required(body.reason, 500) : null
      const now = new Date()
      if (next === 'SHIPPED') {
        line.courierName = required(body.courierName)
        line.trackingNumber = required(body.trackingNumber)
        const date = required(body.expectedDeliveryAt)
        const eta = new Date(date)
        if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(+eta) ||
          eta.toISOString().slice(0,10) !== date || date < now.toISOString().slice(0,10))
          throw new CheckoutError('Enter a valid delivery date.')
        line.expectedDeliveryAt = eta
        line.shippedAt = now
      }
      if (collect) {
        line.collection = await tx.codCollection.create({ data: { itemId, actorId,
          reference: required(body.reference), amount: line.lineTotal.plus(line.shippingAmount) } })
      } else if (next === 'DELIVERED') line.deliveredAt = now
      if (order.requestKey && ['CANCELLED','REJECTED'].includes(next)) {
        await lockProducts(tx, [line.productId])
        const product = await tx.digitalProduct.findUniqueOrThrow({ where: { id: line.productId } })
        if (!product.publishedId) throw new CheckoutError('Inventory needs review.', 409)
        await tx.productRevision.update({ where: { id: product.publishedId, stock: { not: null } },
          data: { stock: { increment: line.quantity } } })
      }
      line.fulfillmentStatus = next
      const version = line.version + 1
      const { courierName, trackingNumber, expectedDeliveryAt, shippedAt, deliveredAt } = line
      await tx.storeOrderItem.update({ where: { id: itemId, version: line.version }, data: {
        version, fulfillmentStatus: next, courierName, trackingNumber, expectedDeliveryAt, shippedAt, deliveredAt,
        events: { create: { version, previous, status: next, reason, role: merchantItem ? 'Merchant' : 'Customer',
          actorId, courier: courierName, tracking: trackingNumber, eta: expectedDeliveryAt } },
      } })
      const physical = order.items.filter(i => i.productType === 'PHYSICAL')
      const status = progress(physical.map(i => i.fulfillmentStatus), physical.length !== order.items.length)
      const active = physical.filter(i => !closed.includes(i.fulfillmentStatus))
      const paid = cod && active.length > 0 && active.every(i => i.collection)
      // A collected line may have been reimbursed while a sibling was still in transit.
      const refunded = paid && (await tx.refund.aggregate({
        where: { item: { orderId }, status: 'SUCCESS' }, _sum: { amount: true },
      }))._sum.amount?.eq(active.reduce((sum,i) => sum.plus(i.collection?.amount ?? 0), new Prisma.Decimal(0)))
      await tx.storeOrder.update({ where: { id: orderId }, data: { status,
        ...(paid && { paymentStatus: refunded ? 'REFUNDED' : 'PAID', paidAt: now }) } })
      return { version, status: next }
    })
    return Response.json(result)
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002')
      return Response.json({ error: 'Duplicate collection or event.' }, { status: 409 })
    return problem(error)
  }
}
