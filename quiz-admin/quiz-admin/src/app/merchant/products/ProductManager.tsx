'use client'

import { DeliveryEstimate } from '@/components/DeliveryEstimate'
import Image from 'next/image'
import { useCallback, useEffect, useState } from 'react'

type Kind = 'DIGITAL' | 'PHYSICAL'
type Product = {
  id: string; editVersion: number; productType: Kind; status: string; live: boolean
  title: string; description: string; category: string; price: string; listPrice: string
  discount: string; rejectionReason: string | null; stock?: number; weightGrams?: number
  lengthMm?: number; widthMm?: number; heightMm?: number; shippingCharge?: string
  deliveryMinDays?: number; deliveryMaxDays?: number; codAvailable: boolean
  returnInfo?: string; downloadInfo?: string; coverImageUrl?: string; images: string[]
  fileSize?: number; originalFileName?: string; mimeType?: string
}

const categories = {
  DIGITAL: ['EBOOK', 'TEMPLATE', 'DESIGN_ASSET', 'SOFTWARE', 'DOCUMENT', 'OTHER'],
  PHYSICAL: ['PHYSICAL_GOODS', 'CLOTHING', 'HOME_LIVING', 'ELECTRONICS', 'ACCESSORIES', 'OTHER'],
}
const field = 'mt-2 block w-full min-w-0 rounded-xl border border-[#d7c3a1] bg-white px-3 py-3 text-sm focus:outline-[#a65a12]'
const secondary = 'rounded-full border border-[#ba9d75] px-5 py-3 text-sm font-semibold disabled:opacity-50'
const panel = 'rounded-3xl border border-[#eadbc0] bg-white/80 p-5 md:p-8'

export default function ProductManager() {
  const [products, setProducts] = useState<Product[]>([])
  const [allowed, setAllowed] = useState<Kind | 'BOTH'>()
  const [kind, setKind] = useState<Kind>('DIGITAL')
  const [editing, setEditing] = useState<Product>()
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const [reset, setReset] = useState(0)

  const load = useCallback(async () => {
    const response = await fetch('/api/merchant/products', { cache: 'no-store' })
    const data = await response.json()
    if (!response.ok) throw new Error(data.error || 'Could not load products.')
    setProducts(data.products)
    setAllowed(data.businessType)
    if (data.businessType !== 'BOTH') setKind(data.businessType)
  }, [])
  useEffect(() => { load().catch(err => setError(err.message)) }, [load])

  function open(item?: Product) {
    setEditing(item)
    if (item) setKind(item.productType)
    setReset(value => value + 1)
    setError('')
    setMessage('')
    document.getElementById('product-editor')?.scrollIntoView()
  }

  async function save(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy) return
    const button = event.nativeEvent instanceof SubmitEvent ? event.nativeEvent.submitter : null
    const action = button instanceof HTMLButtonElement ? button.value : 'draft'
    const form = new FormData(event.currentTarget)
    form.set('action', action)
    form.set('productType', kind)
    if (editing) {
      form.set('id', editing.id)
      form.set('editVersion', String(editing.editVersion))
    }
    setBusy(true)
    setError('')
    setMessage('')
    try {
      const response = await fetch('/api/merchant/products', { method: editing ? 'PATCH' : 'POST', body: form })
      const data = await response.json()
      if (!response.ok) throw new Error(data.error || 'Unable to save product.')
      open()
      setMessage(action === 'draft' ? 'Draft saved. Continue editing below.' : 'Product submitted for review.')
      await load()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save product.')
    } finally { setBusy(false) }
  }

  if (!allowed) return <p role="status">{error || 'Loading your products…'}</p>
  const p = editing
  return <div className="space-y-8 text-[#171310]">
    <form key={reset} id="product-editor" onSubmit={save} className={panel + ' scroll-mt-24 space-y-6 text-sm'}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="lm-display text-3xl">{p ? 'Edit product' : 'New product'}</h2>
        {p && <button type="button" disabled={busy} className={secondary} onClick={() => open()}>Cancel edit</button>}
      </div>
      {message && <p role="status" className="rounded-xl bg-emerald-50 p-4 text-emerald-900">{message}</p>}
      {p?.live && <p>Your current listing stays live until the revised version is approved.</p>}
      {p?.rejectionReason && <p className="break-words rounded-xl bg-amber-50 p-4">Review feedback · {p.rejectionReason}</p>}
      <div className="grid gap-5 sm:grid-cols-2">
        <label>Product type<select className={field} disabled={!!p || allowed !== 'BOTH'} value={kind}
          onChange={e => setKind(e.target.value === 'PHYSICAL' ? 'PHYSICAL' : 'DIGITAL')}>
          <option value="DIGITAL">Digital product</option><option value="PHYSICAL">Physical product</option>
        </select></label>
        <label>Category<select key={kind} name="category" className={field} defaultValue={p?.category}>
          {categories[kind].map(c => <option key={c} value={c}>{c.replaceAll('_', ' ')}</option>)}
        </select></label>
        <label className="sm:col-span-2">Product name<input name="title" className={field} required minLength={3} maxLength={100} defaultValue={p?.title} /></label>
        <label className="sm:col-span-2">Description<textarea name="description" className={field} required rows={4} minLength={20} maxLength={5000} defaultValue={p?.description} /></label>
        <label>List price (₹)<input name="price" className={field} type="number" min="1" max="10000000" step="0.01" required defaultValue={p?.listPrice} /></label>
        <label>Discount amount (₹)<input name="discount" className={field} type="number" min="0" step="0.01" defaultValue={p?.discount ?? 0} /></label>
      </div>
      <fieldset className="min-w-0 space-y-3">
        <legend className="lm-display text-xl">Product gallery</legend>
        <label className="block">Up to 6 JPEG, PNG or WebP images · 5 MiB each
          <input name="images" multiple className={field} type="file" accept="image/png,image/jpeg,image/webp" />
        </label>
        {!!p?.images.length && <>
          <div className="flex flex-wrap gap-2">{p.images.map((url, i) =>
            <Image unoptimized key={url} src={url} width={80} height={80} alt={'Current image ' + (i + 1)} className="h-20 rounded-lg object-cover" />)}</div>
          <label className="block"><input type="checkbox" name="clearImages" value="true" /> Remove gallery. New uploads replace all existing images.</label>
        </>}
        <label className="block">Cover image URL (optional, used without a gallery)
          <input name="coverImageUrl" className={field} maxLength={1000} defaultValue={p?.coverImageUrl ?? ''} placeholder="https://…" />
        </label>
      </fieldset>
      {kind === 'PHYSICAL' ? <fieldset className="grid min-w-0 gap-4 sm:grid-cols-2">
        <legend className="lm-display mb-4 text-xl">Inventory and delivery</legend>
        {(['stock','weightGrams','lengthMm','widthMm','heightMm'] as const).map((name, i) =>
          <label key={name}>{['Stock (units)','Weight (g)','Length (mm)','Width (mm)','Height (mm)'][i]}
            <input className={field} required name={name} type="number" min={i ? 1 : 0} defaultValue={p?.[name] ?? ''} />
          </label>)}
        <label>Shipping charge (₹)<input className={field} name="shippingCharge" type="number" min="0" step="0.01" defaultValue={p?.shippingCharge ?? 0} /></label>
        <label>Minimum delivery days<input className={field} name="deliveryMinDays" type="number" required min="1" max="90" defaultValue={p?.deliveryMinDays ?? 3} /></label>
        <label>Maximum delivery days<input className={field} name="deliveryMaxDays" type="number" required min="1" max="90" defaultValue={p?.deliveryMaxDays ?? 7} /></label>
        <label className="sm:col-span-2">Return information<textarea className={field} name="returnInfo" maxLength={2000} defaultValue={p?.returnInfo ?? ''} /></label>
        <label className="sm:col-span-2"><input type="checkbox" name="codAvailable" value="true" defaultChecked={p?.codAvailable} /> Cash on delivery available for eligible carts</label>
        <p className="text-xs text-[#645749] sm:col-span-2">Stock and shipping are listing details. Checkout does not reserve stock or add shipping charges.</p>
      </fieldset> : <fieldset className="min-w-0 space-y-4">
        <legend className="lm-display text-xl">Digital delivery</legend>
        {p?.originalFileName && <p className="break-words">{p.originalFileName} · {p.mimeType} · {p.fileSize?.toLocaleString()} bytes</p>}
        {p?.live && p.originalFileName ? <p>Published files are preserved for existing buyers.</p> :
          <label className="block">Private download · PDF, ZIP, Office, EPUB or TXT
            <input type="file" name="file" className={field} accept=".pdf,.zip,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.txt,.epub" />
          </label>}
        <label className="block">Download information (public)
          <textarea name="downloadInfo" className={field} maxLength={2000} defaultValue={p?.downloadInfo ?? ''} placeholder="Format, software requirements and usage instructions. Do not include private links." />
        </label>
      </fieldset>}
      {error && <p role="alert" className="text-red-800">{error}</p>}
      <div className="flex flex-wrap gap-3">
        <button value="draft" disabled={busy} className={secondary}>Save draft</button>
        <button value="submit" disabled={busy} className="rounded-full bg-[#171310] px-6 py-3 font-semibold text-white disabled:opacity-50">{busy ? 'Saving…' : 'Submit for review'}</button>
      </div>
    </form>
    <section className="space-y-3">
      <h2 className="lm-display text-3xl">Your products</h2>
      {!products.length && <p className={panel}>No products yet. Save your first draft above.</p>}
      {products.map(item => <article key={item.id} className={panel + ' flex flex-wrap items-center justify-between gap-4'}>
        <div className="min-w-0 break-words">
          <p className="lm-mono text-xs text-[#875017]">{item.status.replaceAll('_', ' ')}{item.live && item.status !== 'APPROVED' && ' · Previous version live'}</p>
          <h3 className="mt-2 text-lg font-semibold">{item.title}</h3>
          <p className="text-sm">{item.productType} · {item.category.replaceAll('_', ' ')} · ₹{Number(item.price).toFixed(2)}</p>
          {item.productType === 'PHYSICAL' && <p className="text-xs">Delivery <DeliveryEstimate deliveryMinDays={item.deliveryMinDays} deliveryMaxDays={item.deliveryMaxDays} /> · COD {item.codAvailable ? 'Yes' : 'No'}</p>}
          {item.fileSize != null && <p className="text-xs">{item.fileSize.toLocaleString()} bytes</p>}
          {item.rejectionReason && <p className="mt-3 text-sm text-red-800">Review feedback · {item.rejectionReason}</p>}
        </div>
        {!['PENDING_REVIEW','ARCHIVED'].includes(item.status) &&
          <button className={secondary} disabled={busy} onClick={() => open(item)}>Edit product</button>}
      </article>)}
    </section>
  </div>
}
