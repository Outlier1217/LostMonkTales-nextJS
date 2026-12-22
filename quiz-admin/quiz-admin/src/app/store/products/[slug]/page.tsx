import { DeliveryEstimate } from '@/components/DeliveryEstimate'
import Image from 'next/image'
import { publicDetails, publicListing, publicProduct } from '@/lib/store/catalog'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { prisma } from '@/lib/db'
import AddToCartButton from './AddToCartButton'

export const dynamic = 'force-dynamic'

export default async function StoreProductPage({ params }: { params: { slug: string } }) {
  const product = await prisma.digitalProduct.findFirst({
    where: {
      slug: params.slug,
      ...publicProduct,
    },
    select: {
      published: { select: publicDetails },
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
  const { details } = publicListing(product)

  return (
    <main className="lm-page">
      <div className="section-shell py-12 md:py-16">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Link href="/store" className="text-sm underline">← Back to LM Store</Link>
          <Link href="/store/cart" className="rounded-full border border-[#d7c3a1] px-4 py-2 text-sm font-semibold text-[#171310]">View cart</Link>
        </div>
        <div className="mx-auto mt-8 grid max-w-6xl items-start gap-7 md:grid-cols-2 lg:gap-14">
          <div>
          {product.coverImageUrl
            ? <img src={product.coverImageUrl} alt={product.title} className="max-h-[65vh] w-full rounded-3xl bg-[#f1e5d2] object-contain" />
            : <div className="flex aspect-square max-h-[50vh] items-center justify-center rounded-3xl bg-[#f1e5d2] text-6xl text-[#a65a12]">✦</div>}
          {details && details.images.length > 1 && <div className="mt-4 grid grid-cols-2 gap-3">
            {details.images.slice(1).map((src, i) => <a key={src} href={src} target="_blank" rel="noreferrer">
              <Image src={src} width={400} height={400} unoptimized alt={product.title + ' · ' + (i + 2)} className="w-full rounded-xl" />
            </a>)}
          </div>}
          </div>
          <div>
            <p className="lm-mono text-[#a65a12]">{product.productType} · {product.category.replaceAll('_', ' ')}</p>
            <h1 className="lm-display mt-3 text-4xl text-[#171310]">{product.title}</h1>
            <p className="mt-3 text-sm text-[#71665d]">Sold by {product.merchant.storeName} · Checkout by LM Store</p>
            <p className="mt-6 whitespace-pre-wrap text-base leading-8 text-[#5f564f]">{product.description}</p>
            {product.productType === 'PHYSICAL' && (
              <div className="mt-5 rounded-2xl border border-[#eadbc0] bg-white/70 p-4 text-sm text-[#5f564f]">
                {details && <div className="mb-3 space-y-1">
                  <p>Stock · {details.stock ?? "Not listed"}</p>
                  {details.weightGrams != null && <p>Weight · {details.weightGrams} g</p>}
                  {details.lengthMm != null && details.widthMm != null && details.heightMm != null &&
                    <p>Dimensions · {details.lengthMm} × {details.widthMm} × {details.heightMm} mm</p>}
                  <p>Listed shipping · {details.shippingCharge ? "₹" + details.shippingCharge.toFixed(2) : "Not listed"}</p>
                  {details.returnInfo && <p className="whitespace-pre-line">Returns · {details.returnInfo}</p>}
                </div>}
                <p><strong>Estimated delivery:</strong> <DeliveryEstimate deliveryMinDays={product.deliveryMinDays} deliveryMaxDays={product.deliveryMaxDays} /></p>
                <p className="mt-1"><strong>Cash on Delivery:</strong> {product.codAvailable ? 'Available when the complete cart is COD-eligible' : 'Not available'}</p>
              </div>
            )}
            {product.productType === 'DIGITAL' && <p className="mt-5 text-sm text-[#5f564f]">Digital download becomes available after payment verification.</p>}
            {details && product.productType === 'DIGITAL' && <div className="mt-3 whitespace-pre-line break-words text-sm">
              <p>{[details.extension?.toUpperCase(), details.fileSize != null && details.fileSize.toLocaleString() + ' bytes'].filter(Boolean).join(' · ')}</p>
              <p>{details.downloadInfo}</p>
            </div>}
            {details?.discount.gt(0) && <p className="mt-5"><s>₹{details.listPrice.toFixed(2)}</s> · Save ₹{details.discount.toFixed(2)}</p>}
            <p className="mt-8 text-3xl font-semibold text-[#171310]">₹{Number(product.price).toFixed(2)} <span className="text-sm">{product.currency}</span></p>
            <div className="mt-6">{details?.stock === 0 ? <p>Out of stock</p> : <AddToCartButton productId={product.id} />}</div>
            <p className="mt-3 text-xs text-[#8a7b6d]">All purchases and payments are handled by LM Store. Direct seller checkout and public seller contact details are not available.</p>
          </div>
        </div>
      </div>
    </main>
  )
}
