import { Prisma, type Refund, type RefundStatus } from '@prisma/client'
import { getSession, getUserSession } from '@/lib/auth'
import { prisma } from '@/lib/db'
import { razorpayRequest } from '@/lib/razorpay'
import { checkoutBody, CheckoutError, object, problem } from './checkout'
import { closed } from './transitions'

type Tx = Prisma.TransactionClient
type Body = Record<string, unknown>
const conflict = (message: string) => new CheckoutError(message, 409)
function field(value: unknown, max = 500) {
  if (typeof value !== 'string' || !value.trim() || value.length > max)
    throw new CheckoutError('Complete the required fields.')
  return value.trim()
}

async function purchase(tx: Tx, orderId: string, itemId: string | null, owner?: string) {
  const missing = new CheckoutError('Purchase not found.', 404)
  if (!itemId) {
    await tx.$queryRaw`SELECT id FROM digital_product_orders WHERE id=${orderId} FOR UPDATE`
    const legacy = await tx.digitalProductOrder.findFirst({
      where: { id: orderId, userId: owner, status: 'PAID' },
    })
    if (!legacy) throw missing
    return { source: { legacyOrderId: orderId }, currency: legacy.currency, total: legacy.amount,
      limit: legacy.amount, paymentId: legacy.razorpayPaymentId, collectionRef: null, delivered: false }
  }
  await tx.$queryRaw`SELECT id FROM store_orders WHERE id=${orderId} FOR UPDATE`
  const line = await tx.storeOrderItem.findFirst({
    where: { id: itemId, orderId, order: { userId: owner } }, include: { order: true, collection: true },
  })
  if (!line) throw missing
  const { order, collection, fulfillmentStatus } = line
  const limit = line.lineTotal.plus(line.shippingAmount)
  const cod = order.paymentMethod === 'COD'
  const delivered = line.productType === 'PHYSICAL' && fulfillmentStatus === 'DELIVERED'
  if ((cod ? !collection?.amount.eq(limit) || !delivered || order.paymentStatus === 'REFUNDED'
    : order.paymentStatus !== 'PAID') || (line.productType === 'PHYSICAL' && !delivered &&
    !closed.includes(fulfillmentStatus) && !order.captureReview))
    throw conflict('This item is not eligible for a refund.')
  return { source: { itemId }, currency: order.currency, total: order.total, limit, delivered,
    paymentId: cod ? null : order.razorpayPaymentId, collectionRef: cod ? collection?.reference : null }
}

async function requestCase(tx: Tx, orderId: string, userId: string, data: Body) {
  if (data.source !== 'legacy' && data.source !== 'store') throw new CheckoutError('Invalid purchase source.')
  const itemId = data.source === 'legacy' ? null : field(data.itemId)
  const sale = await purchase(tx, orderId, itemId, userId)
  if (data.kind !== 'refund' && data.kind !== 'return') throw new CheckoutError('Invalid request type.')
  const isReturn = data.kind === 'return'
  if ((!sale.collectionRef && !sale.paymentId) || (isReturn && !sale.delivered))
    throw conflict('No eligible payment or delivery.')
  const requestKey = field(data.requestKey, 100)
  const reason = field(data.reason)
  const raw = field(data.amount, 14)
  if (!/^\d+(\.\d{1,2})?$/.test(raw)) throw new CheckoutError('Use a positive amount with up to two decimal places.')
  const amount = new Prisma.Decimal(raw)
  const history = await tx.refund.findMany({ where: sale.source })
  if (history.some(r => !['FAILED','REJECTED','SUCCESS'].includes(r.status) ||
    (isReturn && r.isReturn && r.status !== 'REJECTED')))
    throw conflict('A request already exists for this item.')
  const refunded = history.reduce((sum,r) => r.status === 'SUCCESS' ? sum.plus(r.amount) : sum, new Prisma.Decimal(0))
  if (!amount.gt(0) || refunded.plus(amount).gt(sale.limit)) throw conflict('Check the remaining refundable amount.')
  if (sale.paymentId) {
    const reserved = await tx.refund.aggregate({ where: { paymentId: sale.paymentId,
      status: { notIn: ['FAILED','REJECTED'] } }, _sum: { amount: true } })
    if (amount.plus(reserved._sum.amount ?? 0).gt(sale.total)) throw conflict('Payment limit exceeded.')
  }
  return tx.refund.create({ data: { ...sale.source, amount, currency: sale.currency, requestKey, reason,
    paymentId: sale.paymentId, collectionRef: sale.collectionRef, isReturn,
    events: { create: { status: 'REQUESTED', actor: userId, reason } } } })
}

async function transition(tx: Tx, row: Refund, status: RefundStatus, actor: string, reason: string,
  refs: { gatewayId?: string; manualReference?: string } = {}) {
  return tx.refund.update({ where: { id: row.id, status: row.status }, data: {
    status, ...refs, events: { create: { status, actor, reason } },
  } })
}

async function complete(tx: Tx, row: Refund, orderId: string, actor: string, reason: string,
  refs: { gatewayId?: string; manualReference?: string }) {
  const sale = await purchase(tx, orderId, row.itemId)
  if (sale.collectionRef !== row.collectionRef || sale.paymentId !== row.paymentId || sale.currency !== row.currency)
    throw conflict('Payment reference changed.')
  const result = await transition(tx, row, 'SUCCESS', actor, reason, refs)
  const totals = await tx.refund.aggregate({ where: { ...sale.source, status: 'SUCCESS' }, _sum: { amount: true } })
  const sum = totals._sum.amount
  if (!sum || sum.gt(sale.limit)) throw conflict('Refund limit exceeded.')
  if (sum.eq(sale.limit))
    await tx.downloadEntitlement.updateMany({ where: { ...sale.source, revokedAt: null }, data: { revokedAt: new Date() } })
  if (row.legacyOrderId && sum.eq(sale.total))
    await tx.digitalProductOrder.update({ where: { id: orderId }, data: { status: 'REFUNDED' } })
  if (row.itemId) {
    const order = await tx.storeOrder.findUniqueOrThrow({ where: { id: orderId }, include: { items: { include: { collection: true } } } })
    const all = await tx.refund.aggregate({ where: { item: { orderId }, status: 'SUCCESS' }, _sum: { amount: true } })
    const captured = order.paymentMethod === 'COD'
      ? order.items.reduce((v,i) => v.plus(i.collection?.amount ?? 0), new Prisma.Decimal(0)) : sale.total
    if (order.paymentStatus === 'PAID' && all._sum.amount?.eq(captured))
      await tx.storeOrder.update({ where: { id: orderId }, data: { paymentStatus: 'REFUNDED' } })
  }
  return result
}

async function review(tx: Tx, orderId: string, actor: string, data: Body) {
  const id = field(data.id)
  const row = await tx.refund.findFirst({ where: { id, OR: [{ legacyOrderId: orderId }, { item: { orderId } }] } })
  if (!row) throw new CheckoutError('Request not found.', 404)
  const sale = await purchase(tx, orderId, row.itemId)
  if (row.paymentId !== sale.paymentId || row.collectionRef !== sale.collectionRef || row.currency !== sale.currency)
    throw conflict('Payment reference changed.')
  const reason = field(data.reason)
  const action = data.action
  if (row.status === 'REQUESTED' || row.status === 'RECEIVED') {
    if (action === 'reject') return transition(tx, row, 'REJECTED', actor, reason)
    if (action === 'approve') return transition(tx, row,
      row.isReturn && row.status === 'REQUESTED' ? 'RETURN_APPROVED' : 'APPROVED', actor, reason)
  }
  if (row.status === 'RETURN_APPROVED' && action === 'receive')
    return transition(tx, row, 'RECEIVED', actor, reason)
  if (row.status === 'APPROVED' && row.collectionRef && action === 'manual')
    return complete(tx, row, orderId, actor, reason, { manualReference: field(data.reference, 120) })
  if (row.paymentId && action === 'process') {
    if (row.status === 'APPROVED') return transition(tx, row, 'PROCESSING', actor, reason)
    if (row.status === 'PROCESSING' && row.gatewayId) return row
    if (row.status === 'PROCESSING') throw conflict('Awaiting gateway confirmation. Use Verify with a gateway reference.')
  }
  if (row.paymentId && row.status === 'PROCESSING' && action === 'verify' && !row.gatewayId) {
    const gatewayId = field(data.reference, 100)
    if (!/^rfnd_[a-zA-Z0-9]+$/.test(gatewayId)) throw conflict('Invalid refund ID.')
    return { ...row, gatewayId }
  }
  throw conflict('Invalid decision or stale request.')
}

// The reservation commits before network I/O. A timeout leaves it processing.
// Only the APPROVED → PROCESSING transition initiates a transfer. Verification is read-only.
async function processOnline(row: Refund, orderId: string) {
  const amount = row.amount.times(100).toNumber()
  if (!row.paymentId || !/^pay_[a-zA-Z0-9]+$/.test(row.paymentId)) throw conflict('Invalid payment reference.')
  const detail = row.gatewayId ? await razorpayRequest('refunds/' + row.gatewayId) :
    await razorpayRequest('payments/' + row.paymentId + '/refund',
      { amount, receipt: row.id, notes: { request: row.id } }, row.id)
  return confirmGateway(row, orderId, detail)
}

export async function refundWebhook(event: string, entity: unknown) {
  if (!object(entity) || typeof entity.receipt !== 'string' || 'refund.' + entity.status !== event)
    throw conflict('Invalid refund event.')
  const row = await prisma.refund.findUnique({ where: { id: entity.receipt }, include: { item: { select: { orderId: true } } } })
  const orderId = row?.legacyOrderId ?? row?.item?.orderId
  if (row?.paymentId && orderId && row.status === 'PROCESSING') await confirmGateway(row, orderId, entity)
}

async function confirmGateway(row: Refund, orderId: string, detail: unknown) {
  const amount = row.amount.times(100).toNumber()
  if (!object(detail) || typeof detail.id !== 'string' || !/^rfnd_[a-zA-Z0-9]+$/.test(detail.id) ||
      (row.gatewayId && detail.id !== row.gatewayId) || detail.payment_id !== row.paymentId ||
      detail.currency !== row.currency || detail.amount !== amount || detail.receipt !== row.id)
    throw conflict('Gateway response requires reconciliation.')
  const gatewayId = detail.id
  return prisma.$transaction(async tx => {
    await tx.$queryRaw`SELECT id FROM "Refund" WHERE id=${row.id} FOR UPDATE`
    const current = await tx.refund.findUniqueOrThrow({ where: { id: row.id } })
    if (current.status !== 'PROCESSING') return current
    if (current.gatewayId && current.gatewayId !== gatewayId) throw conflict('Conflicting refund reference.')
    if (detail.status === 'processed')
      return complete(tx, current, orderId, 'Razorpay', 'Gateway confirmed refund', { gatewayId })
    if (detail.status === 'failed')
      return transition(tx, current, 'FAILED', 'Razorpay', 'Gateway rejected refund', { gatewayId })
    return tx.refund.update({ where: { id: row.id, status: 'PROCESSING' }, data: { gatewayId } })
  })
}

export async function refundRoute(request: Request, orderId: string, admin: boolean) {
  const actor = admin ? (await getSession())?.username : (await getUserSession())?.userId
  if (typeof actor !== 'string') return Response.json({ error: 'Unauthorized' }, { status: 401 })
  try {
    const data = await checkoutBody(request)
    const row = await prisma.$transaction(tx => admin ? review(tx, orderId, actor, data) : requestCase(tx, orderId, actor, data))
    const result = admin && row.status === 'PROCESSING' ? await processOnline(row, orderId) : row
    return Response.json({ id: result.id, status: result.status })
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && ['P2002','P2025'].includes(error.code))
      return Response.json({ error: 'Duplicate or stale request.' }, { status: 409 })
    return problem(error)
  }
}
