'use client'

import { useState } from 'react'
import { addStoreCartItem } from '@/lib/store-cart'

export default function AddToCartButton({ productId }: { productId: string }) {
  const [added, setAdded] = useState(false)
  function add() {
    addStoreCartItem(productId)
    setAdded(true)
    window.setTimeout(() => setAdded(false), 1800)
  }
  return (
    <button type="button" onClick={add} className="rounded-full bg-[#171310] px-7 py-3 font-semibold text-white transition hover:bg-[#3a2d23]">
      {added ? 'Added to cart ✓' : 'Add to cart'}
    </button>
  )
}
