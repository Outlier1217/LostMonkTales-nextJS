import { randomUUID } from 'node:crypto'
import { getUserSession } from '@/lib/auth'
import { prisma } from '@/lib/db'
import { razorpayConfig, razorpayRequest } from '@/lib/razorpay'
import { cartItems, checkoutBody, CheckoutError, confirmStock, digest, object, priceCart, problem } from '@/lib/store/checkout'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

function delivery(body: Record<string, unknown>) {
  function text(key: string, limit = 200) {
    const value = body[key]
    if (typeof value !== 'string') return ''
    if (value.length > limit) throw new CheckoutError('Delivery details too long.')
    return value.trim()
  }
  const data = {
    recipientName: text('recipientName'), recipientEmail: text('recipientEmail').toLowerCase() || null,
    recipientPhone: text('recipientPhone'), addressLine1: text('addressLine1'), addressLine2: text('addressLine2') || null,
    city: text('city'), state: text('state'), postalCode: text('postalCode'),
    country: text('country') || 'India', deliveryNotes: text('deliveryNotes', 500) || null,
  }
  if (data.recipientName.length < 2 || !/^\+?[0-9 ()-]{8,20}$/.test(data.recipientPhone) ||
      data.recipientPhone.replace(/\D/g, '').length < 8 || data.addressLine1.length < 5 ||
      data.city.length < 2 || data.state.length < 2 || !/^\d{4,10}$/.test(data.postalCode))
    throw new CheckoutError('Please complete your name, phone number and full delivery address.')
  return data
}

export async function POST(request: Request) {
  const userId = (await getUserSession())?.userId
  if (typeof userId !== 'string') return Response.json({ error: 'Sign in before checkout.' }, { status: 401 })
  try {
    const body = await checkoutBody(request)
    const quantities = cartItems(body)
    const paymentMethod = body.paymentMethod ?? 'RAZORPAY'
    if (paymentMethod !== 'RAZORPAY' && paymentMethod !== 'COD') throw new CheckoutError('Invalid payment method.')
    const cod = paymentMethod === 'COD'
    const requestKey = request.headers.get('idempotency-key') ?? randomUUID()
    if (!/^[a-zA-Z0-9_-]{8,100}$/.test(requestKey)) throw new CheckoutError('Invalid request key.')
    const requestDigest = digest(JSON.stringify(body))
    const { order, created } = await prisma.$transaction(async tx => {
      // Serialize retries from this account before looking up the request key.
      await tx.$queryRaw`SELECT id FROM users WHERE id = ${userId} FOR UPDATE`
      const existing = await tx.storeOrder.findUnique({ where: { userId_requestKey: { userId, requestKey } } })
      if (existing) {
        if (existing.requestDigest !== requestDigest) throw new CheckoutError('This checkout request has changed.', 409)
        return { order: existing, created: false }
      }
      const { lines, subtotal, shippingFee, total, quoteId } = await priceCart(tx, quantities, true)
      if (body.quoteId !== undefined && quoteId !== body.quoteId)
        throw new CheckoutError('Prices changed. Refresh your cart before paying.', 409)
      const physical = lines.filter(line => line.productType === 'PHYSICAL')
      if (cod && (physical.length !== lines.length || physical.some(line => !line.codAvailable)))
        throw new CheckoutError('COD requires every item to be an eligible physical product.')
      if (!cod) razorpayConfig()
      const order = await tx.storeOrder.create({
        data: {
          userId, requestKey, requestDigest, paymentMethod, subtotal, shippingFee, total, currency: 'INR',
          status: cod ? 'CONFIRMED' : 'PENDING', paymentStatus: cod ? 'COD_PENDING' : 'PENDING',
          reservationUntil: cod ? null : new Date(Date.now() + 15 * 60_000),
          ...(physical.length ? delivery(body) : {}),
          items: { create: lines },
        },
      })
      if (cod && !(await confirmStock(tx, order.id, physical))) throw new CheckoutError('Insufficient stock.', 409)
      return { order, created: true }
    }, { timeout: 15000 })
    const result = { orderId: order.id, paymentMethod, paymentStatus: order.paymentStatus }
    if (cod || order.paymentStatus === 'PAID')
      return Response.json({ success: true, ...result }, { status: created ? 201 : 200 })
    if (order.paymentStatus !== 'PENDING' || !order.reservationUntil || order.reservationUntil <= new Date())
      return Response.json({ ...result, closed: true, error: 'Checkout closed. Start a new checkout.' }, { status: 409 })
    const amount = order.total.times(100).toNumber()
    let razorpayOrderId = order.razorpayOrderId
    if (created) {
      try {
        const remote = await razorpayRequest('orders', { amount, currency: order.currency, receipt: order.id })
        if (!object(remote) || typeof remote.id !== 'string' || !/^order_[a-zA-Z0-9]+$/.test(remote.id) ||
            remote.amount !== amount || remote.currency !== order.currency || remote.receipt !== order.id ||
            remote.status !== 'created') throw new CheckoutError('Payment order mismatch.', 502)
        razorpayOrderId = remote.id
        await prisma.storeOrder.update({ where: { id: order.id }, data: { razorpayOrderId } })
      } catch {
        // No gateway ID was returned to the customer, so this checkout cannot be paid.
        await prisma.storeOrder.updateMany({
          where: { id: order.id, razorpayOrderId: null, paymentStatus: 'PENDING' },
          data: { status: 'FAILED', paymentStatus: 'FAILED' },
        })
        return Response.json({ ...result, paymentStatus: 'FAILED', error: 'Online checkout could not start.' }, { status: 502 })
      }
    }
    if (!razorpayOrderId) return Response.json({ ...result, error: 'Order creation in progress. Retry shortly.' }, { status: 409 })
    return Response.json({ ...result, success: true, razorpayOrderId, amount, currency: order.currency,
      keyId: razorpayConfig().keyId, productName: 'LM Store order', expiresAt: order.reservationUntil })
  } catch (error) { return problem(error) }
}
