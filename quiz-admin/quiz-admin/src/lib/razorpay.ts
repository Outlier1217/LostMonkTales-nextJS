import { createHmac, timingSafeEqual } from 'node:crypto'

export function razorpayConfig() {
  const keyId = process.env.RAZORPAY_KEY_ID
  const keySecret = process.env.RAZORPAY_KEY_SECRET
  if (!keyId || !keySecret) throw new Error('Razorpay is not configured. Add RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET.')
  return { keyId, keySecret }
}

export function verifyRazorpaySignature(orderId: string, paymentId: string, signature: string, secret: string) {
  const expected = createHmac('sha256', secret).update(orderId + '|' + paymentId).digest()
  let received: Buffer
  try { received = Buffer.from(signature, 'hex') } catch { return false }
  return received.length === expected.length && timingSafeEqual(received, expected)
}

export function verifyRazorpayWebhook(rawBody: string, signature: string, secret: string) {
  const expected = createHmac('sha256', secret).update(rawBody).digest()
  let received: Buffer
  try { received = Buffer.from(signature, 'hex') } catch { return false }
  return received.length === expected.length && timingSafeEqual(received, expected)
}
