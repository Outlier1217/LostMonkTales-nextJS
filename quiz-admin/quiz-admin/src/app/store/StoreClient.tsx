'use client'

import { useState } from 'react'
import Link from 'next/link'
import ArtCard from './ArtCard'
import { Search } from 'lucide-react'

interface Category { id: string; name: string }
interface Artwork {
  id: string; title: string; description: string | null
  price: number; contact: string; images: unknown
  category: Category; isPublished: boolean
}
type MerchantStatus = 'PENDING' | 'APPROVED' | 'REJECTED' | 'SUSPENDED'

export default function StoreClient({
  artworks, categories, merchantStatus, hasProducts,
}: {
  artworks: Artwork[]
  categories: Category[]
  merchantStatus: MerchantStatus | null
  hasProducts: boolean
}) {
  const [active, setActive] = useState<string>('all')
  const [query, setQuery] = useState('')

  const filtered = active === 'all'
    ? artworks
    : artworks.filter(a => a.category.id === active)
  const searched = query.trim()
    ? filtered.filter(art => `${art.title} ${art.description || ''} ${art.category.name}`.toLowerCase().includes(query.trim().toLowerCase()))
    : filtered

  const merchantAction = (() => {
    if (merchantStatus === 'PENDING') {
      return { label: 'Pending Approval', href: '/merchant/register', description: 'Your merchant application is under review. You can check its status here.' }
    }
    if (merchantStatus === 'APPROVED' && hasProducts) {
      return { label: 'Merchant Dashboard', href: '/merchant/dashboard', description: 'Manage your store, products and orders from your dashboard.' }
    }
    if (merchantStatus === 'APPROVED') {
      return { label: 'Add Your Store', href: '/merchant/products', description: 'Your application is approved. Add your first product to open your merchant dashboard.' }
    }
    if (merchantStatus === 'REJECTED') {
      return { label: 'Review Application', href: '/merchant/register', description: 'Your application needs an update. Review the feedback and resubmit it.' }
    }
    if (merchantStatus === 'SUSPENDED') {
      return { label: 'Merchant Account Paused', href: '/merchant/register', description: 'Your store access is paused. Contact LM Store support for help.' }
    }
    return { label: 'Become a Merchant', href: '/merchant/register', description: 'Open your own merchant store on LM Store. Apply for approval and reach customers with your products.' }
  })()

  return (
    <main className="lm-page">
      {/* Header */}
      <div className="section-shell py-16 md:py-20">
        <div className="mb-10 flex flex-wrap items-end justify-between gap-5">
          <div>
            <p className="lm-mono mb-3 text-[0.68rem] text-[#ca6706]">The collection</p>
            <h1 className="lm-display text-4xl text-[#171310] md:text-6xl">Art Store</h1>
            <p className="mt-4 max-w-xl text-base leading-7 text-[#5f564f]">Original artworks selected with care. Open a piece to explore every image and share it with someone.</p>
          </div>
          <Link href="/art-portraits" className="text-sm font-medium text-[#171310] underline-offset-4 hover:text-[#ca6706] hover:underline">Browse portraits →</Link>
        </div>

        <div className="mb-10 rounded-[1.75rem] border border-[#e5cda9] bg-[#f1e5d2] p-6 md:flex md:items-center md:justify-between md:gap-8 md:p-8">
          <div className="max-w-2xl">
            <p className="lm-mono text-[0.65rem] uppercase tracking-[0.16em] text-[#a65a12]">For digital creators</p>
            <h2 className="lm-display mt-2 text-3xl text-[#171310] md:text-4xl">Have something valuable to share?</h2>
            <p className="mt-3 text-sm leading-6 text-[#5f564f]">{merchantAction.description}</p>
          </div>
          <Link href={merchantAction.href} className="mt-5 inline-flex shrink-0 items-center justify-center rounded-full bg-[#171310] px-6 py-3 text-sm font-semibold text-[#f7f2eb] transition hover:bg-[#3a2d23] md:mt-0">
            {merchantAction.label} <span className="ml-2">→</span>
          </Link>
        </div>

        {/* Category Filter */}
        <div className="mb-8 flex flex-wrap gap-2">
          <button
            onClick={() => setActive('all')}
            className={`rounded-full px-4 py-2 text-sm font-medium transition-colors
              ${active === 'all'
                ? 'bg-[#171310] text-[#f7f2eb]'
                : 'border border-[#c7b7a5] text-[#5f564f] hover:border-[#f2801c]'}`}
          >
            All ({artworks.length})
          </button>
          {categories.map(cat => {
            const count = artworks.filter(a => a.category.id === cat.id).length
            if (count === 0) return null
            return (
              <button
                key={cat.id}
                onClick={() => setActive(cat.id)}
                className={`rounded-full px-4 py-2 text-sm font-medium transition-colors
                  ${active === cat.id
                    ? 'bg-[#171310] text-[#f7f2eb]'
                    : 'border border-[#c7b7a5] text-[#5f564f] hover:border-[#f2801c]'}`}
              >
                {cat.name} ({count})
              </button>
            )
          })}
        </div>
        <label className="relative mb-8 block w-full max-w-xl">
          <Search className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-[#8a7b6d]" />
          <input type="search" value={query} onChange={event => setQuery(event.target.value)} placeholder="Search store by title, category, or keyword" aria-label="Search store" className="w-full rounded-full border border-[#d7c3a1] bg-white/60 py-3 pl-11 pr-4 text-sm outline-none transition focus:border-[#f2801c]" />
        </label>

        {/* Grid */}
        {searched.length === 0 ? (
          <div className="rounded-[2rem] border border-[#eadbc0] bg-white/60 py-20 text-center text-[#5f564f]">
            <p>No artworks in this category yet</p>
          </div>
        ) : (
          <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {searched.map(art => (
              <ArtCard key={art.id} art={art} />
            ))}
          </div>
        )}
      </div>
    </main>
  )
}
