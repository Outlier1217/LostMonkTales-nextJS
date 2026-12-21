import { getUserSession } from '@/lib/auth'
import { prisma } from '@/lib/db'
import { razorpayConfig, razorpayRequest, verifyRazorpaySignature } from '@/lib/razorpay'
import { checkoutBody, CheckoutError, problem } from '@/lib/store/checkout'
import { paymentDetails, processPayment } from '@/lib/store/payments'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function POST(request: Request) {
  const userId = (await getUserSession())?.userId
  if (typeof userId !== 'string') return Response.json({ error: 'Sign in required.' }, { status: 401 })
  try {
    const body = await checkoutBody(request)
    const { razorpay_order_id: razorpayOrderId, razorpay_payment_id: paymentId, razorpay_signature: signature } = body
    if (typeof razorpayOrderId !== 'string' || typeof paymentId !== 'string' || typeof signature !== 'string')
      throw new CheckoutError('Missing payment verification details.')
    const where = { razorpayOrderId, userId }
    const select = { razorpayOrderId: true }
    const [order, legacy] = await Promise.all([
      prisma.storeOrder.findFirst({ where: { ...where, paymentMethod: 'RAZORPAY' }, select }),
      prisma.digitalProductOrder.findFirst({ where, select }),
    ])
    const expected = order?.razorpayOrderId ?? legacy?.razorpayOrderId
    if (!expected) throw new CheckoutError('Order not found.', 404)
    if (!/^pay_[a-zA-Z0-9]+$/.test(paymentId) ||
        !verifyRazorpaySignature(expected, paymentId, signature, razorpayConfig().keySecret))
      throw new CheckoutError('Invalid payment signature.')
    const payment = paymentDetails(await razorpayRequest('payments/' + encodeURIComponent(paymentId)))
    if (payment.paymentId !== paymentId || payment.providerOrder !== expected)
      throw new CheckoutError('Payment reference mismatch.', 409)
    const result = await processPayment(payment, undefined, userId)
    return Response.json(result, { status: result.success ? 200 : 202 })
  } catch (error) { return problem(error) }
}
