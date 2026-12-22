import { refundWebhook } from '@/lib/store/refunds'
import { verifyRazorpayWebhook } from '@/lib/razorpay'
import { CheckoutError, digest, object, problem } from '@/lib/store/checkout'
import { paymentDetails, processPayment } from '@/lib/store/payments'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function POST(request: Request) {
  try {
    const raw = new Uint8Array(await request.arrayBuffer())
    const signature = request.headers.get('x-razorpay-signature') ?? ''
    const secret = process.env.RAZORPAY_WEBHOOK_SECRET
    if (!secret || !process.env.RAZORPAY_KEY_ID?.startsWith('rzp_test_') || !verifyRazorpayWebhook(raw, signature, secret))
      throw new CheckoutError('Invalid webhook signature.')
    let event: unknown
    try { event = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(raw)) }
    catch { throw new CheckoutError('Malformed webhook.') }
    if (!object(event) || typeof event.event !== 'string') throw new CheckoutError('Invalid event.')
    if (['refund.processed','refund.failed'].includes(event.event)) {
      if (!object(event.payload) || !object(event.payload.refund)) throw new CheckoutError('Missing refund.')
      await refundWebhook(event.event, event.payload.refund.entity)
      return Response.json({ received: true })
    }
    if (!['payment.captured', 'payment.failed', 'payment.authorized'].includes(event.event))
      return Response.json({ received: true })
    if (!object(event.payload) || !object(event.payload.payment)) throw new CheckoutError('Missing payment.')
    const payment = paymentDetails(event.payload.payment.entity)
    if ('payment.' + payment.state !== event.event) throw new CheckoutError('Payment event mismatch.')
    const hash = digest(raw)
    const eventId = request.headers.get('x-razorpay-event-id') || hash
    if (eventId.length > 255) throw new CheckoutError('Invalid event identifier.')
    await processPayment(payment, { eventId, digest: hash })
    return Response.json({ received: true })
  } catch (error) { return problem(error) }
}
