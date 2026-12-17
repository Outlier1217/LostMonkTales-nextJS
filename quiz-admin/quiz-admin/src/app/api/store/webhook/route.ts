import { NextResponse } from 'next/server'
import { prisma } from '@/lib/db'
import { verifyRazorpayWebhook } from '@/lib/razorpay'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function POST(request: Request) {
  const raw = await request.text()
  const signature = request.headers.get('x-razorpay-signature') || ''
  const secret = process.env.RAZORPAY_WEBHOOK_SECRET
  if (!secret || !verifyRazorpayWebhook(raw, signature, secret)) {
    return NextResponse.json({ error: 'Invalid webhook signature.' }, { status: 400 })
  }

  try {
    const event = JSON.parse(raw)
    const payment = event.payload?.payment?.entity
    const razorpayOrderId = payment?.order_id
    const paymentId = payment?.id

    if (event.event === 'payment.captured' && typeof razorpayOrderId === 'string' && typeof paymentId === 'string') {
      const storeOrder = await prisma.storeOrder.findUnique({ where: { razorpayOrderId } })
      if (storeOrder) {
        const expectedAmount = Math.round(Number(storeOrder.total) * 100)
        if (payment.amount !== expectedAmount || payment.currency !== storeOrder.currency) {
          console.error('Razorpay webhook amount/currency mismatch for store order', storeOrder.id)
          return NextResponse.json({ error: 'Payment does not match store order.' }, { status: 409 })
        }
        await prisma.storeOrder.updateMany({
          where: { id: storeOrder.id, paymentStatus: 'PENDING', status: 'PENDING' },
          data: {
            paymentStatus: 'PAID',
            status: 'CONFIRMED',
            razorpayPaymentId: paymentId,
            paidAt: new Date(),
          },
        })
      } else {
        // Preserve verification for purchases made before unified cart orders.
        const legacyOrder = await prisma.digitalProductOrder.findUnique({ where: { razorpayOrderId } })
        if (legacyOrder) {
          const expectedAmount = Math.round(Number(legacyOrder.amount) * 100)
          if (payment.amount !== expectedAmount || payment.currency !== legacyOrder.currency) {
            console.error('Razorpay webhook amount/currency mismatch for legacy digital order', legacyOrder.id)
            return NextResponse.json({ error: 'Payment does not match legacy order.' }, { status: 409 })
          }
          await prisma.digitalProductOrder.updateMany({
            where: { id: legacyOrder.id, status: 'PENDING' },
            data: { status: 'PAID', razorpayPaymentId: paymentId, verifiedAt: new Date() },
          })
        }
      }
    }

    if (event.event === 'payment.failed' && typeof razorpayOrderId === 'string') {
      await prisma.storeOrder.updateMany({
        where: { razorpayOrderId, paymentStatus: 'PENDING', status: 'PENDING' },
        data: { paymentStatus: 'FAILED', status: 'FAILED' },
      })
      await prisma.digitalProductOrder.updateMany({
        where: { razorpayOrderId, status: 'PENDING' },
        data: { status: 'FAILED' },
      })
    }

    return NextResponse.json({ received: true })
  } catch (error) {
    console.error('Razorpay webhook processing failed', error)
    return NextResponse.json({ error: 'Webhook processing failed.' }, { status: 500 })
  }
}
