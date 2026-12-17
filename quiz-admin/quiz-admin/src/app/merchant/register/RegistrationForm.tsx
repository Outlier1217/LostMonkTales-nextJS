'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'

export default function MerchantRegistrationForm() {
  const router = useRouter()
  const [form, setForm] = useState({
    storeName: '', businessName: '', description: '', supportEmail: '',
    supportPhone: '', websiteUrl: '', businessType: 'BOTH', acceptTerms: false,
  })
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)

  function update(key: string, value: string | boolean) {
    setForm(current => ({ ...current, [key]: value }))
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault()
    setSaving(true)
    setError('')
    try {
      const response = await fetch('/api/merchant/application', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(form),
      })
      const data = await response.json()
      if (!response.ok) throw new Error(data.error || 'Unable to submit application.')
      router.push('/merchant/dashboard')
      router.refresh()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong.')
    } finally {
      setSaving(false)
    }
  }

  const field = 'mt-2 w-full rounded-xl border border-[#d7c3a1] bg-white px-4 py-3 text-sm text-[#171310] outline-none focus:border-[#ca6706]'
  const businessTypes = [
    ['DIGITAL', 'Digital products', 'eBooks, templates, software and downloadable resources.'],
    ['PHYSICAL', 'Physical products', 'Goods that need packing and delivery to a customer.'],
    ['BOTH', 'Both', 'Sell digital and physical products from one LM Store.'],
  ]
  return (
    <form onSubmit={submit} className="mt-9 space-y-6 rounded-[2rem] border border-[#eadbc0] bg-white/75 p-6 md:p-8">
      <div className="grid gap-5 md:grid-cols-2">
        <div><label className="text-sm font-semibold text-[#171310]">Store name *</label><input required minLength={3} maxLength={60} value={form.storeName} onChange={e => update('storeName', e.target.value)} className={field} placeholder="e.g. The Design Library" /></div>
        <div><label className="text-sm font-semibold text-[#171310]">Business / creator name *</label><input required minLength={2} maxLength={100} value={form.businessName} onChange={e => update('businessName', e.target.value)} className={field} placeholder="Your name or registered business" /></div>
      </div>
      <div><label className="text-sm font-semibold text-[#171310]">What will you sell? *</label><textarea required maxLength={1000} rows={4} value={form.description} onChange={e => update('description', e.target.value)} className={field} placeholder="Describe your products, audience and experience..." /><p className="mt-1 text-right text-xs text-[#8a7b6d]">{form.description.length}/1000</p></div>
      <div className="grid gap-5 md:grid-cols-2">
        <div><label className="text-sm font-semibold text-[#171310]">Support email (visible to LM Store admin)</label><input type="email" value={form.supportEmail} onChange={e => update('supportEmail', e.target.value)} className={field} placeholder="support@example.com" /></div>
        <div><label className="text-sm font-semibold text-[#171310]">Support phone (visible to LM Store admin)</label><input type="tel" value={form.supportPhone} onChange={e => update('supportPhone', e.target.value)} className={field} placeholder="+91..." /></div>
      </div>
      <div><label className="text-sm font-semibold text-[#171310]">Website / portfolio (optional)</label><input type="url" value={form.websiteUrl} onChange={e => update('websiteUrl', e.target.value)} className={field} placeholder="https://..." /></div>
      <div>
        <p className="text-sm font-semibold text-[#171310]">What type of products will your store sell? *</p>
        <div className="mt-3 grid gap-3 md:grid-cols-3">
          {businessTypes.map(([value,title,desc]) => (
            <button key={value} type="button" onClick={() => update('businessType', value)} className={`rounded-xl border p-4 text-left transition ${form.businessType === value ? 'border-[#ca6706] bg-[#f8ead6]' : 'border-[#eadbc0] bg-white'}`}>
              <span className="block text-sm font-semibold text-[#171310]">{title}</span>
              <span className="mt-1 block text-xs leading-5 text-[#5f564f]">{desc}</span>
            </button>
          ))}
        </div>
      </div>
      <div className="rounded-xl bg-[#f7f2eb] p-4 text-sm leading-6 text-[#5f564f]">
        <p className="font-semibold text-[#171310]">LM Store checkout only</p>
        <p>All customer purchases and payments must be completed through LM Store. Direct seller checkout and public product contact options are not available. Physical products require delivery information, and COD is optional per product.</p>
        <p className="mt-2">LM Store uses a percentage-based commission model. The applicable rate and checkout terms will be disclosed before paid checkout is enabled for your products.</p>
      </div>
      <label className="flex items-start gap-3 text-sm leading-6 text-[#5f564f]"><input type="checkbox" checked={form.acceptTerms} onChange={e => update('acceptTerms', e.target.checked)} className="mt-1 h-4 w-4 accent-[#171310]" /><span>I confirm that the information is accurate and agree to the merchant application review process. Submitting this form does not automatically approve my store. *</span></label>
      {error && <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-700">{error}</p>}
      <button disabled={saving || !form.acceptTerms} className="w-full rounded-full bg-[#171310] px-6 py-3.5 text-sm font-semibold text-white transition hover:bg-[#3a2d23] disabled:cursor-not-allowed disabled:opacity-50">{saving ? 'Submitting application...' : 'Submit merchant application'}</button>
    </form>
  )
}
