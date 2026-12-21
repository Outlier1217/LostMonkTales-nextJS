import { createHmac, randomUUID } from 'node:crypto'
import { writeFile } from 'node:fs/promises'
import path from 'node:path'
import assert from 'node:assert/strict'
import test from 'node:test'
import { SignJWT } from 'jose'
import { PrismaClient } from '@prisma/client'

const url = new URL(process.env.DATABASE_URL)
assert.equal(url.host, '127.0.0.1:55445')
assert.equal(url.pathname, '/replay')
assert.equal(url.search, '')
assert.ok(process.env.RAZORPAY_KEY_ID?.startsWith('rzp_test_fixture'))
const db = new PrismaClient()
const base = 'http://127.0.0.1:3044/api/store/'
const hmac = (key, data) => createHmac('sha256', key).update(data).digest('hex')
async function customer() {
  const { id } = await db.user.create({ data: { passwordHash: randomUUID() } })
  const token = await new SignJWT({ userId: id }).setProtectedHeader({ alg: 'HS256' }).setAudience('customer')
    .setIssuedAt().setExpirationTime('1h').sign(new TextEncoder().encode(process.env.AUTH_SECRET))
  return { id, cookie: 'user_session=' + token }
}
const post = (route, data, cookie, key = randomUUID()) => fetch(base + route, {
  method: 'POST', headers: { cookie, 'Content-Type': 'application/json', 'Idempotency-Key': key },
  body: JSON.stringify(data),
})
async function expect(response, status = 200) {
  const raw = await response.text()
  assert.ok(!raw.includes(process.env.RAZORPAY_KEY_SECRET) && !raw.includes(process.env.RAZORPAY_WEBHOOK_SECRET))
  assert.equal(response.status, status, response.status === status ? '' : 'Unexpected status on ' + response.url)
  return JSON.parse(raw)
}
const address = { recipientName: 'Test Customer', recipientPhone: '1234567890',
  addressLine1: 'Example road', city: 'Delhi', state: 'Delhi', postalCode: '110001' }
const cart = (product, quantity = 1, paymentMethod = 'RAZORPAY') => ({
  items: [{ productId: product.id, quantity }], paymentMethod, ...address,
})
const cod = p => cart(p, 1, 'COD')
function callback(order, mode = 'ok') {
  const id = 'pay_' + mode + order.orderId
  return { razorpay_order_id: order.razorpayOrderId, razorpay_payment_id: id,
    razorpay_signature: hmac(process.env.RAZORPAY_KEY_SECRET, order.razorpayOrderId + '|' + id) }
}
function hook(order, status, eventId = randomUUID(), changes = {}, corrupt = false) {
  const entity = { order_id: order.razorpayOrderId, id: 'pay_ok' + order.orderId, status,
    amount: order.amount, currency: order.currency, captured: status === 'captured', ...changes }
  const raw = JSON.stringify({ event: 'payment.' + status, payload: { payment: { entity } } }, null, 2)
  return fetch(base + 'webhook', { method: 'POST', headers: { 'content-type': 'application/json',
    'x-razorpay-event-id': eventId, 'x-razorpay-signature': hmac(process.env.RAZORPAY_WEBHOOK_SECRET, raw) },
    body: corrupt ? raw + ' ' : raw })
}
const orderRow = o => db.storeOrder.findUniqueOrThrow({ where: { id: o.orderId }, include: { items: true } })
const stock = async p => (await db.productRevision.findUniqueOrThrow({ where: { id: p.publishedId } })).stock

test('LM Checkout with isolated Razorpay simulator', async t => {
  t.after(() => db.$disconnect())
  const buyer = await customer(), other = await customer()
  const seller = await db.merchant.create({ data: { userId: other.id, storeName: 'Test shop',
    businessName: 'Test shop', storeSlug: randomUUID(), status: 'APPROVED', commissionRate: 5 } })
  async function physical(units = 3, enabled = true) {
    const product = await db.digitalProduct.create({ data: { title: 'Printed copy', merchantId: seller.id,
      productType: 'PHYSICAL', description: 'Sample printed book', slug: randomUUID(), price: '90.25',
      category: 'PHYSICAL_GOODS', status: 'APPROVED', codAvailable: enabled } })
    const revision = await db.productRevision.create({ data: { productId: product.id, version: 1, status: 'APPROVED',
      title: product.title, description: product.description, category: product.category, codAvailable: enabled,
      listPrice: 100, discount: '9.75', shippingCharge: '5.25', stock: units } })
    return db.digitalProduct.update({ where: { id: product.id }, data: { publishedId: revision.id } })
  }
  const storageKey = randomUUID()
  await writeFile(path.join(process.env.LM_STORE_PRODUCT_STORAGE_DIR, storageKey), 'fixture', { flag: 'wx' })
  const digital = await db.digitalProduct.create({ data: { title: 'Download', merchantId: seller.id,
    description: 'Electronic book', slug: randomUUID(), price: 30, category: 'EBOOK', status: 'APPROVED',
    storageKey, fileSize: 7, originalFileName: 'book.txt' } })
  const create = (data, key) => post('checkout', data, buyer.cookie, key)
  const verify = (data, cookie = buyer.cookie) => post('checkout/verify', data, cookie)
  await t.test('authoritative quote, tampered inputs, price changes and retries', async () => {
    const p = await physical()
    const data = { ...cart(p, 2), total: 1, shippingFee: 0, discount: 100, price: 0 }
    const quote = await expect(await post('checkout/quote', data, buyer.cookie))
    assert.equal(quote.total, '191')
    assert.equal(quote.discount, '19.5')
    assert.equal(quote.shippingFee, '10.5')
    await expect(await create({ ...data, quoteId: 'stale' }), 409)
    const key = randomUUID()
    const order = await expect(await create({ ...data, quoteId: quote.quoteId }, key))
    assert.equal(order.amount, 19100)
    assert.equal(order.paymentStatus, 'PENDING')
    assert.equal((await expect(await create({ ...data, quoteId: quote.quoteId }, key))).orderId, order.orderId)
    await expect(await create(cart(p), key), 409)
    await expect(await create(cart(p, 2)), 409)
    assert.equal(await stock(p), 3)
    const row = await orderRow(order)
    assert.equal(row.items[0].discountAmount.toString(), '19.5')
    assert.equal(row.items[0].shippingAmount.toString(), '10.5')
  })
  await t.test('unauthorized requests, forged signatures and wrong amounts or references', async () => {
    const p = await physical()
    await expect(await post('checkout', cart(p), ''), 401)
    const order = await expect(await create(cart(p)))
    const data = callback(order)
    await expect(await verify(data, ''), 401)
    await expect(await verify(data, other.cookie), 404)
    await expect(await verify({ ...data, razorpay_signature: data.razorpay_signature + 'xx' }), 400)
    await expect(await verify(callback(order, 'wrong')), 409)
    await expect(await verify(callback(order, 'foreign')), 409)
    await expect(await hook(order, 'captured', randomUUID(), {}, true), 400)
    await expect(await hook(order, 'captured', randomUUID(), { amount: 1 }), 409)
    await expect(await hook(order, 'captured', randomUUID(), { currency: 'USD' }), 409)
    assert.equal((await orderRow(order)).paymentStatus, 'PENDING')
    assert.equal(await stock(p), 3)
  })
  await t.test('pending authorization then capture via callback and concurrent duplicate webhooks', async () => {
    const p = await physical()
    const o = await expect(await create(cart(p)))
    assert.equal((await expect(await verify(callback(o, 'pending')), 202)).paymentStatus, 'PENDING')
    const eventId = randomUUID()
    const responses = await Promise.all([hook(o, 'captured', eventId), hook(o, 'captured', eventId), verify(callback(o))])
    for (const res of responses) await expect(res)
    await expect(await hook(o, 'captured'))
    await expect(await hook(o, 'failed', eventId), 409)
    await expect(await hook(o, 'failed'))
    assert.equal(await db.webhookReceipt.count({ where: { eventId } }), 1)
    assert.equal((await orderRow(o)).status, 'CONFIRMED')
    assert.equal(await stock(p), 2)
  })
  await t.test('failed payment releases hold and later capture cannot oversell', async () => {
    const p = await physical(1)
    const o = await expect(await create(cart(p)))
    await expect(await create(cod(p)), 409)
    await expect(await hook(o, 'failed', randomUUID(), { id: 'pay_failed' + o.orderId }))
    assert.equal((await orderRow(o)).paymentStatus, 'FAILED')
    await expect(await create(cod(p)), 201)
    await expect(await hook(o, 'captured'))
    const row = await orderRow(o)
    assert.equal(row.paymentStatus, 'PAID')
    assert.equal(row.status, 'PENDING')
    assert.equal(row.captureReview, true)
    assert.equal(await stock(p), 0)
  })
  await t.test('expired reservation releases stock and failed attempt can recover', async () => {
    const p = await physical(1)
    const old = await expect(await create(cart(p)))
    await db.storeOrder.update({ where: { id: old.orderId }, data: { reservationUntil: new Date(0) } })
    const o = await expect(await create(cart(p)))
    await expect(await verify(callback(o, 'failed')), 202)
    assert.equal((await orderRow(o)).status, 'FAILED')
    await expect(await verify(callback(o)))
    assert.equal((await orderRow(o)).paymentStatus, 'PAID')
    assert.equal(await stock(p), 0)
  })
  await t.test('COD is physical only, atomic and idempotent', async () => {
    const p = await physical(1)
    await expect(await create(cod(digital)), 400)
    await expect(await create(cod(await physical(1, false))), 400)
    await expect(await create({ ...cod(p), items: [...cod(p).items, ...cod(digital).items] }), 400)
    const key = randomUUID()
    const o = await expect(await create(cod(p), key), 201)
    assert.equal((await expect(await create(cod(p), key))).orderId, o.orderId)
    const row = await orderRow(o)
    assert.equal(row.status, 'CONFIRMED')
    assert.equal(row.paymentStatus, 'COD_PENDING')
    assert.equal(row.razorpayOrderId, null)
    assert.equal(await stock(p), 0)
    await expect(await create(cod(p)), 409)
  })
  await t.test('two buyers cannot reserve the same last unit', async () => {
    const p = await physical(1)
    const responses = await Promise.all([create(cart(p)), post('checkout', cart(p), other.cookie)])
    assert.deepEqual(responses.map(r => r.status).sort(), [200,409])
  })
  await t.test('digital checkout and historical digital webhook remain compatible', async () => {
    const o = await expect(await create({ productId: digital.id }))
    assert.equal(o.amount, 3000)
    await expect(await verify(callback(o)))
    assert.equal((await orderRow(o)).paymentStatus, 'PAID')
    const legacy = await db.digitalProductOrder.create({ data: { userId: buyer.id, productId: digital.id,
      merchantId: seller.id, amount: 30, razorpayOrderId: 'order_' + randomUUID().replaceAll('-', '') } })
    await expect(await hook({ orderId: legacy.id, razorpayOrderId: legacy.razorpayOrderId, amount: 3000, currency: 'INR' }, 'captured'))
    assert.equal((await db.digitalProductOrder.findUniqueOrThrow({ where: { id: legacy.id } })).status, 'PAID')
  })
})
