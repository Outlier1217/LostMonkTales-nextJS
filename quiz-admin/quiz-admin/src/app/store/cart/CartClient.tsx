'use client'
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
  const subtotal=items.reduce((sum,item)=>sum+Number(item.product.price)*item.quantity,0)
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
    if(method==='RAZORPAY'&&!window.Razorpay) { setMessage('Razorpay Checkout did not load. Refresh and try again.'); return }
    setBusy(true)
    try {
      const response=await fetch('/api/store/checkout',{
        method:'POST',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({items:cart.map(item=>({productId:item.productId,quantity:item.quantity})),paymentMethod:method,...(hasPhysical?address:{})})
      })
      const order=await response.json()
      if(!response.ok) throw new Error(order.error||'Unable to create order.')
      if(method==='COD') {
        writeStoreCart([])
        window.location.href='/store/orders/'+encodeURIComponent(order.orderId)+'?source=store'
        return
      }
      const checkout=new window.Razorpay!({
        key:order.keyId,amount:order.amount,currency:order.currency,name:'Lost Monk Tales',
        description:order.productName,order_id:order.razorpayOrderId,
        handler:async(payment:Record<string,string>)=>{
          const verified=await fetch('/api/store/checkout/verify',{
            method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payment)
          })
          const result=await verified.json()
          if(!verified.ok) { setMessage(result.error||'Payment verification is pending. Refresh the order shortly.'); return }
          writeStoreCart([])
          window.location.href='/store/orders/'+encodeURIComponent(result.orderId)+'?source=store'
        },
        modal:{ondismiss:()=>setMessage('Checkout closed. Your cart is saved.')},
        theme:{color:'#171310'}
      })
      checkout.open()
    } catch(error) { setMessage(error instanceof Error?error.message:'Checkout failed.') }
    finally { setBusy(false) }
  }

  if(loading) return <div className="rounded-2xl border border-[#eadbc0] bg-white/70 p-8 text-sm">Loading cart…</div>
  if(!cart.length) return <div className="rounded-3xl border border-[#eadbc0] bg-white/70 p-10 text-center"><h2 className="lm-display text-2xl">Your cart is empty</h2><p className="mt-2 text-sm text-[#71665d]">Add products from the LM Store to continue.</p><Link href="/store" className="mt-5 inline-flex rounded-full bg-[#171310] px-6 py-3 text-sm font-semibold text-white">Browse LM Store</Link></div>

  return <div className="grid gap-8 lg:grid-cols-[1.2fr_0.8fr]">
    <section className="space-y-4">
      {items.map(item=><article key={item.product.id} className="flex gap-4 rounded-2xl border border-[#eadbc0] bg-white/75 p-4">
        {item.product.coverImageUrl?<img src={item.product.coverImageUrl} alt="" className="h-24 w-24 rounded-xl object-cover"/>:<div className="flex h-24 w-24 items-center justify-center rounded-xl bg-[#f1e5d2]">✦</div>}
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap justify-between gap-2"><div><Link href={'/store/products/'+item.product.slug} className="font-semibold text-[#171310]">{item.product.title}</Link><p className="mt-1 text-xs text-[#71665d]">{item.product.productType} · {item.product.merchant.storeName}</p></div><strong>₹{(Number(item.product.price)*item.quantity).toFixed(2)}</strong></div>
          {item.product.productType==='PHYSICAL'&&<p className="mt-2 text-xs text-[#71665d]">Delivery: {item.product.deliveryMinDays}–{item.product.deliveryMaxDays} days · COD {item.product.codAvailable?'available':'unavailable'}</p>}
          <div className="mt-3 flex items-center gap-3"><label className="text-xs">Qty <select value={item.quantity} onChange={e=>qty(item.product.id,Number(e.target.value))} className="ml-2 rounded-lg border px-2 py-1">{Array.from({length:10},(_,i)=><option key={i+1} value={i+1}>{i+1}</option>)}</select></label><button type="button" onClick={()=>remove(item.product.id)} className="text-xs text-red-700 underline">Remove</button></div>
        </div>
      </article>)}
      {items.length!==cart.length&&<p className="rounded-xl bg-amber-50 p-3 text-sm text-amber-800">Some items are no longer available. Remove unavailable items to checkout.</p>}
    </section>
    <aside className="space-y-5">
      <div className="rounded-2xl border border-[#eadbc0] bg-white/75 p-5"><h2 className="font-semibold">Order summary</h2><div className="mt-4 flex justify-between text-sm"><span>Subtotal</span><span>₹{subtotal.toFixed(2)}</span></div><div className="mt-2 flex justify-between text-sm"><span>Shipping</span><span>₹0.00</span></div><div className="mt-4 flex justify-between border-t border-[#eadbc0] pt-4 text-lg font-semibold"><span>Total</span><span>₹{subtotal.toFixed(2)}</span></div><p className="mt-2 text-xs text-[#8a7b6d]">The server recalculates the final amount. Shipping is currently free.</p></div>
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
        <button disabled={busy||items.length!==cart.length} className="mt-5 w-full rounded-full bg-[#171310] px-5 py-3 text-sm font-semibold text-white disabled:opacity-50">{busy?'Preparing order…':method==='COD'?'Place COD order':'Continue to secure payment'}</button>
        {message&&<p role="status" className="mt-3 text-sm text-red-700">{message}</p>}
      </form>
    </aside>
  </div>
}
