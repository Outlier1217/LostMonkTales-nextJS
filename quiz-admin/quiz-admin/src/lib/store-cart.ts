export type StoreCartEntry = { productId: string; quantity: number }
const STORAGE_KEY = 'lm-store-cart'
const EVENT_NAME = 'lm-store-cart-updated'

export function readStoreCart(): StoreCartEntry[] {
  if (typeof window === 'undefined') return []
  try {
    const value: unknown = JSON.parse(window.localStorage.getItem(STORAGE_KEY) || '[]')
    if (!Array.isArray(value)) return []
    return value.filter((entry): entry is StoreCartEntry =>
      !!entry && typeof entry.productId === 'string' &&
      Number.isInteger(entry.quantity) && entry.quantity > 0 && entry.quantity <= 10
    )
  } catch {
    return []
  }
}

export function writeStoreCart(items: StoreCartEntry[]) {
  if (typeof window === 'undefined') return
  window.localStorage.setItem(STORAGE_KEY, JSON.stringify(items))
  window.dispatchEvent(new Event(EVENT_NAME))
}

export function addStoreCartItem(productId: string, quantity = 1) {
  const items = readStoreCart()
  const current = items.find(item => item.productId === productId)
  if (current) current.quantity = Math.min(10, current.quantity + quantity)
  else items.push({ productId, quantity: Math.min(10, Math.max(1, quantity)) })
  writeStoreCart(items)
}

export function subscribeStoreCart(callback: () => void) {
  if (typeof window === 'undefined') return () => undefined
  window.addEventListener(EVENT_NAME, callback)
  window.addEventListener('storage', callback)
  return () => {
    window.removeEventListener(EVENT_NAME, callback)
    window.removeEventListener('storage', callback)
  }
}
