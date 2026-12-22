'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { label, requiresReason } from '@/lib/store/transitions'

export default function OrderActions({ merchant, orderId, itemId, version, options }: {
  merchant: boolean; orderId: string; itemId: string; version: number; options: string[]
}) {
  const router = useRouter()
  const [status, setStatus] = useState('')
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const field = 'rounded-lg border border-stone-300 bg-white p-2 text-sm'
  if (!options.length) return null
  return <form className="mt-3 grid gap-2" onSubmit={async event => {
    event.preventDefault()
    const data = Object.fromEntries(new FormData(event.currentTarget))
    setBusy(true)
    try {
      const url = merchant ? '/api/merchant/orders/' + orderId + '/items/' + itemId + '/events'
        : '/api/store/orders/' + orderId + '/cancel'
      const res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...data, version, itemId, status }) })
      if (!res.ok) setMessage((await res.json()).error)
      else { setStatus(''); setMessage(''); router.refresh() }
    } catch { setMessage('Refresh to check the order before retrying.') }
    finally { setBusy(false) }
  }}>
    <select required aria-label="Order action" className={field} value={status} onChange={e => setStatus(e.target.value)}>
      <option value="">Choose action</option>
      {options.map(s => <option key={s} value={s}>{s === 'COLLECTED' ? 'Confirm cash received' :
        s === 'CANCELLED' ? 'Cancel item' : 'Mark ' + label(s)}</option>)}
    </select>
    {requiresReason.includes(status) && <input className={field} required maxLength={500} placeholder="Reason visible to customer" name="reason" />}
    {status === 'SHIPPED' && <>
      <input className={field} required name="courierName" placeholder="Courier" />
      <input className={field} required name="trackingNumber" placeholder="Tracking number" />
      <label>Expected delivery <input className={field} type="date" required name="expectedDeliveryAt" /></label>
    </>}
    {status === 'COLLECTED' && <input className={field} name="reference" required placeholder="Cash receipt reference" />}
    {status && <button disabled={busy} className="rounded-full bg-stone-900 p-2 text-sm text-white">Confirm update</button>}
    <p role="status">{message}</p>
  </form>
}
