import Link from 'next/link'
import { notFound } from 'next/navigation'
import { prisma } from '@/lib/db'
import AddToCartButton from './AddToCartButton'

export const dynamic = 'force-dynamic'

export default async function StoreProductPage({ params }: { params: { slug: string } }) {
  const product = await prisma.digitalProduct.findFirst({
    where: {
      slug: params.slug,
      status: 'APPROVED',
      salesChannel: { in: ['CHECKOUT', 'BOTH'] },
      merchant: { status: 'APPROVED' },
    },
    select: {
      id: true,
      title: true,
      description: true,
      category: true,
      price: true,
      currency: true,
      coverImageUrl: true,
      productType: true,
      deliveryMinDays: true,
      deliveryMaxDays: true,
      codAvailable: true,
      merchant: { select: { storeName: true } },
    },
  })
  if (!product) notFound()

  return (
    <main className="lm-page">
      <div className="section-shell py-12 md:py-16">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Link href="/store" className="text-sm underline">← Back to LM Store</Link>
          <Link href="/store/cart" className="rounded-full border border-[#d7c3a1] px-4 py-2 text-sm font-semibold text-[#171310]">View cart</Link>
        </div>
        <div className="mx-auto mt-8 grid max-w-5xl gap-10 md:grid-cols-2">
          {product.coverImageUrl
            ? <img src={product.coverImageUrl} alt={product.title} className="w-full rounded-3xl object-cover" />
            : <div className="flex min-h-72 items-center justify-center rounded-3xl bg-[#f1e5d2] text-6xl text-[#a65a12]">✦</div>}
          <div>
            <p className="text-xs uppercase tracking-widest text-[#a65a12]">{product.productType} · {product.category.replaceAll('_', ' ')}</p>
            <h1 className="lm-display mt-3 text-4xl text-[#171310]">{product.title}</h1>
            <p className="mt-3 text-sm text-[#71665d]">Sold by {product.merchant.storeName} · Checkout by LM Store</p>
            <p className="mt-6 whitespace-pre-wrap text-base leading-8 text-[#5f564f]">{product.description}</p>
            {product.productType === 'PHYSICAL' && (
              <div className="mt-5 rounded-2xl border border-[#eadbc0] bg-white/70 p-4 text-sm text-[#5f564f]">
                <p><strong>Estimated delivery:</strong> {product.deliveryMinDays}–{product.deliveryMaxDays} days</p>
                <p className="mt-1"><strong>Cash on Delivery:</strong> {product.codAvailable ? 'Available when the complete cart is COD-eligible' : 'Not available'}</p>
              </div>
            )}
            {product.productType === 'DIGITAL' && <p className="mt-5 text-sm text-[#5f564f]">Digital download becomes available after payment verification.</p>}
            <p className="mt-8 text-3xl font-semibold text-[#171310]">₹{Number(product.price).toFixed(2)} <span className="text-sm">{product.currency}</span></p>
            <div className="mt-6"><AddToCartButton productId={product.id} /></div>
            <p className="mt-3 text-xs text-[#8a7b6d]">All purchases and payments are handled by LM Store. Direct seller checkout and public seller contact details are not available.</p>
          </div>
        </div>
      </div>
    </main>
  )
}
