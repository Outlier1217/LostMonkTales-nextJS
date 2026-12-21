'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'

const empty = {
  storeName: '', businessName: '', description: '', supportEmail: '', supportPhone: '',
  websiteUrl: '', businessType: 'BOTH', legalStructure: '', businessAddress: '',
  ownerName: '', verificationType: 'Business registration', verificationRef: '',
}

type Props = { initial?: typeof empty; reviewVersion?: number }

export default function MerchantRegistrationForm({ initial, reviewVersion }: Props) {
  const router = useRouter()
  const [form, setForm] = useState({ ...(initial ?? empty), acceptTerms: false })
  const resubmitting = reviewVersion !== undefined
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
        method: resubmitting ? 'PATCH' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...form, reviewVersion }),
      })
      const data = await response.json()
      if (!response.ok) throw new Error(data.error || 'Unable to submit application.')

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
      <fieldset className="grid gap-5 sm:grid-cols-2">
        <legend className="lm-display mb-4 text-2xl">01 · Store profile</legend>
        <label>Store name *<input required minLength={3} maxLength={60} value={form.storeName} onChange={e => update('storeName', e.target.value)} className={field} /></label>
        <label>Business or creator name *<input required minLength={2} maxLength={100} value={form.businessName} onChange={e => update('businessName', e.target.value)} className={field} /></label>
        <label>Owner’s full name *<input required minLength={2} maxLength={100} autoComplete="name" value={form.ownerName} onChange={e => update('ownerName', e.target.value)} className={field} /></label>
        <label>Business structure *
          <select className={field} required value={form.legalStructure} onChange={e => update('legalStructure', e.target.value)}>
            <option value="">Select a structure</option>
            {['Individual', 'Sole proprietorship', 'Partnership', 'Company', 'Other'].map(type => <option key={type}>{type}</option>)}
          </select>
        </label>
        <label className="sm:col-span-2">What will you sell? *
          <textarea required maxLength={1000} rows={3} value={form.description} onChange={e => update('description', e.target.value)} className={field} placeholder="Describe your products and audience" />
        </label>
      </fieldset>
      <fieldset className="grid gap-5 border-t border-[#eadbc0] pt-4 sm:grid-cols-2">
        <legend className="lm-display pr-4 text-2xl">02 · Contact and verification</legend>
        <label>Business email *<input required type="email" maxLength={254} value={form.supportEmail} onChange={e => update('supportEmail', e.target.value)} className={field} /></label>
        <label>Business phone *<input required type="tel" maxLength={25} value={form.supportPhone} onChange={e => update('supportPhone', e.target.value)} className={field} /></label>
        <label className="sm:col-span-2">Business address *
          <textarea className={field} rows={3} required minLength={10} maxLength={500} value={form.businessAddress} onChange={e => update('businessAddress', e.target.value)} placeholder="Street, city, state, postal code and country" />
        </label>
        <label>Verification method *
          <select className={field} value={form.verificationType} onChange={e => setForm({ ...form, verificationType: e.target.value, verificationRef: '' })}>
            <option>Business registration</option><option>Public profile</option>
          </select>
        </label>
        <label>{form.verificationType === 'Public profile' ? 'Public business profile URL' : 'Business registration reference'} *
          <input className={field} required type={form.verificationType === 'Public profile' ? 'url' : 'text'} maxLength={form.verificationType === 'Public profile' ? 500 : 80} value={form.verificationRef} onChange={e => update('verificationRef', e.target.value)} />
        </label>
        <p className="text-xs leading-5 text-[#71665d] sm:col-span-2">Provide a business reference our reviewers can check. Do not enter personal identity numbers or banking details.</p>
        <label className="sm:col-span-2">Website or portfolio (optional)<input type="url" maxLength={500} value={form.websiteUrl} onChange={e => update('websiteUrl', e.target.value)} className={field} /></label>
      </fieldset>
      <div>
        <p className="text-sm font-semibold text-[#171310]">What type of products will your store sell? *</p>
        <div className="mt-3 grid gap-3 md:grid-cols-3">
          {businessTypes.map(([value,title,desc]) => (
            <button aria-pressed={form.businessType === value} key={value} type="button" onClick={() => update('businessType', value)} className={`rounded-xl border p-4 text-left transition ${form.businessType === value ? 'border-[#ca6706] bg-[#f8ead6]' : 'border-[#eadbc0] bg-white'}`}>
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
      <button disabled={saving || !form.acceptTerms} className="w-full rounded-full bg-[#171310] px-6 py-3.5 text-sm font-semibold text-white transition hover:bg-[#3a2d23] disabled:cursor-not-allowed disabled:opacity-50">{saving ? 'Submitting application...' : resubmitting ? 'Resubmit for review' : 'Submit merchant application'}</button>
    </form>
  )
}
