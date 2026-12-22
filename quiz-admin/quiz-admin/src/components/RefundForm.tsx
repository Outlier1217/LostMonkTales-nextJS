'use client'

import { useRouter } from 'next/navigation'
import { useRef, useState } from 'react'

const descriptions: Record<string, string> = {
  refund: 'Request refund', return: 'Return entire line and request refund',
  approve: 'Approve', reject: 'Reject', receive: 'Confirm return received',
  verify: 'Verify existing Razorpay refund by ID', process: 'Submit or verify Razorpay refund', manual: 'Record completed manual COD reimbursement',
}

export default function RefundForm({ orderId, itemId, id, max, actions }: {
  orderId: string; itemId?: string; id?: string; max?: string; actions: string[]
}) {
  const router = useRouter()
  const key = useRef('')
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  const [action, setAction] = useState(actions[0])
  const field = 'w-full rounded-lg border border-stone-300 bg-white p-2'
  return <details className="my-2 text-sm">
    <summary className="cursor-pointer font-semibold underline">{id ? 'Review request' : 'Refund and return options'}</summary>
    <form className="mt-3 grid gap-2" onSubmit={async event => {
      event.preventDefault()
      const form = event.currentTarget
      const data = Object.fromEntries(new FormData(form))
      key.current ||= crypto.randomUUID()
      setBusy(true)
      try {
        const url = '/api/' + (id ? 'admin' : 'store') + '/orders/' + orderId + '/refunds'
        const res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ ...data, action, kind: action, id, itemId, source: itemId ? 'store' : 'legacy', requestKey: key.current }) })
        const result = await res.json()
        if (res.ok) { form.reset(); key.current = ''; setMessage('Recorded.'); router.refresh() }
        else { setMessage(result.error); if (id) router.refresh() }
      } catch { setMessage('Refresh to check the request before retrying.') }
      finally { setBusy(false) }
    }}>
      <select className={field} aria-label="Request action" value={action} onChange={e => setAction(e.target.value)}>
        {actions.map(a => <option key={a} value={a}>{descriptions[a]}</option>)}
      </select>
      {max && <label>Refund amount (up to {max})<input className={field} required name="amount" type="number" min="0.01" max={max} step="0.01" defaultValue={max} /></label>}
      {(action === 'manual' || action === 'verify') && <label>{action === 'manual' ? 'Completed transfer reference' : 'Razorpay refund ID'}<input required className={field} name="reference" maxLength={120} /></label>}
      <label>Reason visible to customer<input required className={field} name="reason" maxLength={500} /></label>
      <button className="rounded-full bg-stone-900 p-2 text-white" disabled={busy}>Confirm {descriptions[action]}</button>
      <p role="status">{message}</p>
    </form>
  </details>
}
