import { grantCart, grantLegacy } from './downloads'
import { Prisma } from '@prisma/client'
import { prisma } from '@/lib/db'
import { CheckoutError, confirmStock, object } from './checkout'

export function paymentDetails(entity: unknown) {
  if (!object(entity) || typeof entity.order_id !== 'string' || !/^order_[A-Za-z0-9]+$/.test(entity.order_id) ||
      typeof entity.id !== 'string' || !/^pay_[A-Za-z0-9]+$/.test(entity.id) ||
      typeof entity.amount !== 'number' || !Number.isSafeInteger(entity.amount) || entity.amount <= 0 ||
      typeof entity.currency !== 'string' || typeof entity.status !== 'string')
    throw new CheckoutError('Invalid payment details.')
  if (entity.status === 'captured' && entity.captured !== true)
    throw new CheckoutError('Capture has not been verified.', 409)
  if (!['captured','failed','authorized','created'].includes(entity.status)) throw new CheckoutError('Unsupported payment state.', 409)
  return { providerOrder: entity.order_id, paymentId: entity.id, amountPaise: entity.amount,
    currency: entity.currency, state: entity.status }
}

type Payment = ReturnType<typeof paymentDetails>
type Receipt = { eventId: string; digest: string }

export async function processPayment(payment: Payment, receipt?: Receipt, userId?: string) {
  return prisma.$transaction(async tx => {
    const { providerOrder, paymentId, amountPaise, currency, state } = payment
    // Lock before checking state so callback and webhook races serialize across processes.
    await tx.$queryRaw`SELECT id FROM store_orders WHERE "razorpayOrderId" = ${providerOrder} FOR UPDATE`
    const legacyRows = await tx.$queryRaw<{
      id: string; userId: string; status: string; amount: Prisma.Decimal; currency: string; razorpayPaymentId: string | null
    }[]>`SELECT id, "userId", status::text AS status, amount, currency, "razorpayPaymentId"
         FROM digital_product_orders WHERE "razorpayOrderId" = ${providerOrder} FOR UPDATE`
    const legacy = legacyRows[0]
    const cart = await tx.storeOrder.findUnique({ where: { razorpayOrderId: providerOrder },
      select: { id: true, userId: true, paymentMethod: true, total: true, currency: true, status: true,
        paymentStatus: true, razorpayPaymentId: true, reservationUntil: true, captureReview: true } })
    const order = cart ?? legacy
    if (!order || (userId && userId !== order.userId)) throw new CheckoutError('Order not found.', 404)
    if ((cart && legacy) || (cart && cart.paymentMethod !== 'RAZORPAY'))
      throw new CheckoutError('Order reference mismatch.', 409)
    const amount = cart ? cart.total : legacy.amount
    if (currency !== order.currency || !amount.times(100).eq(amountPaise))
      throw new CheckoutError('Payment amount or currency mismatch.', 409)

    const source = cart ? 'store' : 'legacy'
    const previous = cart ? cart.paymentStatus : legacy.status
    const response = (paymentStatus: string, review = false) =>
      ({ orderId: order.id, source, paymentStatus, review, success: paymentStatus === 'PAID' && !review })

    if (receipt) {
      const existing = await tx.webhookReceipt.findUnique({ where: { eventId: receipt.eventId } })
      if (existing && existing.digest !== receipt.digest) throw new CheckoutError('Conflicting webhook.', 409)
      const inserted = await tx.webhookReceipt.createMany({ data: [receipt], skipDuplicates: true })
      if (!inserted.count) return response(previous, cart?.captureReview)
    }
    if (previous === 'PAID') {
      if (state === 'captured' && order.razorpayPaymentId !== paymentId)
        throw new CheckoutError('Conflicting payment reference.', 409)
      return response(previous, cart?.captureReview)
    }
    if (!['PENDING', 'FAILED'].includes(previous) || (cart && !['PENDING','FAILED'].includes(cart.status)))
      throw new CheckoutError('Order is no longer payable.', 409)

    const attempt = await tx.paymentAttempt.findUnique({ where: { paymentId } })
    if (attempt && attempt.providerOrder !== providerOrder) throw new CheckoutError('Payment reference mismatch.', 409)
    if (attempt?.state === 'failed' && state !== 'captured') return response(previous)
    await tx.paymentAttempt.upsert({
      where: { paymentId }, update: { state },
      create: { ...payment, ...(cart ? { orderId: cart.id } : { legacyOrderId: legacy.id }) },
    })
    if (state === 'authorized' || state === 'created') return response(previous)
    if (state === 'failed') {
      const active = await tx.paymentAttempt.count({ where: { providerOrder, state: 'authorized' } })
      if (active) return response(previous)
      if (cart) await tx.storeOrder.update({ where: { id: cart.id }, data: { status: 'FAILED', paymentStatus: 'FAILED' } })
      else await tx.digitalProductOrder.update({ where: { id: legacy.id }, data: { status: 'FAILED' } })
      return response('FAILED')
    }

    if (!cart) {
      await tx.digitalProductOrder.update({ where: { id: legacy.id },
        data: { status: 'PAID', razorpayPaymentId: paymentId, verifiedAt: new Date() } })
      await grantLegacy(tx, legacy.id)
      return response('PAID')
    }
    // Historical orders predate stock holds. Never retroactively deduct their inventory.
    let captureReview = false
    if (cart.reservationUntil) {
      const lines = await tx.storeOrderItem.findMany({ where: { orderId: cart.id, productType: 'PHYSICAL' },
        select: { productId: true, quantity: true } })
      captureReview = !(await confirmStock(tx, cart.id, lines))
    }
    await tx.storeOrder.update({ where: { id: cart.id }, data: {
      paymentStatus: 'PAID', status: captureReview ? 'PENDING' : 'CONFIRMED', captureReview,
      razorpayPaymentId: paymentId, paidAt: new Date(),
    } })
    if (!captureReview) await grantCart(tx, cart.id)
    return response('PAID', captureReview)
  }, { timeout: 15000 })
}
