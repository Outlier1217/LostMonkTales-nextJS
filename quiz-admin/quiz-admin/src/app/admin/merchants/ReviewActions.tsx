'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'

export default function MerchantReviewActions({ id, status }: { id: string; status: string }) {
  const router = useRouter()
  const [reason, setReason] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function update(nextStatus: 'APPROVED' | 'REJECTED' | 'SUSPENDED') {
    if (nextStatus === 'REJECTED' && reason.trim().length < 5) {
      setError('Please enter a rejection reason of at least 5 characters.')
      return
    }
    setBusy(true); setError('')
    try {
      const response = await fetch(`/api/admin/merchants/${id}`, {
        method: 'PATCH', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: nextStatus, rejectionReason: reason }),
      })
      const data = await response.json()
      if (!response.ok) throw new Error(data.error || 'Update failed.')
      router.refresh()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update merchant.')
    } finally { setBusy(false) }
  }

  return <div className="mt-5 border-t border-gray-800 pt-4">
    {status !== 'APPROVED' && <button disabled={busy} onClick={() => update('APPROVED')} className="mr-2 rounded-lg bg-emerald-700 px-4 py-2 text-xs font-semibold text-white disabled:opacity-50">Approve</button>}
    {status !== 'REJECTED' && <div className="mt-3 flex flex-col gap-2 sm:flex-row"><input value={reason} onChange={e => setReason(e.target.value)} placeholder="Reason required to reject" className="min-w-0 flex-1 rounded-lg border border-gray-700 bg-gray-950 px-3 py-2 text-sm text-gray-200 outline-none focus:border-violet-500" /><button disabled={busy} onClick={() => update('REJECTED')} className="rounded-lg border border-red-800 px-4 py-2 text-xs font-semibold text-red-300 disabled:opacity-50">Reject</button></div>}
    {status === 'APPROVED' && <button disabled={busy} onClick={() => update('SUSPENDED')} className="rounded-lg border border-amber-800 px-4 py-2 text-xs font-semibold text-amber-300 disabled:opacity-50">Suspend merchant</button>}
    {status === 'SUSPENDED' && <button disabled={busy} onClick={() => update('APPROVED')} className="rounded-lg bg-emerald-700 px-4 py-2 text-xs font-semibold text-white disabled:opacity-50">Reinstate</button>}
    {error && <p className="mt-2 text-xs text-red-300">{error}</p>}
  </div>
}
