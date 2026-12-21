'use client'
import { useState } from 'react'
import { useRouter } from 'next/navigation'

export default function MerchantReviewActions({ id, status, reviewVersion, commissionRate }: { id: string; reviewVersion: number; status: string; commissionRate: string | number | null }) {
  const router = useRouter()
  const [reason, setReason] = useState('')
  const [rate, setRate] = useState(commissionRate === null ? '' : String(commissionRate))
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  async function send(body: Record<string, unknown>) {
    setBusy(true); setError('')
    try {
      const response = await fetch(`/api/admin/merchants/${id}`, { method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify({...body, reviewVersion}) })
      const data=await response.json();if(!response.ok)throw new Error(data.error||'Update failed.')
      router.refresh()
    } catch(err){setError(err instanceof Error?err.message:'Unable to update merchant.')} finally{setBusy(false)}
  }
  function update(nextStatus:'APPROVED'|'REJECTED'|'SUSPENDED'){
    if(nextStatus==='REJECTED'&&reason.trim().length<5){setError('Please enter a rejection reason of at least 5 characters.');return}
    void send({status:nextStatus,rejectionReason:reason})
  }
  return <div className="mt-5 border-t border-gray-800 pt-4">
    {status==='PENDING'&&<button disabled={busy} onClick={()=>update('APPROVED')} className="mr-2 rounded-lg bg-emerald-700 px-4 py-2 text-xs font-semibold text-white disabled:opacity-50">Approve</button>}
    {status==='PENDING'&&<div className="mt-3 flex flex-col gap-2 sm:flex-row"><input aria-label="Rejection reason" maxLength={1000} value={reason} onChange={e=>setReason(e.target.value)} placeholder="Reason required to reject" className="min-w-0 flex-1 rounded-lg border border-gray-700 bg-gray-950 px-3 py-2 text-sm text-gray-200"/><button disabled={busy} onClick={()=>update('REJECTED')} className="rounded-lg border border-red-800 px-4 py-2 text-xs font-semibold text-red-300">Reject</button></div>}
    {status==='APPROVED'&&<button disabled={busy} onClick={()=>update('SUSPENDED')} className="rounded-lg border border-amber-800 px-4 py-2 text-xs font-semibold text-amber-300">Suspend merchant</button>}
    {status==='SUSPENDED'&&<button disabled={busy} onClick={()=>update('APPROVED')} className="rounded-lg bg-emerald-700 px-4 py-2 text-xs font-semibold text-white">Reinstate</button>}
    <div className="mt-4 max-w-sm rounded-xl border border-gray-800 bg-gray-950 p-4"><p className="text-sm font-semibold text-gray-200">Checkout commission</p><p className="mt-1 text-xs text-gray-500">Leave blank until your platform rate is decided. This is a percentage of each paid order.</p><div className="mt-3 flex gap-2"><input aria-label="Commission percentage" type="number" min="0" max="100" step="0.01" value={rate} onChange={e=>setRate(e.target.value)} placeholder="e.g. 10" className="min-w-0 flex-1 rounded-lg border border-gray-700 bg-gray-900 px-3 py-2 text-sm text-gray-100"/><button disabled={busy} onClick={()=>void send({commissionRate:rate===''?null:rate})} className="rounded-lg bg-violet-700 px-4 py-2 text-xs font-semibold text-white disabled:opacity-50">Save rate</button></div><p className="mt-2 text-xs text-gray-500">Current: {commissionRate===null?'Not configured':String(commissionRate)+'%'}</p></div>
    {error&&<p role="alert" className="mt-2 text-xs text-red-300">{error}</p>}
  </div>
}
