// Run against a disposable Phase 0 replay copy after migrating. Start Next on
// 127.0.0.1:3042 with the same isolated DATABASE_URL and test AUTH_SECRET.
import { randomUUID } from 'node:crypto'
import assert from 'node:assert/strict'
import test from 'node:test'
import { SignJWT } from 'jose'
import { PrismaClient } from '@prisma/client'

const url = new URL(process.env.DATABASE_URL)
assert.equal(url.host, '127.0.0.1:55442')
assert.equal(url.pathname, '/replay')
assert.equal(url.search, '')
assert.ok(process.env.AUTH_SECRET)
const db = new PrismaClient()
const base = 'http://127.0.0.1:3042'
const application = '/api/merchant/application'
const dashboard = '/merchant/dashboard'
const adminPath = '/api/admin/merchants'
const request = (path, cookie, method = 'GET', body) => fetch(base + path, {
  method, redirect: 'manual', headers: { cookie, 'Content-Type': 'application/json' },
  body: JSON.stringify(body),
})
async function session(role, claims) {
  const token = await new SignJWT(claims).setProtectedHeader({ alg: 'HS256' })
    .setAudience(role).setIssuedAt().setExpirationTime('10m')
    .sign(new TextEncoder().encode(process.env.AUTH_SECRET))
  return (role === 'admin' ? 'admin_session=' : 'user_session=') + token
}
const form = {
  storeName: 'The copper press', businessName: 'Copper editions', businessType: 'BOTH',
  description: 'Prints and illustrated books', ownerName: 'Sample Owner', legalStructure: 'Individual',
  supportEmail: 'contact@example.test', supportPhone: '+91 1234567890',
  businessAddress: 'Sample street, Delhi 110001, India', verificationType: 'Public profile',
  verificationRef: 'https://example.test/studio', acceptTerms: true,
}

test('merchant management', async t => {
  t.after(() => db.$disconnect())
  const customer = () => db.user.create({ data: { passwordHash: randomUUID() } })
  const owner = await customer()
  const buyer = await customer()
  const seller = await session('customer', { userId: owner.id })
  const other = await session('customer', { userId: buyer.id })
  const admin = await session('admin', { username: 'local-reviewer' })
  const mine = async () => (await (await request(application, seller)).json()).merchant

  await t.test('authentication, verification, contact and terms required', async () => {
    assert.equal((await request(application, '', 'POST', form)).status, 401)
    assert.equal((await request(dashboard, seller)).status, 307)
    for (const change of [{ acceptTerms: false }, { ownerName: '' }, { businessAddress: '' },
      { supportPhone: 'foo' }, { verificationRef: 'javascript:void(0)' }, { supportEmail: 'x' }]) {
      assert.equal((await request(application, seller, 'POST', { ...form, ...change })).status, 400)
    }
  })
  await t.test('one pending application per owner even under concurrent requests', async () => {
    const apply = () => request(application, seller, 'POST', {
      ...form, status: 'APPROVED', userId: buyer.id, commissionRate: 0,
    })
    const results = await Promise.all([apply(), apply()])
    assert.deepEqual(results.map(r => r.status).sort(), [201, 409])
    const merchant = await mine()
    assert.equal(merchant.status, 'PENDING')
    assert.equal(merchant.commissionRate, null)
    assert.equal(merchant.applications.length, 1)
    assert.equal((await request(dashboard, seller)).status, 307)
    assert.equal((await request('/api/merchant/products', seller)).status, 403)
    assert.ok((await (await request('/merchant/register', seller)).text()).includes('in review'))
  })
  const first = await mine()
  const review = (body, actor = admin) => request(adminPath + '/' + first.id, actor, 'PATCH', body)
  await t.test('application isolation and admin-only review', async () => {
    assert.equal((await (await request(application + '?id=' + first.id, other)).json()).merchant, null)
    assert.equal((await request(adminPath, seller)).status, 401)
    assert.equal((await review({ status: 'APPROVED', reviewVersion: 0 }, seller)).status, 401)
    const all = await (await request(adminPath, admin)).json()
    const row = all.merchants.find(m => m.id === first.id)
    assert.equal(row.applications[0].verificationRef, form.verificationRef)
    assert.ok((await (await request('/admin/merchants', admin)).text()).includes(form.ownerName))
  })
  await t.test('rejection, reason, resubmission and stale decision protection', async () => {
    assert.equal((await review({ status: 'REJECTED', reviewVersion: 0 })).status, 400)
    const rejectionReason = 'Please update the business address'
    assert.equal((await review({ status: 'REJECTED', rejectionReason, reviewVersion: 0 })).status, 200)
    assert.equal((await request(dashboard, seller)).status, 307)
    const change = { ...form, businessAddress: 'Revised street, Delhi 110001', reviewVersion: 1 }
    assert.equal((await request(application, other, 'PATCH', change)).status, 409)
    assert.equal((await request(application, seller, 'PATCH', change)).status, 200)
    assert.equal((await request(application, seller, 'PATCH', change)).status, 409)
    assert.equal((await review({ status: 'APPROVED', reviewVersion: 0 })).status, 409)
    const current = await mine()
    assert.equal(current.id, first.id)
    assert.equal(current.storeSlug, first.storeSlug)
    assert.equal(current.status, 'PENDING')
    assert.equal(current.applications[1].businessAddress, form.businessAddress)
    assert.equal(current.applications[1].reviews[0].reason, rejectionReason)
    assert.equal(current.applications[0].businessAddress, change.businessAddress)
  })
  await t.test('concurrent approvals record one decision and allow dashboard access', async () => {
    const approve = () => review({ status: 'APPROVED', reviewVersion: 2 })
    const responses = await Promise.all([approve(), approve()])
    assert.deepEqual(responses.map(r => r.status).sort(), [200, 409])
    assert.equal((await mine()).applications[0].reviews.length, 1)
    assert.equal((await request(dashboard, seller)).status, 200)
    assert.equal((await request(dashboard + '?merchantId=' + first.id, other)).status, 307)
    assert.equal((await review({ reviewVersion: 3, commissionRate: '4.75' })).status, 200)
    assert.equal((await mine()).applications[0].reviews.length, 1)
  })
  await t.test('mixed seller totals exclude other lines and unpaid sales', async () => {
    const foreign = await db.merchant.create({ data: {
      storeName: 'Private studio', businessName: 'Private studio', storeSlug: randomUUID(),
      userId: buyer.id, status: 'APPROVED',
    } })
    const product = (merchantId, title, status) => db.digitalProduct.create({ data: {
      merchantId, title, status, slug: randomUUID(), category: 'EBOOK', price: 10, description: title,
    } })
    const a = await product(first.id, 'Copper one', 'APPROVED')
    const b = await product(first.id, 'Copper two', 'PENDING_REVIEW')
    const c = await product(foreign.id, 'Hidden item', 'APPROVED')
    const line = p => ({ merchantId: p.merchantId, productId: p.id, category: p.category,
      productType: p.productType, title: p.title, unitPrice: 10, lineTotal: 10 })
    await db.storeOrder.create({ data: { userId: buyer.id, subtotal: 30, total: 30, status: 'CONFIRMED',
      paymentMethod: 'RAZORPAY', paymentStatus: 'PAID', items: { create: [a,b,c].map(line) } } })
    await db.storeOrder.create({ data: { userId: buyer.id, subtotal: 10, total: 10, status: 'CONFIRMED',
      paymentMethod: 'COD', paymentStatus: 'COD_PENDING', items: { create: { ...line(a), productType: 'PHYSICAL' } } } })
    await db.digitalProductOrder.create({ data: { userId: buyer.id, amount: 17, merchantId: first.id,
      productId: a.id, razorpayOrderId: randomUUID(), status: 'PAID' } })
    const html = (await (await request(dashboard, seller)).text()).replace(/<!-- -->/g, '')
    assert.ok(html.includes('INR 37.00'))
    assert.ok(html.includes('2 paid of 3 orders'))
    assert.ok(!html.includes('Hidden item'))
    assert.ok(html.includes('Revised street'))
    const foreignPage = await (await request(dashboard + '?merchantId=' + first.id, other)).text()
    assert.ok(foreignPage.includes('Private studio'))
    assert.ok(!foreignPage.includes('Revised street'))
  })
  await t.test('suspend, revoke and reinstate', async () => {
    assert.equal((await review({ reviewVersion: 4, status: 'SUSPENDED' })).status, 200)
    assert.equal((await request(dashboard, seller)).status, 307)
    assert.equal((await request('/merchant/products', seller)).status, 307)
    assert.equal((await request('/api/merchant/products', seller)).status, 403)
    assert.equal((await review({ reviewVersion: 5, status: 'APPROVED' })).status, 200)
    assert.equal((await request(dashboard, seller)).status, 200)
    assert.equal((await mine()).applications[0].reviews.length, 3)
  })
})
