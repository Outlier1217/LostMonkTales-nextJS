import { NextResponse } from 'next/server'
import { prisma } from '@/lib/db'
import { verifyRazorpayWebhook } from '@/lib/razorpay'
export const runtime = 'nodejs'
export async function POST(request: Request) {
  const raw = await request.text()
  const signature = request.headers.get('x-razorpay-signature') || ''
  const secret = process.env.RAZORPAY_WEBHOOK_SECRET
  if (!secret || !verifyRazorpayWebhook(raw, signature, secret)) return NextResponse.json({ error: 'Invalid webhook signature.' }, { status: 400 })
  try {
    const event = JSON.parse(raw)
    if (event.event === 'payment.captured') {
      const payment = event.payload?.payment?.entity
      const orderId = payment?.order_id
      const paymentId = payment?.id
      if (typeof orderId === 'string' && typeof paymentId === 'string') {
        const order = await prisma.digitalProductOrder.findUnique({ where: { razorpayOrderId: orderId } })
        if (order && payment.amount === Math.round(Number(order.amount) * 100) && payment.currency === order.currency) await prisma.digitalProductOrder.updateMany({ where: { id: order.id, status: 'PENDING' }, data: { status: 'PAID', razorpayPaymentId: paymentId, verifiedAt: new Date() } })
      }
    }
    if (event.event === 'payment.failed') {
      const payment = event.payload?.payment?.entity
      if (typeof payment?.order_id === 'string') await prisma.digitalProductOrder.updateMany({ where: { razorpayOrderId: payment.order_id, status: 'PENDING' }, data: { status: 'FAILED' } })
    }
    return NextResponse.json({ received: true })
  } catch (error) {
    console.error('Razorpay webhook processing failed', error)
    return NextResponse.json({ error: 'Webhook processing failed.' }, { status: 500 })
  }
}
