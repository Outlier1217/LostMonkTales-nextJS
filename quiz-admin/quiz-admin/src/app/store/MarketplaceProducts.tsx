'use client'

import { DeliveryEstimate } from '@/components/DeliveryEstimate'
import Link from 'next/link'
import { useEffect, useMemo, useState } from 'react'

type Product = {
  id: string
  title: string
  slug: string
  description: string
  category: string
  price: string | number
  currency: string
  coverImageUrl: string | null
  productType: 'DIGITAL' | 'PHYSICAL'
  deliveryMinDays: number | null
  deliveryMaxDays: number | null
  codAvailable: boolean
  merchant: { storeName: string; storeSlug: string }
}

export default function MarketplaceProducts() {
  const [loading, setLoading] = useState(true)
  const [products, setProducts] = useState<Product[]>([])
  const [query, setQuery] = useState('')
  const [category, setCategory] = useState('ALL')
  const [type, setType] = useState('ALL')
  const [error, setError] = useState('')

  useEffect(() => {
    fetch('/api/store/products', { cache: 'no-store' })
      .then(async response => {
        const data = await response.json()
        if (!response.ok) throw new Error(data.error || 'Unable to load products')
        setProducts(data.products || [])
      })
      .catch(problem => setError(problem instanceof Error ? problem.message : 'Unable to load products.'))
      .finally(() => setLoading(false))
  }, [])

  const categories = Array.from(new Set(products.map(product => product.category)))
  const visible = useMemo(() => products.filter(product =>
    (category === 'ALL' || product.category === category) &&
    (type === 'ALL' || product.productType === type) &&
    (!query.trim() || [product.title, product.description, product.category, product.merchant.storeName]
      .join(' ').toLowerCase().includes(query.trim().toLowerCase()))
  ), [products, category, type, query])

  return (
    <section className="mt-10">
      <div className="mb-6 flex flex-col gap-4 lg:flex-row">
        <input aria-label="Search marketplace products" value={query} onChange={event => setQuery(event.target.value)} placeholder="Search products..."
          className="w-full rounded-full border border-[#d7c3a1] bg-white/70 px-5 py-3 text-sm lg:max-w-md" />
        <select aria-label="Product type" value={type} onChange={event => setType(event.target.value)} className="rounded-full border border-[#d7c3a1] bg-white/70 px-5 py-3 text-sm">
          <option value="ALL">All product types</option>
          <option value="DIGITAL">Digital products</option>
          <option value="PHYSICAL">Physical products</option>
        </select>
        <select aria-label="Product category" value={category} onChange={event => setCategory(event.target.value)} className="rounded-full border border-[#d7c3a1] bg-white/70 px-5 py-3 text-sm">
          <option value="ALL">All categories</option>
          {categories.map(value => <option key={value} value={value}>{value.replaceAll('_', ' ')}</option>)}
        </select>
        <Link href="/store/cart" className="inline-flex items-center justify-center rounded-full bg-[#171310] px-5 py-3 text-sm font-semibold text-white">View cart</Link>
      </div>
      {loading && <p role="status" className="py-10 text-center">Loading products…</p>}
      {error && <p role="alert" className="rounded-xl bg-red-50 p-4 text-sm text-red-700">{error}</p>}
      {!loading && !error && products.length === 0 && (
        <div className="rounded-3xl border border-[#eadbc0] bg-white/60 py-16 text-center text-[#5f564f]">No approved products are available yet.</div>
      )}
      {visible.length > 0 && (
        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {visible.map(product => (
            <article key={product.id} className="flex flex-col overflow-hidden rounded-3xl border border-[#eadbc0] bg-white/80">
              {product.coverImageUrl
                ? <img src={product.coverImageUrl} alt="" className="h-44 w-full object-cover" />
                : <div className="flex h-44 items-center justify-center bg-[#f1e5d2] text-4xl text-[#a65a12]">✦</div>}
              <div className="flex flex-1 flex-col p-5">
                <div className="flex flex-wrap gap-2">
                  <span className="rounded-full bg-[#f1e5d2] px-2.5 py-1 text-[0.65rem] font-semibold uppercase tracking-wide text-[#79501f]">{product.productType}</span>
                  <span className="text-xs uppercase tracking-wider text-[#a65a12]">{product.category.replaceAll('_', ' ')}</span>
                </div>
                <h2 className="mt-2 text-xl font-semibold text-[#171310]">{product.title}</h2>
                <p className="mt-2 line-clamp-3 text-sm leading-6 text-[#71665d]">{product.description}</p>
                {product.productType === 'PHYSICAL' && (
                  <p className="mt-3 text-xs text-[#71665d]">
                    Delivery <DeliveryEstimate deliveryMinDays={product.deliveryMinDays} deliveryMaxDays={product.deliveryMaxDays} /> · COD {product.codAvailable ? 'available' : 'not available'}
                  </p>
                )}
                {product.productType === 'DIGITAL' && <p className="mt-3 text-xs text-[#71665d]">Digital download after payment verification</p>}
                <p className="mt-4 text-xs text-[#8a7b6d]">By {product.merchant.storeName}</p>
                <div className="mt-auto flex flex-wrap items-center justify-between gap-2 pt-5">
                  <strong className="text-lg text-[#171310]">₹{Number(product.price).toFixed(2)}</strong>
                  <Link href={'/store/products/' + product.slug} className="rounded-full bg-[#171310] px-5 py-2.5 text-sm font-semibold text-white">View product</Link>
                </div>
              </div>
            </article>
          ))}
        </div>
      )}
      {products.length > 0 && visible.length === 0 && !error && <p className="py-12 text-center text-sm text-[#71665d]">No products match your search.</p>}
    </section>
  )
}
