import Script from 'next/script'
import Link from 'next/link'
import CartClient from './CartClient'

export const dynamic = 'force-dynamic'

export default function StoreCartPage() {
  return (
    <main className="lm-page checkout">
      <Script src="https://checkout.razorpay.com/v1/checkout.js" strategy="afterInteractive" />
      <div className="section-shell py-12 md:py-16">
        <Link href="/store" className="text-sm underline">← Continue shopping</Link>
        <div className="mt-6">
          <p className="lm-mono text-xs text-[#ca6706]">LM Store</p>
          <h1 className="lm-display mt-2 text-4xl text-[#171310] md:text-5xl">Your cart</h1>
          <p className="mt-3 text-sm text-[#71665d]">Review your products and complete your order securely through LM Store.</p>
        </div>
        <div className="mt-8"><CartClient /></div>
      </div>
    </main>
  )
}
