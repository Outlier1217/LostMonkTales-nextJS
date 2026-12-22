// Load ONLY in the local Next test process. No Razorpay request leaves the process.
const assert = require('node:assert/strict')
const db = new URL(process.env.DATABASE_URL)
assert.equal(db.host, '127.0.0.1:55445')
assert.equal(db.pathname, '/replay')
assert.ok(process.env.RAZORPAY_KEY_ID?.startsWith('rzp_test_fixture'))
const original = global.fetch
const refunds = new Map()
const orders = new Map()
global.fetch = async function(input, init) {
  const url = new URL(input instanceof Request ? input.url : input)
  if (url.hostname !== 'api.razorpay.com') return original(input, init)
  const expected = Buffer.from(process.env.RAZORPAY_KEY_ID + ':' + process.env.RAZORPAY_KEY_SECRET).toString('base64')
  if (new Headers(init?.headers).get('Authorization') !== 'Basic ' + expected)
    return new Response(null, { status: 401 })
  if (url.pathname === '/v1/orders' && init.method === 'POST') {
    const { receipt, amount, currency } = JSON.parse(init.body)
    if (orders.has(receipt)) return new Response(null, { status: 409 })
    const order = { id: 'order_' + receipt, amount, currency, receipt, status: 'created' }
    orders.set(receipt, order)
    return Response.json(order)
  }
  if (url.pathname.endsWith('/refund') && init.method === 'POST') {
    const { amount, receipt } = JSON.parse(init.body)
    assert.equal(new Headers(init.headers).get('X-Refund-Idempotency'), receipt)
    const id = 'rfnd_' + receipt
    if (refunds.has(id)) return new Response(null, { status: 409 })
    const refund = { id, receipt, payment_id: url.pathname.split('/')[3], currency: 'INR', amount,
      status: amount === 111 ? 'failed' : amount === 500 ? 'pending' : 'processed' }
    refunds.set(id, refund)
    return Response.json(amount === 222 ? { ...refund, amount: 999 } : refund)
  }
  if (url.pathname.startsWith('/v1/refunds/')) {
    const refund = refunds.get(url.pathname.split('/').pop())
    return Response.json(refund ? { ...refund, status: 'processed' } : {})
  }
  const id = url.pathname.split('/').pop()
  const match = /^pay_(ok|pending|failed|wrong|foreign)(.+)$/.exec(id)
  const order = match && orders.get(match[2])
  if (!order) return new Response(null, { status: 404 })
  const state = match[1] === 'pending' ? 'authorized' : match[1] === 'failed' ? 'failed' : 'captured'
  return Response.json({ id, order_id: match[1] === 'foreign' ? 'order_other' : order.id,
    currency: order.currency, amount: order.amount + Number(match[1] === 'wrong'),
    status: state, captured: state === 'captured' })
}
