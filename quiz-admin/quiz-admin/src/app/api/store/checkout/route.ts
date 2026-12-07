import { randomUUID } from 'node:crypto'
import { NextResponse } from 'next/server'
import { getUserSession } from '@/lib/auth'
import { prisma } from '@/lib/db'
import { razorpayConfig } from '@/lib/razorpay'
export const runtime = 'nodejs'
export async function POST(request: Request) {
  const session = await getUserSession()
  if (typeof session?.userId !== 'string') return NextResponse.json({ error: 'Please sign in before checkout.' }, { status: 401 })
  try {
    const { productId } = await request.json()
    if (typeof productId !== 'string' || !productId) return NextResponse.json({ error: 'Invalid product.' }, { status: 400 })
    const product = await prisma.digitalProduct.findFirst({ where: { id: productId, status: 'APPROVED', salesChannel: { in: ['CHECKOUT','BOTH'] }, merchant: { status: 'APPROVED' } }, select: { id: true, title: true, price: true, currency: true, merchantId: true, merchant: { select: { commissionRate: true } } } })
    if (!product) return NextResponse.json({ error: 'This product is not available for checkout.' }, { status: 404 })
    if (product.merchant.commissionRate === null) return NextResponse.json({ error: 'Checkout is not enabled yet: platform commission rate has not been configured for this merchant.' }, { status: 409 })
    const rate = Number(product.merchant.commissionRate)
    if (!Number.isFinite(rate) || rate < 0 || rate > 100) return NextResponse.json({ error: 'Merchant commission configuration is invalid.' }, { status: 409 })
    const amount = Math.round(Number(product.price) * 100)
    if (!Number.isSafeInteger(amount) || amount < 100) return NextResponse.json({ error: 'Product price must be at least ₹1 for checkout.' }, { status: 400 })
    const { keyId, keySecret } = razorpayConfig()
    const localId = randomUUID()
    const response = await fetch('https://api.razorpay.com/v1/orders', { method: 'POST', headers: { Authorization: 'Basic ' + Buffer.from(keyId + ':' + keySecret).toString('base64'), 'Content-Type': 'application/json' }, body: JSON.stringify({ amount, currency: product.currency, receipt: localId.slice(0, 40), notes: { productId: product.id, userId: session.userId } }), cache: 'no-store' })
    const remote = await response.json()
    if (!response.ok || typeof remote.id !== 'string') throw new Error(remote.error?.description || 'Unable to create Razorpay order.')
    const commissionAmount = Math.round((amount * rate) / 100) / 100
    const merchantAmount = Math.round((Number(product.price) - commissionAmount) * 100) / 100
    await prisma.digitalProductOrder.create({ data: { id: localId, userId: session.userId, productId: product.id, merchantId: product.merchantId, amount: product.price, currency: product.currency, razorpayOrderId: remote.id, commissionRate: rate, commissionAmount, merchantAmount } })
    return NextResponse.json({ orderId: remote.id, amount: remote.amount, currency: remote.currency, keyId, productName: product.title, localOrderId: localId })
  } catch (error) {
    console.error('LM Store checkout order creation failed', error)
    return NextResponse.json({ error: error instanceof Error ? error.message : 'Checkout could not be started.' }, { status: 500 })
  }
}
