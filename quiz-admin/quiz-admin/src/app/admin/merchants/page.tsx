import { getSession } from '@/lib/auth'
import { prisma } from '@/lib/db'
import { redirect } from 'next/navigation'
import MerchantReviewActions from './ReviewActions'

export const dynamic = 'force-dynamic'

export default async function AdminMerchantsPage() {
  const session = await getSession()
  if (!session?.username) redirect('/admin/login')
  const merchants = await prisma.merchant.findMany({
    orderBy: [{ status: 'asc' }, { createdAt: 'desc' }],
    include: { user: { select: { email: true, phone: true } } },
  })
  return <div className="space-y-6">
    <div><h1 className="text-2xl font-bold text-gray-100">Merchant applications</h1><p className="mt-1 text-sm text-gray-500">Review and manage LM Store seller applications.</p></div>
    <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
      {['PENDING','APPROVED','REJECTED','SUSPENDED'].map(status => <div key={status} className="rounded-xl border border-gray-800 bg-gray-900 p-4"><p className="text-xs text-gray-500">{status}</p><p className="mt-1 text-2xl font-bold text-gray-100">{merchants.filter(m => m.status === status).length}</p></div>)}
    </div>
    {merchants.length === 0 ? <div className="rounded-2xl border border-gray-800 bg-gray-900 p-12 text-center text-sm text-gray-500">No merchant applications yet.</div> : <div className="space-y-4">
      {merchants.map(merchant => <article key={merchant.id} className="rounded-2xl border border-gray-800 bg-gray-900 p-5">
        <div className="flex flex-wrap items-start justify-between gap-3"><div><h2 className="text-lg font-semibold text-gray-100">{merchant.storeName}</h2><p className="mt-1 text-sm text-gray-400">{merchant.businessName} · {merchant.user.email || merchant.user.phone || 'No contact on account'}</p></div><span className="rounded-full bg-gray-800 px-3 py-1 text-xs font-semibold text-gray-300">{merchant.status}</span></div>
        {merchant.description && <p className="mt-3 whitespace-pre-wrap text-sm leading-6 text-gray-400">{merchant.description}</p>}
        <div className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-xs text-gray-500"><span>Support: {merchant.supportEmail || '—'}</span><span>Phone: {merchant.supportPhone || '—'}</span><span>Sales: {merchant.salesChannel}</span><span>Type: {merchant.businessType}</span><span>Applied: {merchant.createdAt.toLocaleString('en-IN')}</span></div>
        {merchant.websiteUrl && <a href={merchant.websiteUrl} target="_blank" rel="noreferrer" className="mt-2 inline-block text-xs text-violet-400 hover:text-violet-300">{merchant.websiteUrl}</a>}
        {merchant.rejectionReason && <p className="mt-3 text-sm text-red-300">Previous reason: {merchant.rejectionReason}</p>}
        <MerchantReviewActions id={merchant.id} status={merchant.status} commissionRate={merchant.commissionRate === null ? null : Number(merchant.commissionRate)} />
      </article>)}
    </div>}
  </div>
}
