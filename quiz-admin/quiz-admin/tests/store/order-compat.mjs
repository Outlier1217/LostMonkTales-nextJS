// Run with node --test against a local production build and disposable PostgreSQL copy.
// Both processes must share AUTH_SECRET, PASSWORD_SALT, DATABASE_URL and private file root.
import test from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID, createHash } from 'node:crypto'
import { writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { SignJWT } from 'jose'
import { PrismaClient } from '@prisma/client'

const base = 'http://127.0.0.1:3041'
const url = new URL(process.env.DATABASE_URL)
assert.equal(url.host, '127.0.0.1:55441')
assert.equal(url.pathname, '/replay')
assert.equal(url.search, '')
assert.ok(process.env.AUTH_SECRET)
const db = new PrismaClient()
const key = new TextEncoder().encode(process.env.AUTH_SECRET)
const password = randomUUID()
const email = randomUUID() + '@example.test'
const get = (path, cookie = '') => fetch(base + path, { headers: { cookie }, redirect: 'manual' })
const post = (path, data, cookie = '') => fetch(base + path, {
  method: 'POST', headers: { cookie, 'Content-Type': 'application/json' }, body: JSON.stringify(data),
})
function cookie(res) {
  const header = res.headers.get('set-cookie')
  assert.ok(header?.includes('HttpOnly') && header.includes('Secure') && header.includes('SameSite=lax'))
  return header.split(';')[0]
}
async function session(claims, expires = '1h') {
  const token = await new SignJWT(claims).setProtectedHeader({ alg: 'HS256' })
    .setIssuedAt().setExpirationTime(expires).sign(key)
  return 'user_session=' + token
}

test('customer order compatibility', async t => {
  t.after(() => db.$disconnect())
  const oldHash = createHash('sha256').update(password + ':' +
    (process.env.PASSWORD_SALT || 'lost-monk-tales-salt')).digest('hex')
  const user = await db.user.create({ data: { email, passwordHash: oldHash } })
  const signin = pass => post('/api/auth/signin', { identifier: email, password: pass })
  assert.equal((await signin('wrong')).status, 401)
  const owner = cookie(await signin(password))
  const other = cookie(await post('/api/auth/signup', { email: randomUUID() + '@example.test', password }))
  await t.test('old password upgrades and subsequent sign-in works', async () => {
    const row = await db.user.findUniqueOrThrow({ where: { id: user.id } })
    assert.ok(row.passwordHash.startsWith('scrypt-v1$'))
    assert.equal((await signin(password)).status, 200)
    assert.equal((await signin('wrong')).status, 401)
  })
  await t.test('customer phone login and logout cookie', async () => {
    const phone = Date.now().toString().slice(-10)
    const signup = await post('/api/auth/signup', { phone, password })
    const signedIn = await post('/api/auth/signin', { identifier: phone, password })
    assert.equal((await signup.json()).user.id, (await signedIn.json()).user.id)
    const logout = await post('/api/auth/signout', {}, cookie(signedIn))
    assert.ok(logout.headers.get('set-cookie').includes('Max-Age=0'))
  })
  const merchant = await db.merchant.create({ data: {
    userId: user.id, storeName: 'Sample', storeSlug: randomUUID(), businessName: 'Sample',
    status: 'APPROVED', businessType: 'BOTH', commissionRate: 5,
  } })
  const merchantId = merchant.id
  const storageKey = randomUUID()
  await writeFile(join(process.env.LM_STORE_PRODUCT_STORAGE_DIR, storageKey), 'fixture', { flag: 'wx' })
  const createProduct = data => db.digitalProduct.create({ data: {
    merchantId, slug: randomUUID(), price: 10, description: 'Fixture', status: 'APPROVED', ...data,
  } })
  const digital = await createProduct({ category: 'EBOOK', title: 'Legacy book',
    storageKey, originalFileName: 'sample.txt', mimeType: 'text/plain' })
  const physical = await createProduct({ category: 'PHYSICAL_GOODS', title: 'Paper copy',
    productType: 'PHYSICAL', codAvailable: true })
  // New physical purchases require an approved stock-bearing revision.
  const inventory = await db.productRevision.create({ data: {
    productId: physical.id, version: 1, status: 'APPROVED', title: physical.title,
    description: physical.description, category: physical.category, listPrice: physical.price,
    discount: 0, stock: 10, codAvailable: true,
  } })
  await db.digitalProduct.update({ where: { id: physical.id }, data: { publishedId: inventory.id } })
  const legacy = status => db.digitalProductOrder.create({ data: {
    productId: digital.id, userId: user.id, merchantId, amount: 10, status, razorpayOrderId: randomUUID(),
  } })
  const paid = await legacy('PAID')
  const pending = await legacy('PENDING')
  const page = id => '/store/orders/' + id
  const download = id => '/api/store/download/' + id
  const line = (product, title) => ({
    productId: product.id, merchantId, title, category: product.category,
    productType: product.productType, unitPrice: 10, lineTotal: 10,
  })
  const cart = await db.storeOrder.create({ data: {
    userId: user.id, subtotal: 20, total: 20, paymentMethod: 'RAZORPAY',
    paymentStatus: 'PAID', status: 'CONFIRMED',
    items: { create: [line(digital, 'Purchased edition'), line(physical, 'Printed edition')] },
  } })
  await t.test('mixed order uses purchase snapshots and never links to legacy downloads', async () => {
    for (const suffix of ['', '?source=store']) {
      const res = await get(page(cart.id) + suffix, owner)
      assert.equal(res.status, 200)
      const html = await res.text()
      for (const text of ['Purchased edition', 'Printed edition', 'INR 20.00', 'Digital', 'Physical']) {
        assert.ok(html.includes(text), text)
      }
      assert.ok(!html.includes('/api/store/download/'))
    }
    assert.equal((await get(download(cart.id), owner)).status, 404)
  })
  await t.test('COD checkout confirms physical order with pending payment', async () => {
    const checkout = postalCode => post('/api/store/checkout', {
      items: [{ productId: physical.id, quantity: 2 }], paymentMethod: 'COD',
      recipientName: 'Test Customer', recipientPhone: '1234567890', addressLine1: 'Test street',
      city: 'Delhi', state: 'Delhi', postalCode,
    }, owner)
    assert.equal((await checkout('AB1234')).status, 400)
    const res = await checkout('110001')
    assert.equal(res.status, 201)
    const { orderId } = await res.json()
    const html = await (await get(page(orderId) + '?source=store', owner)).text()
    for (const text of ['confirmed', 'Paper copy', 'Cash on delivery', 'pending', 'INR 20.00']) {
      assert.ok(html.includes(text), text)
    }
    assert.ok(!html.includes('/api/store/download/'))
  })
  await t.test('historical cookie, paid URL and pending restrictions', async () => {
    const previous = await session({ userId: user.id })
    const html = await (await get(page(paid.id), previous)).text()
    assert.ok(html.includes(download(paid.id)))
    assert.equal(await (await get(download(paid.id), previous)).text(), 'fixture')
    assert.equal((await get(download(pending.id), owner)).status, 404)
    assert.ok(!(await (await get(page(pending.id), owner)).text()).includes(download(pending.id)))
  })
  await t.test('cancelled historical purchases remain readable without a download', async () => {
    const cancelled = await legacy('PENDING')
    await db.$executeRaw`UPDATE digital_product_orders SET status = 'CANCELLED' WHERE id = ${cancelled.id}`
    const html = await (await get(page(cancelled.id), owner)).text()
    assert.ok(html.includes('CANCELLED'))
    assert.ok(!html.includes(download(cancelled.id)))
    assert.equal((await get(download(cancelled.id), owner)).status, 404)
  })
  await t.test('other customers cannot read either generation or download', async () => {
    const verify = await post('/api/store/checkout/verify', {
      razorpay_order_id: paid.razorpayOrderId, razorpay_payment_id: 'fixture', razorpay_signature: 'fixture',
    }, other)
    assert.equal(verify.status, 404)
    for (const id of [paid.id, cart.id]) {
      for (const suffix of ['', '?source=store', '?source=legacy']) {
        const res = await get(page(id) + suffix, other)
        assert.equal(res.status, 404)
      }
      assert.equal((await get(download(id), other)).status, 404)
    }
  })
  await t.test('anonymous, expired and wrong-role sessions denied', async () => {
    for (const token of ['', await session({ username: 'admin' }),
      await session({ userId: user.id, aud: 'admin' }), await session({ userId: user.id }, '0s')]) {
      assert.equal((await get(download(paid.id), token)).status, 401)
      assert.equal((await get(page(cart.id), token)).status, 307)
    }
    assert.equal((await get('/admin', owner.replace('user_session=', 'admin_session='))).status, 307)
  })
  await t.test('matching IDs require source selection without breaking paid URL', async () => {
    await db.storeOrder.create({ data: { id: paid.id, userId: user.id, subtotal: 10, total: 10,
      paymentMethod: 'RAZORPAY', items: { create: [line(digital, 'Second order')] } } })
    const read = async suffix => (await get(page(paid.id) + suffix, owner)).text()
    assert.ok((await read('')).includes('Choose your purchase'))
    assert.ok((await read('?source=store')).includes('Second order'))
    assert.ok((await read('?source=legacy')).includes(download(paid.id)))
    assert.equal((await get(download(paid.id), owner)).status, 200)
  })
})
