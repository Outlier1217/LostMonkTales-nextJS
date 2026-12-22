'use client'
import { useState } from 'react'
export default function ReviewActions({ id, status, editVersion }: { id: string; status: string; editVersion: number }) {
  const [busy,setBusy]=useState(false)
  const [message,setMessage]=useState('')
  async function update(next: 'APPROVED'|'REJECTED'|'ARCHIVED') {
    let rejectionReason=''
    if(next==='REJECTED'){rejectionReason=window.prompt('Reason for rejection (minimum 5 characters):')?.trim() || '';if(rejectionReason.length<5)return}
    setBusy(true);setMessage('')
    try{const response=await fetch('/api/admin/digital-products/'+id,{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify({status:next,rejectionReason,editVersion})});const data=await response.json();if(!response.ok)throw new Error(data.error||'Update failed');window.location.reload()}catch(e){setMessage(e instanceof Error?e.message:'Unable to update')}finally{setBusy(false)}
  }
  return <div className="mt-4 flex flex-wrap gap-2">{status==='PENDING_REVIEW'&&<button disabled={busy} onClick={()=>update('APPROVED')} className="rounded-lg bg-emerald-700 px-3 py-2 text-xs font-semibold text-white disabled:opacity-50">Approve</button>}{status==='PENDING_REVIEW'&&<button disabled={busy} onClick={()=>update('REJECTED')} className="rounded-lg bg-red-700 px-3 py-2 text-xs font-semibold text-white disabled:opacity-50">Reject</button>}{status!=='ARCHIVED'&&<button disabled={busy} onClick={()=>update('ARCHIVED')} className="rounded-lg bg-gray-700 px-3 py-2 text-xs font-semibold text-white disabled:opacity-50">Archive</button>}{message&&<span className="self-center text-xs text-gray-400">{message}</span>}</div>
}
