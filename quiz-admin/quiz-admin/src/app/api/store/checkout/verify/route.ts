import { NextResponse } from 'next/server'
import { getUserSession } from '@/lib/auth'
import { prisma } from '@/lib/db'
import { razorpayConfig, verifyRazorpaySignature } from '@/lib/razorpay'
export const runtime = 'nodejs'
export async function POST(request: Request) {
  const session = await getUserSession()
  if (typeof session?.userId !== 'string') return NextResponse.json({ error: 'Sign in required.' }, { status: 401 })
  try {
    const body = await request.json()
    const orderId = String(body.razorpay_order_id || '')
    const paymentId = String(body.razorpay_payment_id || '')
    const signature = String(body.razorpay_signature || '')
    if (!orderId || !paymentId || !signature) return NextResponse.json({ error: 'Incomplete payment verification details.' }, { status: 400 })
    const order = await prisma.digitalProductOrder.findUnique({ where: { razorpayOrderId: orderId } })
    if (!order || order.userId !== session.userId) return NextResponse.json({ error: 'Order not found.' }, { status: 404 })
    if (order.status === 'PAID') return NextResponse.json({ success: true, orderId: order.id })
    const { keySecret } = razorpayConfig()
    if (!verifyRazorpaySignature(orderId, paymentId, signature, keySecret)) return NextResponse.json({ error: 'Payment signature verification failed.' }, { status: 400 })
    const auth = Buffer.from(process.env.RAZORPAY_KEY_ID + ':' + keySecret).toString('base64')
    const paymentResponse = await fetch('https://api.razorpay.com/v1/payments/' + encodeURIComponent(paymentId), { headers: { Authorization: 'Basic ' + auth }, cache: 'no-store' })
    const payment = await paymentResponse.json()
    if (!paymentResponse.ok || payment.order_id !== orderId || payment.status !== 'captured' || payment.currency !== order.currency || payment.amount !== Math.round(Number(order.amount) * 100)) return NextResponse.json({ error: 'Payment is not captured or does not match this order.' }, { status: 409 })
    await prisma.digitalProductOrder.updateMany({ where: { id: order.id, status: 'PENDING' }, data: { status: 'PAID', razorpayPaymentId: paymentId, verifiedAt: new Date() } })
    return NextResponse.json({ success: true, orderId: order.id })
  } catch (error) {
    console.error('LM Store payment verification failed', error)
    return NextResponse.json({ error: 'Unable to verify payment.' }, { status: 500 })
  }
}
