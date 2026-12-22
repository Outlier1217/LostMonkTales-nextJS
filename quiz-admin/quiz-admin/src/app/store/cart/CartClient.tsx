'use client'
import { DeliveryEstimate } from '@/components/DeliveryEstimate'
import Link from 'next/link'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { readStoreCart, subscribeStoreCart, writeStoreCart, type StoreCartEntry } from '@/lib/store-cart'

declare global { interface Window { Razorpay?: new (options: Record<string, unknown>) => { open: () => void } } }

type Product = {
  id: string; title: string; slug: string; category: string; price: number | string
  currency: string; coverImageUrl: string | null; productType: 'DIGITAL' | 'PHYSICAL'
  deliveryMinDays: number | null; deliveryMaxDays: number | null; codAvailable: boolean
  merchant: { storeName: string }
}
type Quote = {
  subtotal: string; discount: string; shippingFee: string; total: string; quoteId: string
  lines: { productId: string; lineTotal: string }[]
}

const retryKey = 'lm-checkout-request'
type Address = {
  recipientName: string; recipientEmail: string; recipientPhone: string
  addressLine1: string; addressLine2: string; city: string; state: string
  postalCode: string; country: string; deliveryNotes: string
}
const blankAddress: Address = {
  recipientName:'', recipientEmail:'', recipientPhone:'', addressLine1:'', addressLine2:'',
  city:'', state:'', postalCode:'', country:'India', deliveryNotes:'',
}

export default function CartClient() {
  const [cart,setCart]=useState<StoreCartEntry[]>([])
  const [products,setProducts]=useState<Product[]>([])
  const [loading,setLoading]=useState(true)
  const [busy,setBusy]=useState(false)
  const [method,setMethod]=useState<'RAZORPAY'|'COD'>('RAZORPAY')
  const [address,setAddress]=useState<Address>(blankAddress)
  const [message,setMessage]=useState('')

  const load=useCallback(async()=>{
    setCart(readStoreCart())
    try {
      const response=await fetch('/api/store/products',{cache:'no-store'})
      const data=await response.json()
      if(!response.ok) throw new Error(data.error||'Unable to load store products.')
      setProducts(data.products||[])
    } catch(error) { setMessage(error instanceof Error?error.message:'Unable to load cart.') }
    finally { setLoading(false) }
  },[])

  useEffect(()=>{ void load(); return subscribeStoreCart(()=>setCart(readStoreCart())) },[load])

  const items=useMemo(()=>{
    const map=new Map(products.map(product=>[product.id,product]))
    return cart.flatMap(entry=>{
      const product=map.get(entry.productId)
      return product?[{...entry,product}]:[]
    })
  },[cart,products])
  const [quote, setQuote] = useState<Quote>()
  const [orderLink, setOrderLink] = useState('')
  useEffect(() => {
    let active = true
    setQuote(undefined)
    if (!cart.length) return
    const previous = sessionStorage.getItem(retryKey)
    fetch('/api/store/checkout/quote', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(previous ? { 'Idempotency-Key': previous } : {}) },
      body: JSON.stringify({ items: cart }),
    }).then(async response => {
      const data = await response.json()
      if (!active) return
      if (!response.ok) throw new Error(data.error)
      setQuote(data)
      setMessage('')
    }).catch(error => { if (active) setMessage(error.message || 'Unable to calculate totals.') })
    return () => { active = false }
  }, [cart])
  const hasPhysical=items.some(item=>item.product.productType==='PHYSICAL')
  const codEligible=hasPhysical && items.length===cart.length &&
    items.every(item=>item.product.productType==='PHYSICAL' && item.product.codAvailable)

  function qty(id:string,value:number) {
    writeStoreCart(cart.map(item=>item.productId===id?{...item,quantity:value}:item).filter(item=>item.quantity>0))
  }
  function remove(id:string) { writeStoreCart(cart.filter(item=>item.productId!==id)) }

  async function checkout(event:React.FormEvent<HTMLFormElement>) {
    event.preventDefault(); setMessage('')
    if(items.length!==cart.length) { setMessage('Remove unavailable products from your cart before checkout.'); return }
    if(method==='COD'&&!codEligible) { setMessage('COD is only available when every product is physical and COD-enabled.'); return }
    const Razorpay = window.Razorpay
    if (!quote || busy) return
    if (method === 'RAZORPAY' && !Razorpay) { setMessage('Razorpay Checkout did not load. Refresh and try again.'); return }
    setBusy(true)
    try {
      const body = JSON.stringify({ items: cart.map(({ productId, quantity }) => ({ productId, quantity })),
        paymentMethod: method, quoteId: quote.quoteId, ...(hasPhysical ? address : {}) })
      const fingerprint = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(body)))).join('-')
      const previous = sessionStorage.getItem(retryKey)
      const key = previous && sessionStorage.getItem(retryKey + '-body') === fingerprint ? previous : crypto.randomUUID()
      sessionStorage.setItem(retryKey, key)
      sessionStorage.setItem(retryKey + '-body', fingerprint)
      const response = await fetch('/api/store/checkout', {
        method: 'POST', headers: { 'Content-Type': 'application/json', 'Idempotency-Key': key }, body,
      })
      const order = await response.json()
      const link = order.orderId ? '/store/orders/' + encodeURIComponent(order.orderId) + '?source=store' : ''
      setOrderLink(link)
      if (!response.ok) {
        if (order.paymentStatus === 'FAILED' || order.closed) sessionStorage.removeItem(retryKey)
        throw new Error(order.error || 'Unable to create order.')
      }
      const complete = () => {
        sessionStorage.removeItem(retryKey)
        writeStoreCart([])
        window.location.href = link
      }
      if (method === 'COD' || order.paymentStatus === 'PAID') { complete(); return }
      if (!Razorpay) throw new Error('Payment service unavailable.')
      const checkout = new Razorpay({
        key: order.keyId, amount: order.amount, currency: order.currency, name: 'Lost Monk Tales',
        description: order.productName, order_id: order.razorpayOrderId,
        handler: async (payment: Record<string, string>) => {
          try {
            const verified = await fetch('/api/store/checkout/verify', {
              method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payment),
            })
            const result = await verified.json()
            if (verified.ok && result.success && result.orderId === order.orderId) { complete(); return }
            if (result.paymentStatus === 'FAILED') sessionStorage.removeItem(retryKey)
          } catch {
            // The provider webhook can confirm a payment even if this request was interrupted.
          }
          window.location.href = link
        },
        modal: { ondismiss: () => { setBusy(false); setMessage('Checkout closed. Check your order before retrying.') } },
        theme: { color: '#171310' },
      })
      checkout.open()
    } catch (error) {
      setBusy(false)
      setMessage(error instanceof Error ? error.message : 'Checkout failed.')
    }
  }

  if(loading) return <div className="rounded-2xl border border-[#eadbc0] bg-white/70 p-8 text-sm">Loading cart…</div>
  if(!cart.length) return <div className="rounded-3xl border border-[#eadbc0] bg-white/70 p-10 text-center"><h2 className="lm-display text-2xl">Your cart is empty</h2><p className="mt-2 text-sm text-[#71665d]">Add products from the LM Store to continue.</p><Link href="/store" className="mt-5 inline-flex rounded-full bg-[#171310] px-6 py-3 text-sm font-semibold text-white">Browse LM Store</Link></div>

  return <div className="grid gap-8 lg:grid-cols-[1.2fr_0.8fr]">
    <section className="space-y-4">
      {items.map(item=><article key={item.product.id} className="flex gap-4 rounded-2xl border border-[#eadbc0] bg-white/75 p-4">
        {item.product.coverImageUrl?<img src={item.product.coverImageUrl} alt="" className="h-24 w-24 rounded-xl object-cover"/>:<div className="flex h-24 w-24 items-center justify-center rounded-xl bg-[#f1e5d2]">✦</div>}
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap justify-between gap-2"><div><Link href={'/store/products/'+item.product.slug} className="font-semibold text-[#171310]">{item.product.title}</Link><p className="mt-1 text-xs text-[#71665d]">{item.product.productType} · {item.product.merchant.storeName}</p></div><strong>₹{quote ? Number(quote.lines.find(l => l.productId === item.product.id)?.lineTotal).toFixed(2) : '…'}</strong></div>
          {item.product.productType==='PHYSICAL'&&<p className="mt-2 text-xs text-[#71665d]">Delivery: <DeliveryEstimate deliveryMinDays={item.product.deliveryMinDays} deliveryMaxDays={item.product.deliveryMaxDays} /> · COD {item.product.codAvailable?'available':'unavailable'}</p>}
          <div className="mt-3 flex items-center gap-3"><label className="text-xs">Qty <select value={item.quantity} onChange={e=>qty(item.product.id,Number(e.target.value))} className="ml-2 rounded-lg border px-2 py-1">{Array.from({length:10},(_,i)=><option key={i+1} value={i+1}>{i+1}</option>)}</select></label><button type="button" onClick={()=>remove(item.product.id)} className="text-xs text-red-700 underline">Remove</button></div>
        </div>
      </article>)}
      {items.length !== cart.length && <div className="rounded-xl bg-amber-50 p-3 text-sm text-amber-800">
        Some items are no longer available.{' '}
        <button type="button" className="underline" onClick={() => writeStoreCart(items.map(({ productId, quantity }) => ({ productId, quantity })))}>
          Remove unavailable items
        </button>
      </div>}
    </section>
    <aside className="space-y-5">
      <div className="rounded-2xl border border-[#eadbc0] bg-white/75 p-5"><h2 className="font-semibold">Order summary</h2>{quote && <>
        <div className="mt-4 flex justify-between text-sm"><span>Subtotal</span><span>₹{Number(quote.subtotal).toFixed(2)}</span></div>
        {Number(quote.discount)>0 && <div className="mt-2 flex justify-between text-sm text-emerald-800"><span>Discount included</span><span>₹{Number(quote.discount).toFixed(2)}</span></div>}
        <div className="mt-2 flex justify-between text-sm"><span>Shipping</span><span>₹{Number(quote.shippingFee).toFixed(2)}</span></div>
        <div className="mt-4 flex justify-between border-t border-[#eadbc0] pt-4 text-lg font-semibold"><span>Total</span><span>₹{Number(quote.total).toFixed(2)}</span></div>
      </>}</div>
      {hasPhysical&&<div className="space-y-3 rounded-2xl border border-[#eadbc0] bg-white/75 p-5"><h2 className="font-semibold">Delivery address</h2>
        {([
          ['recipientName','Full name','text'],['recipientEmail','Email (optional)','email'],['recipientPhone','Phone number','tel'],
          ['addressLine1','Address line 1','text'],['addressLine2','Address line 2 (optional)','text'],
          ['city','City','text'],['state','State','text'],['postalCode','PIN code','text'],['country','Country','text']
        ] as const).map(([key,label,type])=><label key={key} className="block text-xs font-medium text-[#5f564f]">{label}<input type={type} required={!['recipientEmail','addressLine2'].includes(key)} value={address[key]} onChange={e=>setAddress(a=>({...a,[key]:e.target.value}))} className="mt-1 w-full rounded-xl border border-[#d7c3a1] bg-white px-3 py-2.5 text-sm"/></label>)}
        <label className="block text-xs font-medium text-[#5f564f]">Delivery notes (optional)<textarea rows={2} value={address.deliveryNotes} onChange={e=>setAddress(a=>({...a,deliveryNotes:e.target.value}))} className="mt-1 w-full rounded-xl border border-[#d7c3a1] bg-white px-3 py-2.5 text-sm"/></label>
      </div>}
      <form onSubmit={checkout} className="rounded-2xl border border-[#eadbc0] bg-white/75 p-5">
        <h2 className="font-semibold">Payment method</h2>
        <label className="mt-4 flex items-start gap-3 text-sm"><input type="radio" checked={method==='RAZORPAY'} onChange={()=>setMethod('RAZORPAY')} className="mt-1"/><span><strong>Pay online</strong><span className="block text-xs text-[#71665d]">Secure payment via Razorpay.</span></span></label>
        {codEligible&&<label className="mt-3 flex items-start gap-3 text-sm"><input type="radio" checked={method==='COD'} onChange={()=>setMethod('COD')} className="mt-1"/><span><strong>Cash on Delivery</strong><span className="block text-xs text-[#71665d]">Pay when your order arrives.</span></span></label>}
        {!codEligible&&hasPhysical&&<p className="mt-3 text-xs text-[#8a7b6d]">COD is unavailable because all cart items must be physical and COD-enabled.</p>}
        <button disabled={busy||!quote||items.length!==cart.length} className="mt-5 w-full rounded-full bg-[#171310] px-5 py-3 text-sm font-semibold text-white disabled:opacity-50">{busy?'Preparing order…':method==='COD'?'Place COD order':'Continue to secure payment'}</button>
        {orderLink && <Link className="block text-sm underline" href={orderLink}>Check payment and order status</Link>}
        {message&&<p role="status" className="mt-3 text-sm text-red-700">{message}</p>}
      </form>
    </aside>
  </div>
}
