import { DeliveryEstimate } from '@/components/DeliveryEstimate'
import { getSession } from '@/lib/auth'
import { moderationQueue } from '@/lib/store/catalog'
import { redirect } from 'next/navigation'
import ReviewActions from './ReviewActions'
import Image from 'next/image'

export const dynamic = 'force-dynamic'

export default async function AdminDigitalProductsPage() {
  if (!(await getSession())?.username) redirect('/login')
  const products = await moderationQueue()
  return <div className="space-y-6">
    <h1 className="text-2xl font-bold text-gray-100">Store products</h1>
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
      {['PENDING_REVIEW','APPROVED','REJECTED','DRAFT','ARCHIVED'].map(status =>
        <div key={status} className="rounded-xl border border-gray-800 bg-gray-900 p-4">
          <p className="text-xs text-gray-400">{status.replaceAll('_', ' ')}</p>
          <p className="text-2xl text-white">{products.filter(p => p.status === status).length}</p>
        </div>)}
    </div>
    {!products.length && <p className="text-gray-400">No products yet.</p>}
    {products.map(p => (
      <article key={p.id} className="space-y-4 break-words rounded-2xl border border-gray-800 bg-gray-900 p-5 text-sm text-gray-300">
        <header className="flex flex-wrap justify-between gap-3">
          <div className="min-w-0">
            <h2 className="text-lg font-semibold text-white">{p.title}</h2>
            <p>{p.merchant.storeName} · {p.merchant.businessName} · {p.merchant.user.email || p.merchant.user.phone}</p>
            <p>{p.productType} · {p.category} · {p.submittedAt.toLocaleString('en-IN')}</p>
          </div>
          <div>{p.status.replaceAll('_', ' ')}{p.live && p.status !== 'APPROVED' && ' · Previous version live'}</div>
        </header>
        <div className="flex flex-wrap gap-3">
          {(p.images.length ? p.images : p.coverImageUrl ? [p.coverImageUrl] : []).map((src, index) =>
            <a key={src} href={src} target="_blank" rel="noreferrer">
              <Image unoptimized src={src} alt={p.title + ' · ' + (index + 1)} width={128} height={128}
                referrerPolicy="no-referrer" className="h-32 rounded-lg object-contain" />
            </a>)}
        </div>
        <p className="whitespace-pre-wrap">{p.description}</p>
        <p>{p.currency} {p.price.toFixed(2)} · List {p.listPrice.toFixed(2)} · Discount {String(p.discount)}</p>
        {p.productType === 'DIGITAL' ? <div>
          <p>{p.originalFileName || 'No file'} · {p.mimeType} · {p.fileSize == null ? 'Size unavailable' : p.fileSize.toLocaleString() + ' bytes'}</p>
          <p className="whitespace-pre-line">{p.downloadInfo}</p>
        </div> : <div className="space-y-1">
          <p>Stock {p.stock ?? '—'} · {p.weightGrams ?? '—'} g · {p.lengthMm ?? '—'} × {p.widthMm ?? '—'} × {p.heightMm ?? '—'} mm</p>
          <p>Shipping {p.shippingCharge?.toFixed(2) ?? '—'} · <DeliveryEstimate deliveryMinDays={p.deliveryMinDays} deliveryMaxDays={p.deliveryMaxDays} /> · COD {p.codAvailable ? 'Yes' : 'No'}</p>
          <p className="whitespace-pre-line">Returns · {p.returnInfo || 'Unspecified'}</p>
        </div>}
        {p.rejectionReason && <p className="text-red-300">Reason · {p.rejectionReason}</p>}
        <ReviewActions id={p.id} status={p.status} editVersion={p.editVersion} />
      </article>
    ))}
  </div>
}
