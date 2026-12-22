import { createHash } from 'node:crypto'
import { stat } from 'node:fs/promises'
import path from 'node:path'
import { Prisma } from '@prisma/client'
import { productStorageRoot } from '@/lib/lm-store-storage'
import { publicProduct } from './catalog'

export class CheckoutError extends Error {
  constructor(message: string, readonly status = 400) { super(message) }
}

export function problem(error: unknown) {
  if (error instanceof CheckoutError) return Response.json({ error: error.message }, { status: error.status })
  return Response.json({ error: 'Unable to process checkout. Please try again.' }, { status: 503 })
}

export function digest(value: string | Uint8Array) {
  return createHash('sha256').update(value).digest('hex')
}

export function object(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

export async function checkoutBody(request: Request) {
  if (request.headers.get('sec-fetch-site') === 'cross-site' ||
      request.headers.get('content-type')?.split(';')[0] !== 'application/json')
    throw new CheckoutError('Invalid request.', 403)
  const body: unknown = await request.json().catch(() => null)
  if (!object(body)) throw new CheckoutError('Invalid checkout details.')
  return body
}

export function cartItems(body: Record<string, unknown>) {
  const raw: unknown = body.items ?? [{ productId: body.productId, quantity: 1 }]
  if (!Array.isArray(raw) || !raw.length || raw.length > 20) throw new CheckoutError('Select 1–20 products.')
  const quantities = new Map<string, number>()
  for (const item of raw) {
    if (!object(item) || typeof item.productId !== 'string' || !item.productId || item.productId.length > 128 ||
        typeof item.quantity !== 'number' || !Number.isInteger(item.quantity) || item.quantity < 1)
      throw new CheckoutError('Invalid product or quantity.')
    const quantity = (quantities.get(item.productId) ?? 0) + item.quantity
    if (quantity > 10) throw new CheckoutError('Maximum quantity per product is 10.')
    quantities.set(item.productId, quantity)
  }
  return quantities
}

type Tx = Prisma.TransactionClient
export async function lockProducts(tx: Tx, ids: string[]) {
  if (!ids.length) return
  // All reservations and captures lock the same stable product IDs in the same order.
  await tx.$queryRaw`SELECT p.id FROM digital_products p JOIN merchants m ON m.id = p."merchantId"
    WHERE p.id IN (${Prisma.join(ids)}) ORDER BY p.id FOR UPDATE OF p FOR SHARE OF m`
}

async function held(tx: Tx, ids: string[], exclude?: string) {
  const rows = await tx.storeOrderItem.groupBy({
    by: ['productId'], _sum: { quantity: true },
    where: {
      productId: { in: ids }, productType: 'PHYSICAL',
      order: { id: exclude ? { not: exclude } : undefined, status: 'PENDING',
        paymentStatus: 'PENDING', reservationUntil: { gt: new Date() } },
    },
  })
  return new Map(rows.map(row => [row.productId, row._sum.quantity ?? 0]))
}

export async function confirmStock(tx: Tx, orderId: string, items: {productId: string; quantity: number}[]) {
  const ids = items.map(i => i.productId)
  if (!ids.length) return true
  await lockProducts(tx, ids)
  const products = await tx.digitalProduct.findMany({
    where: { id: { in: ids }, ...publicProduct },
    select: { id: true, published: { select: { id: true, stock: true } } },
  })
  const reserved = await held(tx, ids, orderId)
  const deductions = []
  for (const line of items) {
    const revision = products.find(p => p.id === line.productId)?.published
    if (!revision || revision.stock === null || revision.stock - (reserved.get(line.productId) ?? 0) < line.quantity)
      return false
    deductions.push({ id: revision.id, quantity: line.quantity })
  }
  for (const { id, quantity } of deductions) {
    await tx.productRevision.update({ where: { id, stock: { gte: quantity } }, data: { stock: { decrement: quantity } } })
  }
  return true
}

export async function priceCart(tx: Tx, quantities: Map<string, number>, reserve = false, exclude?: string) {
  const ids = Array.from(quantities.keys())
  if (reserve) await lockProducts(tx, ids)
  const products = await tx.digitalProduct.findMany({
    where: { id: { in: ids }, ...publicProduct }, orderBy: { id: 'asc' },
    include: { published: true, merchant: { select: { commissionRate: true } } },
  })
  if (products.length !== ids.length) throw new CheckoutError('One or more products are unavailable.', 409)
  const reserved = await held(tx, ids, exclude)
  const lines = []
  const zero = new Prisma.Decimal(0)
  let subtotal = zero, shippingFee = zero, discount = zero
  for (const p of products) {
    const quantity = quantities.get(p.id)
    const r = p.published
    const commissionRate = p.merchant.commissionRate
    if (!quantity || p.currency !== 'INR' || !commissionRate || commissionRate.lt(0) || commissionRate.gt(100) ||
        (r && (r.productId !== p.id || r.status !== 'APPROVED')))
      throw new CheckoutError('Checkout is unavailable for this listing.', 409)
    if (p.productType === 'PHYSICAL') {
      if (r?.stock == null || r.stock - (reserved.get(p.id) ?? 0) < quantity)
        throw new CheckoutError('Insufficient or unconfirmed stock for ' + p.title + '.', 409)
    } else {
      if (!p.storageKey || path.basename(p.storageKey) !== p.storageKey || !p.originalFileName)
        throw new CheckoutError('Digital file unavailable.', 409)
      const file = await stat(path.join(productStorageRoot(), p.storageKey)).catch(() => null)
      if (!file?.isFile() || !file.size || (p.fileSize !== null && file.size !== p.fileSize))
        throw new CheckoutError('Digital file unavailable.', 409)
    }
    const unitPrice = r ? r.listPrice.minus(r.discount) : p.price
    const lineTotal = unitPrice.times(quantity)
    const shippingAmount = p.productType === 'PHYSICAL' ? (r?.shippingCharge ?? zero).times(quantity) : zero
    const discountAmount = (r?.discount ?? zero).times(quantity)
    if (!unitPrice.eq(p.price) || unitPrice.lt(1) || shippingAmount.lt(0) || discountAmount.lt(0))
      throw new CheckoutError('Invalid listing price.', 409)
    const commissionAmount = lineTotal.times(commissionRate).div(100).toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP)
    subtotal = subtotal.plus(lineTotal)
    shippingFee = shippingFee.plus(shippingAmount)
    discount = discount.plus(discountAmount)
    lines.push({
      ...(p.productType === "DIGITAL" && { fileKey: p.storageKey, fileName: p.originalFileName, fileType: p.mimeType }),
      productId: p.id, merchantId: p.merchantId, productType: p.productType, category: p.category,
      title: p.title, coverImageUrl: p.coverImageUrl, deliveryMinDays: p.deliveryMinDays,
      deliveryMaxDays: p.deliveryMaxDays, codAvailable: p.codAvailable,
      quantity, unitPrice, lineTotal, discountAmount, shippingAmount,
      commissionRate, commissionAmount, merchantAmount: lineTotal.minus(commissionAmount),
    })
  }
  const total = subtotal.plus(shippingFee)
  if (total.gt(1000000)) throw new CheckoutError('Cart total exceeds ₹10,00,000.')
  const quoteId = digest(JSON.stringify(lines.map(l => [l.productId, l.quantity, l.unitPrice, l.discountAmount, l.shippingAmount, l.codAvailable])))
  return { lines, subtotal, discount, shippingFee, total, quoteId }
}
