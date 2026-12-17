import { NextResponse } from 'next/server'
import { getUserSession } from '@/lib/auth'
import { prisma } from '@/lib/db'
import { razorpayConfig } from '@/lib/razorpay'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

type CheckoutItemInput = { productId: string; quantity: number }

function money(value: number) {
  return Math.round((value + Number.EPSILON) * 100) / 100
}

export async function POST(request: Request) {
  const session = await getUserSession()
  if (typeof session?.userId !== 'string') {
    return NextResponse.json({ error: 'Please sign in before checkout.' }, { status: 401 })
  }

  try {
    const body = await request.json()
    const rawItems: unknown = Array.isArray(body.items)
      ? body.items
      : typeof body.productId === 'string' ? [{ productId: body.productId, quantity: 1 }] : null

    if (!Array.isArray(rawItems) || rawItems.length < 1 || rawItems.length > 20) {
      return NextResponse.json({ error: 'Your cart must contain between 1 and 20 products.' }, { status: 400 })
    }

    const quantities = new Map<string, number>()
    for (const raw of rawItems as CheckoutItemInput[]) {
      if (!raw || typeof raw.productId !== 'string' || !raw.productId || !Number.isInteger(raw.quantity) || raw.quantity < 1 || raw.quantity > 10) {
        return NextResponse.json({ error: 'Each cart item must have a valid product and quantity (1–10).' }, { status: 400 })
      }
      quantities.set(raw.productId, (quantities.get(raw.productId) || 0) + raw.quantity)
    }
    if (Array.from(quantities.values()).some(quantity => quantity > 10)) {
      return NextResponse.json({ error: 'Maximum quantity per product is 10.' }, { status: 400 })
    }

    const products = await prisma.digitalProduct.findMany({
      where: {
        id: { in: Array.from(quantities.keys()) },
        status: 'APPROVED',
        merchant: { status: 'APPROVED' },
      },
      select: {
        id: true, title: true, category: true, price: true, currency: true,
        productType: true, coverImageUrl: true, deliveryMinDays: true, deliveryMaxDays: true, codAvailable: true,
        merchantId: true, merchant: { select: { commissionRate: true } },
      },
    })
    if (products.length !== quantities.size) {
      return NextResponse.json({ error: 'One or more products are no longer available. Please refresh your cart.' }, { status: 409 })
    }
    if (products.some(product => product.currency !== 'INR')) {
      return NextResponse.json({ error: 'All products in one cart must use INR.' }, { status: 400 })
    }
    if (products.some(product => product.merchant.commissionRate === null || Number(product.merchant.commissionRate) < 0 || Number(product.merchant.commissionRate) > 100)) {
      return NextResponse.json({ error: 'Checkout is not enabled for one or more merchants. Please contact LM Store support.' }, { status: 409 })
    }

    const items = products.map(product => {
      const quantity = quantities.get(product.id)!
      const unitPrice = money(Number(product.price))
      const lineTotal = money(unitPrice * quantity)
      const commissionRate = Number(product.merchant.commissionRate)
      const commissionAmount = money(lineTotal * commissionRate / 100)
      return {
        product, quantity, unitPrice, lineTotal, commissionRate,
        commissionAmount, merchantAmount: money(lineTotal - commissionAmount),
      }
    })

    const subtotal = money(items.reduce((sum, item) => sum + item.lineTotal, 0))
    const shippingFee = 0
    const total = money(subtotal + shippingFee)
    const totalPaise = Math.round(total * 100)
    if (!Number.isSafeInteger(totalPaise) || totalPaise < 100 || totalPaise > 100000000) {
      return NextResponse.json({ error: 'Cart total must be between ₹1 and ₹10,00,000.' }, { status: 400 })
    }

    const paymentMethod = body.paymentMethod === 'COD' ? 'COD' : 'RAZORPAY'
    const hasPhysical = items.some(item => item.product.productType === 'PHYSICAL')
    const codEligible = hasPhysical && items.every(item =>
      item.product.productType === 'PHYSICAL' && item.product.codAvailable
    )
    if (paymentMethod === 'COD' && !codEligible) {
      return NextResponse.json({ error: 'Cash on Delivery is available only when every product in the cart is physical and COD-enabled.' }, { status: 400 })
    }

    const recipientName = typeof body.recipientName === 'string' ? body.recipientName.trim() : ''
    const recipientEmail = typeof body.recipientEmail === 'string' ? body.recipientEmail.trim().toLowerCase() : ''
    const recipientPhone = typeof body.recipientPhone === 'string' ? body.recipientPhone.trim() : ''
    const addressLine1 = typeof body.addressLine1 === 'string' ? body.addressLine1.trim() : ''
    const addressLine2 = typeof body.addressLine2 === 'string' ? body.addressLine2.trim() : ''
    const city = typeof body.city === 'string' ? body.city.trim() : ''
    const state = typeof body.state === 'string' ? body.state.trim() : ''
    const postalCode = typeof body.postalCode === 'string' ? body.postalCode.trim() : ''
    const country = typeof body.country === 'string' ? body.country.trim() : 'India'
    const deliveryNotes = typeof body.deliveryNotes === 'string' ? body.deliveryNotes.trim().slice(0, 500) : ''

    if (hasPhysical) {
      if (recipientName.length < 2 || recipientPhone.length < 8 || recipientPhone.length > 20 ||
          addressLine1.length < 5 || city.length < 2 || state.length < 2 || !/^\\d{4,10}$/.test(postalCode)) {
        return NextResponse.json({ error: 'Please complete your name, phone number and full delivery address.' }, { status: 400 })
      }
    }

    let razorpayOrderId: string | null = null
    if (paymentMethod === 'RAZORPAY') {
      const { keyId, keySecret } = razorpayConfig()
      const response = await fetch('https://api.razorpay.com/v1/orders', {
        method: 'POST',
        headers: {
          Authorization: 'Basic ' + Buffer.from(keyId + ':' + keySecret).toString('base64'),
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          amount: totalPaise,
          currency: 'INR',
          receipt: 'lm-' + crypto.randomUUID().replace(/-/g, '').slice(0, 24),
          notes: { userId: session.userId, productCount: String(items.length) },
        }),
        cache: 'no-store',
      })
      const remote = await response.json()
      if (!response.ok || typeof remote.id !== 'string') {
        throw new Error(remote.error?.description || 'Unable to create Razorpay order.')
      }
      razorpayOrderId = remote.id
    }

    const order = await prisma.storeOrder.create({
      data: {
        userId: session.userId,
        subtotal,
        shippingFee,
        total,
        currency: 'INR',
        status: paymentMethod === 'COD' ? 'CONFIRMED' : 'PENDING',
        paymentMethod,
        paymentStatus: paymentMethod === 'COD' ? 'COD_PENDING' : 'PENDING',
        razorpayOrderId,
        recipientName: hasPhysical ? recipientName : null,
        recipientEmail: recipientEmail || null,
        recipientPhone: hasPhysical ? recipientPhone : null,
        addressLine1: hasPhysical ? addressLine1 : null,
        addressLine2: hasPhysical ? addressLine2 || null : null,
        city: hasPhysical ? city : null,
        state: hasPhysical ? state : null,
        postalCode: hasPhysical ? postalCode : null,
        country: hasPhysical ? country : null,
        deliveryNotes: deliveryNotes || null,
        items: {
          create: items.map(item => ({
            productId: item.product.id,
            merchantId: item.product.merchantId,
            title: item.product.title,
            productType: item.product.productType,
            category: item.product.category,
            coverImageUrl: item.product.coverImageUrl,
            quantity: item.quantity,
            unitPrice: item.unitPrice,
            lineTotal: item.lineTotal,
            commissionRate: item.commissionRate,
            commissionAmount: item.commissionAmount,
            merchantAmount: item.merchantAmount,
            deliveryMinDays: item.product.deliveryMinDays,
            deliveryMaxDays: item.product.deliveryMaxDays,
            codAvailable: item.product.codAvailable,
          })),
        },
      },
      select: { id: true, total: true, paymentMethod: true, paymentStatus: true, razorpayOrderId: true },
    })

    if (paymentMethod === 'COD') {
      return NextResponse.json({ success: true, orderId: order.id, paymentMethod: 'COD' }, { status: 201 })
    }

    const { keyId } = razorpayConfig()
    return NextResponse.json({
      success: true,
      orderId: order.id,
      razorpayOrderId,
      amount: totalPaise,
      currency: 'INR',
      keyId,
      productName: items.length === 1 ? items[0].product.title : 'LM Store cart (' + items.length + ' products)',
    })
  } catch (error) {
    console.error('LM Store cart checkout failed', error)
    return NextResponse.json({ error: error instanceof Error ? error.message : 'Checkout could not be started.' }, { status: 500 })
  }
}
