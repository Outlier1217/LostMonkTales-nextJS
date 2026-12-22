import { createHmac, randomUUID } from 'node:crypto'
import { writeFile, rename, symlink, unlink, truncate } from 'node:fs/promises'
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

  const request = (route, cookie, data) => fetch(new URL(route, base), {
    method: data ? 'POST' : 'GET', headers: { cookie, 'Content-Type': 'application/json' },
    body: JSON.stringify(data), redirect: 'manual',
  })
  const admin = 'admin_session=' + await new SignJWT({ username: 'reviewer' })
    .setProtectedHeader({ alg: 'HS256' }).setAudience('admin').setIssuedAt().setExpirationTime('1h')
    .sign(new TextEncoder().encode(process.env.AUTH_SECRET))
  const event = (line, version, status, fields = {}, cookie = other.cookie) =>
    request('/api/merchant/orders/' + line.orderId + '/items/' + line.id + '/events', cookie,
      { version, status, ...fields })
  const shipping = { courierName: 'Carrier', trackingNumber: 'TRACK-123', expectedDeliveryAt: '2099-12-31' }
  await t.test('split COD, role isolation, shipping timeline, failed delivery and collection', async () => {
    const second = await customer()
    const shop = await db.merchant.create({ data: { userId: second.id, storeName: 'Second shop',
      businessName: 'Second shop', commissionRate: 5, storeSlug: randomUUID(), status: 'APPROVED' } })
    const a = await physical(), b = await physical()
    await db.digitalProduct.update({ where: { id: b.id }, data: { merchantId: shop.id, title: 'Second item' } })
    const o = await expect(await create({ ...cod(a), items: [...cod(a).items, ...cod(b).items] }), 201)
    const { items } = await orderRow(o)
    const line = items.find(i => i.productId === a.id)
    const sibling = items.find(i => i.productId === b.id)
    const endpoint = '/api/merchant/orders/' + o.orderId
    const scoped = await expect(await request(endpoint, other.cookie))
    assert.equal(scoped.items.length, 1)
    assert.equal(scoped.total, '95.5')
    assert.ok(!JSON.stringify(scoped).includes('Second item'))
    await expect(await request('/api/store/orders/' + o.orderId, second.cookie), 404)
    await expect(await request('/api/admin/orders', buyer.cookie), 401)
    await expect(await event(sibling, 0, 'ACCEPTED'), 404)
    await expect(await event(line, 0, 'SHIPPED'), 409)
    const race = await Promise.all([event(line, 0, 'ACCEPTED'), event(line, 0, 'ACCEPTED')])
    assert.deepEqual(race.map(r => r.status).sort(), [200,409])
    await expect(await event(line, 1, 'PROCESSING'))
    await expect(await event(line, 2, 'PACKED'))
    await expect(await event(line, 3, 'SHIPPED'), 400)
    await expect(await event(line, 3, 'SHIPPED', shipping))
    assert.equal((await orderRow(o)).status, 'PARTIALLY_SHIPPED')
    await expect(await event(line, 4, 'OUT_FOR_DELIVERY'))
    await expect(await event(line, 5, 'DELIVERY_FAILED', { reason: 'No answer' }))
    await expect(await event(line, 6, 'OUT_FOR_DELIVERY'))
    await expect(await event(line, 7, 'DELIVERED'))
    await expect(await event(line, 8, 'COLLECTED', { reference: randomUUID() }))
    assert.equal((await orderRow(o)).paymentStatus, 'COD_PENDING')
    await expect(await event(sibling, 0, 'REJECTED', { reason: 'Damaged' }, second.cookie))
    assert.equal((await orderRow(o)).paymentStatus, 'PAID')
    assert.equal(await stock(b), 3)
    const full = await expect(await request('/api/admin/orders/' + o.orderId, admin))
    assert.equal(full.items.find(i => i.id === line.id).events.length, 9)
    for (const [route, cookie] of [['/profile/orders',buyer.cookie], ['/merchant/orders',other.cookie],
      ['/store/orders/' + o.orderId,buyer.cookie], ['/admin/orders',admin]]) {
      const res = await request(route, cookie)
      assert.equal(res.status, 200, route)
      assert.match(await res.text(), /TRACK-123/)
    }
  })
  await t.test('customer cancellation restores stock only once', async () => {
    const product = await physical(1)
    const o = await expect(await create(cod(product)), 201)
    const cancel = cookie => request('/api/store/orders/' + o.orderId + '/cancel', cookie,
      { itemId: line.id, version: 0, reason: 'Ordered in error' })
    const [line] = (await orderRow(o)).items
    await expect(await cancel(other.cookie), 404)
    await expect(await cancel(buyer.cookie))
    await expect(await cancel(buyer.cookie), 409)
    assert.equal(await stock(product), 1)
    assert.equal((await orderRow(o)).status, 'CANCELLED')
  })
  const refund = (order, itemId, amount, kind = 'refund', cookie = buyer.cookie, requestKey = randomUUID()) =>
    request('/api/store/orders/' + order.orderId + '/refunds', cookie,
      { itemId, amount, kind, reason: 'Damaged product', requestKey, source: itemId ? 'store' : 'legacy' })
  const decide = (order, r, action, reference, cookie = admin) =>
    request('/api/admin/orders/' + order.orderId + '/refunds', cookie, { id: r.id, action, reference, reason: 'Reviewed' })
  const monitor = o => request('/api/admin/orders/' + o.orderId, admin).then(r => expect(r))
  const online = async () => {
    const o = await expect(await create({ productId: digital.id }))
    await expect(await verify(callback(o)))
    return [o, (await orderRow(o)).items[0].id]
  }
  await t.test('online adjustments, duplicate reservations, role boundaries and full reversal', async () => {
    const [o, id] = await online()
    await expect(await refund(o, id, '3', 'return'), 409)
    await expect(await refund(o, id, '1', 'refund', other.cookie), 404)
    await expect(await refund(o, id, '31'), 409)
    await expect(await refund(o, id, '0.001'), 400)
    const key = randomUUID()
    const pair = await Promise.all([1,2].map(() => refund(o, id, '5', 'refund', buyer.cookie, key)))
    assert.deepEqual(pair.map(r => r.status).sort(), [200,409])
    const r = await expect(pair.find(r => r.ok))
    await expect(await decide(o, r, 'approve', null, buyer.cookie), 401)
    await expect(await decide(o, r, 'approve'))
    await expect(await decide(o, r, 'manual', randomUUID()), 409)
    assert.equal((await expect(await decide(o, r, 'process'))).status, 'PROCESSING')
    assert.equal((await monitor(o)).finance[0].refunded, '0')
    assert.equal((await expect(await decide(o, r, 'process'))).status, 'SUCCESS')
    await expect(await decide(o, r, 'process'), 409)
    await expect(await refund(o, id, '5', 'refund', buyer.cookie, key), 409)
    await expect(await refund(o, id, '25.01'), 409)
    const [f] = (await monitor(o)).finance
    assert.deepEqual([f.gross,f.commission,f.payable,f.refunded], ['30','1.25','23.75','5'])
    const rest = await expect(await refund(o, id, '25'))
    await expect(await decide(o, rest, 'approve'))
    await expect(await decide(o, rest, 'process'))
    assert.equal((await orderRow(o)).paymentStatus, 'REFUNDED')
    assert.ok((await db.downloadEntitlement.findUnique({ where: { itemId: id } })).revokedAt)
    assert.equal((await monitor(o)).finance[0].payable, '0')
  })
  await t.test('failed and mismatched responses post nothing, signed webhook completes once', async () => {
    const [o, id] = await online()
    const failed = await expect(await refund(o, id, '1.11'))
    await expect(await decide(o, failed, 'approve'))
    assert.equal((await expect(await decide(o, failed, 'process'))).status, 'FAILED')
    const r = await expect(await refund(o, id, '2.22'))
    await expect(await decide(o, r, 'approve'))
    await expect(await decide(o, r, 'process'), 409)
    assert.equal((await monitor(o)).finance[0].refunded, '0')
    const raw = JSON.stringify({ event: 'refund.processed', payload: { refund: { entity: {
      receipt: r.id, payment_id: (await orderRow(o)).razorpayPaymentId, id: 'rfnd_' + r.id,
      amount: 222, currency: 'INR', status: 'processed',
    } } } })
    const send = signature => fetch(base + 'webhook', { method: 'POST', body: raw,
      headers: { 'x-razorpay-signature': signature } })
    await expect(await send('invalid'), 400)
    const signature = hmac(process.env.RAZORPAY_WEBHOOK_SECRET, raw)
    await Promise.all([1,2].map(async () => expect(await send(signature))))
    const result = await monitor(o)
    assert.equal(result.finance[0].refunded, '2.22')
    assert.equal(result.refunds[1].events.filter(e => e.status === 'SUCCESS').length, 1)
  })
  await t.test('physical return decisions and evidenced COD reimbursement', async () => {
    const o = await expect(await create(cod(await physical())), 201)
    const [line] = (await orderRow(o)).items
    assert.equal((await monitor(o)).finance[0].codDue, '95.5')
    await expect(await refund(o, line.id, '10', 'return'), 409)
    let version = 0
    for (const status of ['ACCEPTED','PROCESSING','PACKED','SHIPPED','OUT_FOR_DELIVERY','DELIVERED'])
      await expect(await event(line, version++, status, shipping))
    await expect(await refund(o, line.id, '10'), 409)
    await expect(await event(line, version, 'COLLECTED', { reference: randomUUID() }))
    const first = await expect(await refund(o, line.id, '10', 'return'))
    await expect(await decide(o, first, 'reject'))
    const r = await expect(await refund(o, line.id, '10', 'return'))
    await expect(await decide(o, r, 'approve'))
    await expect(await decide(o, r, 'manual', randomUUID()), 409)
    await expect(await decide(o, r, 'receive'))
    await expect(await decide(o, r, 'approve'))
    await expect(await decide(o, r, 'manual'), 400)
    const ref = randomUUID()
    await expect(await decide(o, r, 'manual', ref))
    const [money] = (await monitor(o)).finance
    assert.deepEqual([money.collected,money.codDue,money.commission,money.payable,money.netShipping],
      ['95.5','0','4.01','76.24','5.25'])
    const balance = await expect(await refund(o, line.id, '85.50'))
    await expect(await decide(o, balance, 'approve'))
    await expect(await decide(o, balance, 'manual', ref), 409)
    await expect(await decide(o, balance, 'manual', randomUUID()))
    assert.equal((await monitor(o)).finance[0].netShipping, '0')
  })
  await t.test('reimbursed COD stays refunded when the final unpaid sibling closes', async () => {
    const a = await physical(), b = await physical()
    const o = await expect(await create({ ...cod(a), items: [...cod(a).items, ...cod(b).items] }), 201)
    const [line, sibling] = (await orderRow(o)).items
    let version = 0
    for (const status of ['ACCEPTED','PROCESSING','PACKED','SHIPPED','OUT_FOR_DELIVERY','DELIVERED'])
      await expect(await event(line, version++, status, shipping))
    await expect(await event(line, version, 'COLLECTED', { reference: randomUUID() }))
    const r = await expect(await refund(o, line.id, '95.50'))
    await expect(await decide(o, r, 'approve'))
    await expect(await decide(o, r, 'manual', randomUUID()))
    assert.equal((await orderRow(o)).paymentStatus, 'COD_PENDING')
    await expect(await event(sibling, 0, 'REJECTED', { reason: 'Unavailable' }))
    assert.equal((await orderRow(o)).paymentStatus, 'REFUNDED')
    const { finance } = await monitor(o)
    assert.equal(finance.find(f => f.id === sibling.id).refunded, '0')
    assert.equal(finance.find(f => f.id === line.id).refunded, '95.5')
  })
  await t.test('merchant reporting isolates siblings and keeps shipping separate on online refunds', async () => {
    const second = await customer()
    const shop = await db.merchant.create({ data: { userId: second.id, storeName: 'Other seller',
      businessName: 'Other seller', commissionRate: 10, storeSlug: randomUUID(), status: 'APPROVED' } })
    const a = await physical(), b = await physical()
    await db.digitalProduct.update({ where: { id: b.id }, data: { merchantId: shop.id } })
    const o = await expect(await create({ ...cart(a), items: [...cart(a).items, ...cart(b).items] }))
    await expect(await verify(callback(o)))
    const line = (await orderRow(o)).items.find(i => i.productId === b.id)
    await expect(await refund(o, line.id, '91.25'), 409)
    await expect(await event(line, 0, 'REJECTED', { reason: 'Unavailable' }, second.cookie))
    const r = await expect(await refund(o, line.id, '91.25'))
    await expect(await decide(o, r, 'approve'))
    await expect(await decide(o, r, 'process'))
    const endpoint = '/api/merchant/orders/' + o.orderId
    const owner = await expect(await request(endpoint, second.cookie))
    assert.equal(owner.finance.length, 1)
    const [balance] = owner.finance
    assert.deepEqual([balance.refunded,balance.payable,balance.commission,balance.netShipping], ['91.25','0','0','4.25'])
    const sibling = await expect(await request(endpoint, other.cookie))
    assert.equal(sibling.finance.length, 1)
    assert.equal(sibling.finance[0].refunded, '0')
    assert.equal(sibling.refunds.length, 0)
    const customerOrder = await expect(await request('/api/store/orders/' + o.orderId, buyer.cookie))
    assert.equal(customerOrder.finance.length, 0)
    assert.equal(customerOrder.refunds[0].gatewayId, undefined)
    assert.equal(customerOrder.refunds[0].events[1].actor, undefined)
    assert.equal(customerOrder.paymentStatus, 'PAID')
  })
  await t.test('legacy payment records remain refundable without fabricating commission', async () => {
    const order = await db.digitalProductOrder.create({ data: { userId: buyer.id, productId: digital.id,
      merchantId: seller.id, amount: 30, razorpayOrderId: 'order_' + randomUUID().replaceAll('-', '') } })
    const o = { orderId: order.id, razorpayOrderId: order.razorpayOrderId, amount: 3000, currency: 'INR' }
    await expect(await hook(o, 'captured'))
    assert.equal((await monitor(o)).finance[0].commission, null)
    const r = await expect(await refund(o, null, '30'))
    await expect(await decide(o, r, 'approve'))
    await expect(await decide(o, r, 'process'))
    assert.equal((await monitor(o)).paymentStatus, 'REFUNDED')
    await expect(await request('/api/store/download/' + order.id, buyer.cookie), 404)
  })
  await t.test('mixed checkout pins purchased bytes and serializes the last download', async () => {
    const printed = await physical()
    const o = await expect(await create({ ...cart(printed), items: [...cart(printed).items, ...cart(digital).items] }))
    const line = (await orderRow(o)).items.find(i => i.productType === 'DIGITAL')
    const where = { itemId: line.id }
    assert.equal(await db.downloadEntitlement.findUnique({ where }), null)
    await db.digitalProduct.update({ where: { id: digital.id }, data: { storageKey: randomUUID() } })
    await expect(await verify(callback(o)))
    const grant = await db.downloadEntitlement.update({ where, data: { maxDownloads: 1 } })
    const read = (cookie = buyer.cookie) => request('/api/store/downloads/' + grant.id, cookie)
    const details = await expect(await request('/api/store/orders/' + o.orderId, buyer.cookie))
    assert.ok(!JSON.stringify(details).includes(storageKey))
    await expect(await read(other.cookie), 404)
    await expect(await read(''), 401)
    for (const data of [{ revokedAt: new Date() }, { revokedAt: null, expiresAt: new Date(0) }]) {
      await db.downloadEntitlement.update({ where, data })
      await expect(await read(), 403)
    }
    await db.downloadEntitlement.update({ where, data: { expiresAt: null, fileKey: 'wrong' } })
    await expect(await read(), 404)
    await db.downloadEntitlement.update({ where, data: { fileKey: storageKey } })
    const filePath = path.join(process.env.LM_STORE_PRODUCT_STORAGE_DIR, storageKey)
    await rename(filePath, filePath + '.backup')
    try {
      await expect(await read(), 503)
      await symlink(filePath + '.backup', filePath)
      try { await expect(await read(), 503) } finally { await unlink(filePath) }
      const review = await expect(await request('/api/admin/orders/' + o.orderId + '?review=1', admin))
      assert.equal(review.review, true)
      assert.equal((await db.downloadEntitlement.findUnique({ where })).usedCount, 0)
    } finally { await rename(filePath + '.backup', filePath) }
    // Abort a sparse test file before it can fit in the socket buffer.
    await truncate(filePath, 32 * 1024 * 1024)
    try {
      const transfer = await read()
      assert.equal(transfer.status, 200)
      await transfer.body.cancel()
      for (let retry = 0; retry < 50; retry++) {
        if (!(await db.downloadEntitlement.findUnique({ where })).usedCount) break
        await new Promise(resolve => setTimeout(resolve, 50))
      }
      assert.equal(await db.downloadActivity.count({ where: { grantId: grant.id, outcome: 'INTERRUPTED' } }), 1)
    } finally { await truncate(filePath, 7) }
    const pair = await Promise.all([read(),read()])
    assert.deepEqual(pair.map(r => r.status).sort(), [200,403])
    const file = pair.find(r => r.ok)
    assert.equal(file.headers.get('x-content-type-options'), 'nosniff')
    assert.equal(await file.text(), 'fixture')
    await db.storeOrder.update({ where: { id: o.orderId }, data: { paymentStatus: 'REFUNDED' } })
    await expect(await read(), 404)
    assert.equal((await db.downloadEntitlement.findUnique({ where })).usedCount, 1)
  })
  await t.test('history cursor crosses generations with equal timestamps and scoped access', async () => {
    const account = await customer()
    const createdAt = new Date()
    await db.digitalProductOrder.createMany({ data: Array.from({ length: 16 }, () => ({
      createdAt, userId: account.id, merchantId: seller.id, productId: digital.id, amount: 30,
      razorpayOrderId: randomUUID(),
    })) })
    await db.storeOrder.create({ data: { userId: account.id, createdAt, subtotal: 30, total: 30, paymentMethod: 'RAZORPAY' } })
    const first = await expect(await request('/api/store/orders', account.cookie))
    assert.equal(first.orders.length, 15)
    assert.equal(first.orders[0].source, 'store')
    const last = await expect(await request('/api/store/orders?after=' + encodeURIComponent(first.next), account.cookie))
    assert.equal(last.next, null)
    assert.equal(new Set([...first.orders, ...last.orders].map(o => o.id)).size, 17)
    await expect(await request('/api/store/orders/' + last.orders[0].id, buyer.cookie), 404)
  })
})
