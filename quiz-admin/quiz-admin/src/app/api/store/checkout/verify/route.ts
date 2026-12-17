import { NextResponse } from 'next/server'
import { getUserSession } from '@/lib/auth'
import { prisma } from '@/lib/db'
import { razorpayConfig, verifyRazorpaySignature } from '@/lib/razorpay'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function POST(request: Request) {
  const session = await getUserSession()
  if (typeof session?.userId !== 'string') return NextResponse.json({ error: 'Sign in required.' }, { status: 401 })

  try {
    const body = await request.json()
    const razorpayOrderId = String(body.razorpay_order_id || '')
    const paymentId = String(body.razorpay_payment_id || '')
    const signature = String(body.razorpay_signature || '')
    if (!razorpayOrderId || !paymentId || !signature) {
      return NextResponse.json({ error: 'Incomplete payment verification details.' }, { status: 400 })
    }

    const storeOrder = await prisma.storeOrder.findUnique({ where: { razorpayOrderId } })
    if (storeOrder) {
      if (storeOrder.userId !== session.userId) return NextResponse.json({ error: 'Order not found.' }, { status: 404 })
      if (storeOrder.paymentStatus === 'PAID') return NextResponse.json({ success: true, orderId: storeOrder.id })
      const { keyId, keySecret } = razorpayConfig()
      if (!verifyRazorpaySignature(razorpayOrderId, paymentId, signature, keySecret)) {
        return NextResponse.json({ error: 'Payment signature verification failed.' }, { status: 400 })
      }
      const auth = Buffer.from(keyId + ':' + keySecret).toString('base64')
      const response = await fetch('https://api.razorpay.com/v1/payments/' + encodeURIComponent(paymentId), {
        headers: { Authorization: 'Basic ' + auth },
        cache: 'no-store',
      })
      const payment = await response.json()
      const expectedAmount = Math.round(Number(storeOrder.total) * 100)
      if (!response.ok || payment.order_id !== razorpayOrderId || payment.status !== 'captured' ||
          payment.currency !== storeOrder.currency || payment.amount !== expectedAmount) {
        return NextResponse.json({ error: 'Payment is not captured or does not match this order.' }, { status: 409 })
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
      const refreshed = await prisma.storeOrder.findUnique({ where: { id: storeOrder.id }, select: { paymentStatus: true } })
      if (refreshed?.paymentStatus !== 'PAID') {
        return NextResponse.json({ error: 'Payment confirmation is being processed. Please refresh your order.' }, { status: 409 })
      }
      return NextResponse.json({ success: true, orderId: storeOrder.id })
    }

    // Keep previously issued single-digital-product checkout orders working.
    const legacyOrder = await prisma.digitalProductOrder.findUnique({ where: { razorpayOrderId } })
    if (!legacyOrder || legacyOrder.userId !== session.userId) return NextResponse.json({ error: 'Order not found.' }, { status: 404 })
    if (legacyOrder.status === 'PAID') return NextResponse.json({ success: true, orderId: legacyOrder.id })
    const { keyId, keySecret } = razorpayConfig()
    if (!verifyRazorpaySignature(razorpayOrderId, paymentId, signature, keySecret)) {
      return NextResponse.json({ error: 'Payment signature verification failed.' }, { status: 400 })
    }
    const auth = Buffer.from(keyId + ':' + keySecret).toString('base64')
    const response = await fetch('https://api.razorpay.com/v1/payments/' + encodeURIComponent(paymentId), {
      headers: { Authorization: 'Basic ' + auth }, cache: 'no-store',
    })
    const payment = await response.json()
    if (!response.ok || payment.order_id !== razorpayOrderId || payment.status !== 'captured' ||
        payment.currency !== legacyOrder.currency || payment.amount !== Math.round(Number(legacyOrder.amount) * 100)) {
      return NextResponse.json({ error: 'Payment is not captured or does not match this order.' }, { status: 409 })
    }
    await prisma.digitalProductOrder.updateMany({
      where: { id: legacyOrder.id, status: 'PENDING' },
      data: { status: 'PAID', razorpayPaymentId: paymentId, verifiedAt: new Date() },
    })
    return NextResponse.json({ success: true, orderId: legacyOrder.id })
  } catch (error) {
    console.error('LM Store payment verification failed', error)
    return NextResponse.json({ error: 'Unable to verify payment.' }, { status: 500 })
  }
}
