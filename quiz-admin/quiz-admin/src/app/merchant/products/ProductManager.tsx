'use client'

import { useEffect, useState } from 'react'

type Product = {
  id: string; title: string; category: string; productType: 'DIGITAL' | 'PHYSICAL'
  price: string | number; currency: string; status: string; rejectionReason: string | null
  fileSize: number | null; deliveryMinDays: number | null; deliveryMaxDays: number | null
  codAvailable: boolean; createdAt: string
}
const digitalCategories = [['EBOOK','eBook'],['TEMPLATE','Template'],['DESIGN_ASSET','Design asset'],['SOFTWARE','Software'],['DOCUMENT','Document'],['OTHER','Other']] as const
const physicalCategories = [['PHYSICAL_GOODS','General goods'],['CLOTHING','Clothing'],['HOME_LIVING','Home & living'],['ELECTRONICS','Electronics'],['ACCESSORIES','Accessories'],['OTHER','Other']] as const

export default function ProductManager() {
  const [products,setProducts]=useState<Product[]>([])
  const [merchantStatus,setMerchantStatus]=useState('')
  const [busy,setBusy]=useState(false)
  const [message,setMessage]=useState('')
  const [title,setTitle]=useState('')
  const [description,setDescription]=useState('')
  const [productType,setProductType]=useState<'DIGITAL'|'PHYSICAL'>('DIGITAL')
  const [category,setCategory]=useState('EBOOK')
  const [price,setPrice]=useState('')
  const [deliveryMinDays,setDeliveryMinDays]=useState('3')
  const [deliveryMaxDays,setDeliveryMaxDays]=useState('7')
  const [codAvailable,setCodAvailable]=useState(false)
  const [coverImageUrl,setCoverImageUrl]=useState('')
  const [file,setFile]=useState<File|null>(null)

  async function load() {
    const response=await fetch('/api/merchant/products',{cache:'no-store'})
    const data=await response.json()
    if(response.ok){setProducts(data.products||[]);setMerchantStatus(data.merchantStatus||'')}
    else setMessage(data.error||'Unable to load products.')
  }
  useEffect(()=>{void load()},[])

  function changeType(value:'DIGITAL'|'PHYSICAL'){
    setProductType(value)
    setCategory(value==='DIGITAL'?'EBOOK':'PHYSICAL_GOODS')
    setFile(null)
    setCodAvailable(false)
  }

  async function submit(event:React.FormEvent<HTMLFormElement>){
    event.preventDefault();setMessage('')
    if(productType==='DIGITAL'&&!file){setMessage('Please select the digital product file.');return}
    setBusy(true)
    try{
      const form=new FormData()
      form.set('title',title);form.set('description',description);form.set('category',category)
      form.set('price',price);form.set('productType',productType);form.set('coverImageUrl',coverImageUrl)
      if(productType==='PHYSICAL'){
        form.set('deliveryMinDays',deliveryMinDays);form.set('deliveryMaxDays',deliveryMaxDays)
        form.set('codAvailable',String(codAvailable))
      }
      if(file)form.set('file',file)
      const response=await fetch('/api/merchant/products',{method:'POST',body:form})
      const data=await response.json()
      if(!response.ok)throw new Error(data.error||'Product submission failed.')
      setMessage('Product submitted for admin review. It will appear in LM Store after approval.')
      setTitle('');setDescription('');setPrice('');setCoverImageUrl('');setFile(null)
      const picker=document.getElementById('lm-product-file') as HTMLInputElement|null
      if(picker)picker.value=''
      await load()
    }catch(error){setMessage(error instanceof Error?error.message:'Unable to submit product.')}
    finally{setBusy(false)}
  }

  if(merchantStatus&&merchantStatus!=='APPROVED')return <div className="rounded-2xl border border-amber-200 bg-amber-50 p-5 text-sm text-amber-900">Your merchant account is {merchantStatus.toLowerCase()}. Product submissions require an approved merchant account.</div>
  const categories=productType==='DIGITAL'?digitalCategories:physicalCategories
  return <div className="space-y-8">
    <form onSubmit={submit} className="space-y-5 rounded-3xl border border-[#eadbc0] bg-white/80 p-6 md:p-8">
      <div><h2 className="text-xl font-semibold text-[#171310]">Submit a product</h2><p className="mt-1 text-sm text-[#71665d]">All products are sold through LM Store checkout and reviewed by an administrator before listing.</p></div>
      <div className="grid gap-4 md:grid-cols-2">
        <label className="text-sm font-medium text-[#39312b]">Product type<select value={productType} onChange={e=>changeType(e.target.value as 'DIGITAL'|'PHYSICAL')} className="mt-2 w-full rounded-xl border border-[#dfd2c0] bg-white px-4 py-3"><option value="DIGITAL">Digital product</option><option value="PHYSICAL">Physical product</option></select></label>
        <label className="text-sm font-medium text-[#39312b]">Category<select value={category} onChange={e=>setCategory(e.target.value)} className="mt-2 w-full rounded-xl border border-[#dfd2c0] bg-white px-4 py-3">{categories.map(([v,l])=><option key={v} value={v}>{l}</option>)}</select></label>
        <label className="text-sm font-medium text-[#39312b]">Product title<input required minLength={3} maxLength={100} value={title} onChange={e=>setTitle(e.target.value)} className="mt-2 w-full rounded-xl border border-[#dfd2c0] bg-white px-4 py-3"/></label>
        <label className="text-sm font-medium text-[#39312b]">Price (INR)<input required type="number" min="1" max="10000000" step="0.01" value={price} onChange={e=>setPrice(e.target.value)} className="mt-2 w-full rounded-xl border border-[#dfd2c0] bg-white px-4 py-3" placeholder="499.00"/></label>
        <label className="text-sm font-medium text-[#39312b] md:col-span-2">Product image URL (optional)<input type="url" value={coverImageUrl} onChange={e=>setCoverImageUrl(e.target.value)} className="mt-2 w-full rounded-xl border border-[#dfd2c0] bg-white px-4 py-3" placeholder="https://..."/></label>
      </div>
      <label className="block text-sm font-medium text-[#39312b]">Description<textarea required minLength={20} maxLength={5000} rows={5} value={description} onChange={e=>setDescription(e.target.value)} className="mt-2 w-full rounded-xl border border-[#dfd2c0] bg-white px-4 py-3"/></label>
      {productType==='DIGITAL'?(
        <label className="block text-sm font-medium text-[#39312b]">Digital file *<input id="lm-product-file" required type="file" accept=".pdf,.zip,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.txt,.epub" onChange={e=>setFile(e.target.files?.[0]||null)} className="mt-2 block w-full rounded-xl border border-[#dfd2c0] bg-white p-3 text-sm"/><span className="mt-1 block text-xs text-[#82766b]">PDF, ZIP, Office documents, EPUB or TXT. Maximum 100 MiB by default. Digital delivery becomes available after payment verification.</span></label>
      ):(
        <div className="rounded-2xl border border-[#eadbc0] bg-[#f7f2eb] p-5">
          <h3 className="font-semibold text-[#171310]">Delivery and payment settings</h3>
          <div className="mt-4 grid gap-4 md:grid-cols-2">
            <label className="text-sm text-[#39312b]">Minimum delivery time (days)<input required type="number" min="1" max="90" value={deliveryMinDays} onChange={e=>setDeliveryMinDays(e.target.value)} className="mt-2 w-full rounded-xl border border-[#dfd2c0] bg-white px-4 py-3"/></label>
            <label className="text-sm text-[#39312b]">Maximum delivery time (days)<input required type="number" min="1" max="90" value={deliveryMaxDays} onChange={e=>setDeliveryMaxDays(e.target.value)} className="mt-2 w-full rounded-xl border border-[#dfd2c0] bg-white px-4 py-3"/></label>
          </div>
          <label className="mt-4 flex items-start gap-3 text-sm text-[#39312b]"><input type="checkbox" checked={codAvailable} onChange={e=>setCodAvailable(e.target.checked)} className="mt-1"/><span><strong>Cash on Delivery available</strong><span className="block text-xs text-[#71665d]">COD will be offered only when every physical product in the customer&apos;s cart allows COD.</span></span></label>
        </div>
      )}
      <button disabled={busy} className="rounded-full bg-[#171310] px-7 py-3 text-sm font-semibold text-white disabled:opacity-50">{busy?'Submitting…':'Submit for review'}</button>
      {message&&<p role="status" className="text-sm text-[#5f564f]">{message}</p>}
    </form>
    <section><h2 className="text-xl font-semibold text-[#171310]">Your products</h2><div className="mt-4 space-y-3">{products.length===0?<p className="rounded-2xl border border-[#eadbc0] p-6 text-sm text-[#71665d]">You have not submitted any products yet.</p>:products.map(p=><article key={p.id} className="rounded-2xl border border-[#eadbc0] bg-white/75 p-5"><div className="flex flex-wrap items-start justify-between gap-3"><div><h3 className="font-semibold text-[#171310]">{p.title}</h3><p className="mt-1 text-xs text-[#71665d]">{p.productType} · {p.category.replaceAll('_',' ')} · ₹{Number(p.price).toFixed(2)}</p>{p.productType==='PHYSICAL'&&<p className="mt-1 text-xs text-[#71665d]">Delivery {p.deliveryMinDays}–{p.deliveryMaxDays} days · COD {p.codAvailable?'Yes':'No'}</p>}{p.productType==='DIGITAL'&&p.fileSize!==null&&<p className="mt-1 text-xs text-[#71665d]">{(p.fileSize/1024/1024).toFixed(2)} MB</p>}</div><span className="rounded-full bg-[#f1e5d2] px-3 py-1 text-xs font-bold text-[#79501f]">{p.status.replaceAll('_',' ')}</span></div>{p.rejectionReason&&<p className="mt-3 text-sm text-red-700">Review note: {p.rejectionReason}</p>}</article>)}</div></section>
  </div>
}
