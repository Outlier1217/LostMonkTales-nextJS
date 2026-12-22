import Link from 'next/link'
import { redirect } from 'next/navigation'
import { getUserSession } from '@/lib/auth'
import { merchantOverview } from '@/lib/store/merchants'

export const dynamic = 'force-dynamic'

export default async function MerchantDashboardPage() {
  const session = await getUserSession()
  if (typeof session?.userId !== 'string') redirect('/merchant/register')
  const overview = await merchantOverview(session.userId)
  if (!overview) redirect('/merchant/register')
  const { merchant, application, activity, products, sales } = overview
  const metrics = [
    ['Total products', products.reduce((n, p) => n + p._count, 0)],
    ['Pending review', products.find(p => p.status === 'PENDING_REVIEW')?._count ?? 0],
    ['Approved products', products.find(p => p.status === 'APPROVED')?._count ?? 0],
    ['Total orders', sales.reduce((n, s) => n + s.orders, 0)],
  ]
  const profile = [
    ['Business', merchant.businessName],
    ['Owner', application?.ownerName],
    ['Structure', application?.legalStructure],
    ['Products', merchant.businessType === 'BOTH' ? 'Digital and physical' : merchant.businessType.toLowerCase()],
    ['Email', merchant.supportEmail],
    ['Phone', merchant.supportPhone],
    ['Address', application?.businessAddress],
    ['Commission', merchant.commissionRate ? merchant.commissionRate.toString() + '%' : 'Not configured'],
    ['Application', merchant.status.toLowerCase()],
    ['Reviewed', merchant.reviewedAt?.toLocaleDateString('en-IN')],
  ]
  const panel = 'rounded-3xl border border-[#eadbc0] bg-white/80 p-5 md:p-7'
  return (
    <main className="lm-page">
      <div className="section-shell space-y-6 py-10 text-[#171310] md:py-16">
        <header className="flex flex-wrap items-center justify-between gap-5">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-3">
              <p className="lm-mono text-xs uppercase tracking-widest text-[#934b0c]">LM Store · Merchant centre</p>
              <span className="rounded-full bg-emerald-100 px-3 py-1 text-xs font-semibold text-emerald-900">Approved</span>
            </div>
            <h1 className="lm-display mt-3 break-words text-4xl md:text-5xl">{merchant.storeName}</h1>
          </div>
          <Link className="font-semibold underline" href="/merchant/orders">Manage orders →</Link>
          <Link className="rounded-full bg-[#171310] px-6 py-3 text-sm font-semibold text-white" href="/merchant/products">Manage products →</Link>
        </header>
        <dl className="grid grid-cols-2 gap-3 md:grid-cols-4">
          {metrics.map(([label, value]) => <div key={label} className="rounded-2xl border border-[#eadbc0] bg-white/70 p-4 md:p-6">
            <dt className="text-sm text-[#645749]">{label}</dt>
            <dd className="lm-display mt-2 text-4xl">{value}</dd>
          </div>)}
        </dl>
        <div className="grid items-start gap-6 lg:grid-cols-3">
          <div className="min-w-0 space-y-6 lg:col-span-2">
            <section className="rounded-3xl bg-[#211a14] p-6 text-white md:p-8">
              <h2 className="lm-mono text-xs uppercase tracking-widest text-[#f6c988]">Gross sales · All time</h2>
              {sales.length ? sales.map(s => <div key={s.currency} className="mt-4 flex flex-wrap items-baseline justify-between gap-3">
                <p className="lm-display break-all text-3xl md:text-4xl">{s.currency} {s.gross.toFixed(2)}</p>
                <p className="text-sm">{s.paid} paid of {s.orders} orders</p>
                <div className="w-full text-sm">
                  <p>Online {s.online.toFixed(2)} · COD received {s.collected.toFixed(2)} · COD due {s.codDue.toFixed(2)}</p>
                  <p>Refunds {s.refunded.toFixed(2)} · Net shipping {s.netShipping.toFixed(2)}</p>
                  <p>Commission {s.commission?.toFixed(2) ?? 'needs review'} · Merchant share {s.payable?.toFixed(2) ?? 'needs review'}</p>
                </div>
              </div>) : <p className="lm-display mt-4 text-2xl">No orders yet</p>}
              <p className="mt-4 text-xs leading-5 text-[#e1d5c5]">Paid merchandise before commission. Order counts include unpaid orders. Uncollected cash on delivery is excluded from sales.</p>
            </section>
            <section className={panel}>
              <h2 className="lm-display text-2xl">Recent activity</h2>
              <ul className="mt-3 divide-y divide-[#eadbc0]">
                {activity.map(({ date, label, detail }, i) => <li key={i} className="flex flex-wrap items-center justify-between gap-2 py-4">
                  <div className="min-w-0 break-words"><p className="font-semibold">{label}</p><p className="mt-1 text-xs text-[#645749]">{detail}</p></div>
                  <time className="text-xs text-[#645749]" dateTime={date.toISOString()}>{date.toLocaleString('en-IN')}</time>
                </li>)}
              </ul>
              {!activity.length && <p className="text-sm">Your latest store updates will appear here.</p>}
            </section>
          </div>
          <section className={panel}>
            <h2 className="lm-display text-2xl">Merchant profile</h2>
            <dl className="mt-5 space-y-4">
              {profile.map(([name, value]) => value && <div key={name}>
                <dt className="text-xs font-semibold uppercase tracking-wide text-[#78614b]">{name}</dt>
                <dd className="mt-1 whitespace-pre-line break-words text-sm">{value}</dd>
              </div>)}
            </dl>
            <Link href="/store" className="mt-6 inline-block text-sm underline">Return to LM Store</Link>
          </section>
        </div>
      </div>
    </main>
  )
}
