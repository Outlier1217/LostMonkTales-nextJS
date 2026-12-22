import { createHmac, timingSafeEqual } from 'node:crypto'
import { CheckoutError } from './store/checkout'

export function razorpayConfig() {
  const keyId = process.env.RAZORPAY_KEY_ID
  const keySecret = process.env.RAZORPAY_KEY_SECRET
  if (!keyId?.startsWith('rzp_test_') || !keySecret || !process.env.RAZORPAY_WEBHOOK_SECRET)
    throw new CheckoutError('Online payment is unavailable.', 503)
  return { keyId, keySecret }
}

export async function razorpayRequest(endpoint: string, body?: Record<string, unknown>, refundKey?: string): Promise<unknown> {
  const { keyId, keySecret } = razorpayConfig()
  try {
    const res = await fetch('https://api.razorpay.com/v1/' + endpoint, {
      method: body ? 'POST' : 'GET',
      headers: {
        ...(refundKey ? { "X-Refund-Idempotency": refundKey } : {}),
        Authorization: 'Basic ' + Buffer.from(keyId + ':' + keySecret).toString('base64'),
        'Content-Type': 'application/json',
      },
      body: body ? JSON.stringify(body) : undefined,
      cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(12000),
    })
    if (res.ok) return await res.json()
  } catch { /* Never log upstream errors or credentials. */ }
  throw new CheckoutError('Payment service unavailable. Check your order before retrying.', 502)
}

function valid(data: string | Uint8Array, signature: string, secret: string) {
  if (!/^[a-f0-9]{64}$/i.test(signature)) return false
  return timingSafeEqual(createHmac('sha256', secret).update(data).digest(), Buffer.from(signature, 'hex'))
}

export function verifyRazorpaySignature(orderId: string, paymentId: string, signature: string, secret: string) {
  return valid(orderId + '|' + paymentId, signature, secret)
}

export function verifyRazorpayWebhook(rawBody: Uint8Array, signature: string, secret: string) {
  return valid(rawBody, signature, secret)
}
