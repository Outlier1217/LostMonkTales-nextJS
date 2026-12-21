// Run node --test tests/store/products.mjs with a disposable Phase 2 database copy,
// a private temporary storage directory and a local production build on port 3043.
import { randomUUID } from 'node:crypto'
import { readFile, stat, readdir } from 'node:fs/promises'
import path from 'node:path'
import assert from 'node:assert/strict'
import test from 'node:test'
import { SignJWT } from 'jose'
import { PrismaClient } from '@prisma/client'
import sharp from 'sharp'

const url = new URL(process.env.DATABASE_URL)
assert.equal(url.host, '127.0.0.1:55443')
assert.equal(url.pathname, '/replay')
assert.equal(url.search, '')
assert.ok(process.env.AUTH_SECRET)
const root = process.env.LM_STORE_PRODUCT_STORAGE_DIR
assert.ok(root && !root.startsWith(path.resolve('public')))
const db = new PrismaClient()
const origin = 'http://127.0.0.1:3043'
const products = '/api/merchant/products'
const queue = '/api/admin/digital-products'
const catalog = '/api/store/products'
const get = (route, cookie = '') => fetch(origin + route, { headers: { cookie }, redirect: 'manual' })
async function session(userId) {
  const token = await new SignJWT(userId ? { userId } : { username: 'reviewer' })
    .setProtectedHeader({ alg: 'HS256' }).setAudience(userId ? 'customer' : 'admin')
    .setIssuedAt().setExpirationTime('1h').sign(new TextEncoder().encode(process.env.AUTH_SECRET))
  return (userId ? 'user_session=' : 'admin_session=') + token
}
async function merchant(status, businessType = 'BOTH') {
  const row = await db.merchant.create({ data: {
    user: { create: { passwordHash: randomUUID() } }, storeSlug: randomUUID(),
    storeName: 'Test studio', businessName: 'Studio', businessType, status,
  } })
  return { id: row.id, cookie: await session(row.userId) }
}

const fields = {
  title: 'Physical print', description: 'A limited edition printed illustration.',
  productType: 'PHYSICAL', category: 'DESIGN_ASSET', price: '180.50', discount: '10.25',
  stock: '3', weightGrams: '470', lengthMm: '500', widthMm: '330', heightMm: '5',
  deliveryMinDays: '2', deliveryMaxDays: '7', shippingCharge: '20', returnInfo: 'Return within seven days',
}
const physical = { ...fields, category: 'PHYSICAL_GOODS' }
const digital = { title: 'Digital edition', description: 'Electronic book in plain text.', productType: 'DIGITAL',
  category: 'EBOOK', price: '21.99', downloadInfo: 'Open with a text reader' }
function save(cookie, data, item, images = [], file) {
  const form = new FormData()
  for (const [key, value] of Object.entries(data)) form.set(key, value)
  if (item) {
    form.set('id', item.id)
    form.set('editVersion', item.editVersion)
  }
  for (const image of images) form.append('images', image)
  if (file) form.set('file', file)
  return fetch(origin + products, { method: item ? 'PATCH' : 'POST', headers: { cookie, origin }, body: form })
}
function review(cookie, item, status, rejectionReason) {
  return fetch(origin + queue + '/' + item.id, {
    method: 'PATCH', headers: { cookie, 'content-type': 'application/json' },
    body: JSON.stringify({ editVersion: item.editVersion, status, rejectionReason }),
  })
}
async function result(response) {
  const body = await response.json()
  assert.ok(response.ok, response.status + ' ' + body.error)
  assert.ok(!JSON.stringify(body).includes('storageKey'))
  return body.product
}
async function visible(item, expected) {
  const all = await (await get(catalog)).json()
  assert.equal(all.products.some(p => p.id === item.id), expected)
  assert.equal((await get(catalog + '/' + item.slug)).status, expected ? 200 : 404)
  assert.equal((await get('/store/products/' + item.slug)).status, expected ? 200 : 404)
}

test('product management', async t => {
  t.after(() => db.$disconnect())
  const owner = await merchant('APPROVED')
  const other = await merchant('APPROVED', 'PHYSICAL')
  const pending = await merchant('PENDING')
  const admin = await session()
  const images = await Promise.all(['red','green'].map(async background =>
    new File([await sharp({ create: { width: 20, height: 20, channels: 3, background } }).png().toBuffer()],
      background + '.png', { type: 'image/png' })))
  const file = new File(['Private paid content'], 'guide.txt', { type: 'text/plain' })

  await t.test('authenticated approved sellers and valid category required', async () => {
    assert.equal((await save('', physical)).status, 401)
    assert.equal((await save(pending.cookie, physical)).status, 403)
    assert.equal((await save(other.cookie, digital, null, [], file)).status, 403)
    assert.equal((await save(owner.cookie, fields)).status, 400)
    for (const change of [{ stock: '-1' }, { discount: '181' }, { deliveryMaxDays: '1' }, { weightGrams: '0' }])
      assert.equal((await save(owner.cookie, { ...physical, ...change })).status, 400)
  })
  const draft = await result(await save(owner.cookie, { ...physical, action: 'draft' }, null, images))
  await t.test('private two-image draft and ownership checks', async () => {
    assert.equal(draft.status, 'DRAFT')
    assert.equal(draft.images.length, 2)
    await visible(draft, false)
    for (const url of draft.images) {
      assert.equal((await get(url)).status, 404)
      assert.equal((await get(url, other.cookie)).status, 404)
      assert.equal((await get(url, owner.cookie)).headers.get('content-type'), 'image/webp')
      assert.equal((await get(url, admin)).status, 200)
    }
    assert.equal((await save(other.cookie, physical, draft)).status, 404)
    assert.equal((await review(admin, draft, 'APPROVED')).status, 409)
    assert.equal((await get(queue, owner.cookie)).status, 401)
    assert.ok(!(await (await get(products, other.cookie)).text()).includes(draft.id))
  })
  const submitted = await result(await save(owner.cookie, physical, draft))
  await t.test('pending review, stale review, unauthorized approval and required reason', async () => {
    assert.equal(submitted.status, 'PENDING_REVIEW')
    await visible(submitted, false)
    assert.equal((await save(owner.cookie, physical, submitted)).status, 409)
    assert.equal((await review(admin, draft, 'APPROVED')).status, 409)
    assert.equal((await review(owner.cookie, submitted, 'APPROVED')).status, 401)
    assert.equal((await review(admin, submitted, 'REJECTED')).status, 400)
  })
  const rejected = await result(await review(admin, submitted, 'REJECTED', 'Please correct title'))
  assert.equal(rejected.rejectionReason, 'Please correct title')
  await visible(rejected, false)
  const corrected = await result(await save(owner.cookie, { ...physical, title: 'Revised print' }, rejected))
  const approved = await result(await review(admin, corrected, 'APPROVED'))
  await t.test('resubmission and publication preserve gallery, selling price and listing data', async () => {
    await visible(approved, true)
    const item = await result(await get(catalog + '/' + approved.slug))
    assert.equal(item.price, '170.25')
    assert.equal(item.details.stock, 3)
    assert.equal(item.details.shippingCharge, '20')
    assert.equal(item.details.returnInfo, physical.returnInfo)
    assert.equal(item.details.images.length, 2)
    assert.equal((await get(item.details.images[1])).status, 200)
    assert.equal(item.title, 'Revised print')
  })
  const update = await result(await save(owner.cookie, { ...physical, title: 'Private update' }, approved, [images[1]]))
  await t.test('pending and rejected edits keep last approved listing intact', async () => {
    assert.equal((await get(update.images[0])).status, 404)
    await result(await review(admin, update, 'REJECTED', 'Incorrect edition name'))
    const live = await result(await get(catalog + '/' + approved.slug))
    assert.equal(live.title, 'Revised print')
    assert.equal(live.details.images.length, 2)
  })
  await t.test('invalid files, forged image content and partial upload cleanup', async () => {
    const before = await readdir(root)
    assert.equal((await save(owner.cookie, digital)).status, 400)
    assert.equal((await save(owner.cookie, digital, null, [], new File(['fake'], 'fake.pdf', { type: 'application/pdf' }))).status, 400)
    assert.equal((await save(owner.cookie, physical, null, [images[0], new File(['fake'], 'x.png', { type: 'image/png' })])).status, 400)
    assert.deepEqual(await readdir(root), before)
  })
  const book = await result(await save(owner.cookie, digital, null, [], file))
  await t.test('digital submission stores a private file and exposes only metadata', async () => {
    await visible(book, false)
    const stored = await db.productRevision.findFirstOrThrow({ where: { productId: book.id } })
    const location = path.join(root, stored.storageKey)
    assert.equal((await stat(location)).mode & 0o777, 0o600)
    assert.equal(await readFile(location, 'utf8'), 'Private paid content')
    assert.equal(book.originalFileName, 'guide.txt')
    assert.equal(book.fileSize, file.size)
    const reviews = await (await get(queue, admin)).text()
    assert.ok(reviews.includes('guide.txt') && !reviews.includes(stored.storageKey))
    const live = await result(await review(admin, book, 'APPROVED'))
    await visible(live, true)
    const publicItem = await result(await get(catalog + '/' + live.slug))
    assert.ok(!JSON.stringify(publicItem).includes(stored.storageKey))
    assert.equal(publicItem.details.downloadInfo, digital.downloadInfo)
    assert.equal((await save(owner.cookie, digital, live, [], file)).status, 409)
    assert.equal((await get('/api/store/download/' + live.id, owner.cookie)).status, 404)
    const edit = await result(await save(owner.cookie, { ...digital, price: '31' }, live))
    await result(await review(admin, edit, 'APPROVED'))
    assert.equal((await result(await get(catalog + '/' + live.slug))).price, '31')
  })
  await t.test('suspension hides live listings and images', async () => {
    await db.merchant.update({ where: { id: owner.id }, data: { status: 'SUSPENDED' } })
    await visible(approved, false)
    assert.equal((await get(approved.images[0])).status, 404)
    assert.equal((await get(products, owner.cookie)).status, 403)
  })
})
