import { RefundPanel } from '@/components/RefundPanel'
import Link from 'next/link'
import { redirect } from 'next/navigation'
import { history, viewer, type Role } from '@/lib/store/history'
import { label } from '@/lib/store/transitions'
import { OrderTracking, stamp } from './OrderTracking'

export async function OrderHistory({ role, query }: { role: Role; query: { after?: string; review?: string } }) {
  const actor = await viewer(role)
  if (!actor) redirect(role === 'admin' ? '/login' : role === 'merchant' ? '/merchant/register' : '/store?auth=signin&next=/profile/orders')
  const params = new URLSearchParams()
  if (query.after) params.set('after', query.after)
  if (query.review === '1') params.set('review', '1')
  const { orders, next } = await history(actor, params)
  if (next) params.set('after', next)
  const admin = role === 'admin'
  const customer = role === 'store'
  return <main className="lm-page order-history">
    <div className="section-shell max-w-4xl space-y-5 py-10 text-stone-900">
      <Link className="text-sm underline" href={customer ? '/profile' : admin ? '/admin' : '/merchant/dashboard'}>← {customer ? 'Back to profile' : 'Back to dashboard'}</Link>
      <h1 className="lm-display text-4xl">{customer ? 'Orders and downloads' : admin ? 'Store orders' : 'Your store orders'}</h1>
      {admin && <nav className="flex gap-5 underline"><Link href="/admin/orders">All orders</Link><Link href="?review=1">Needs review</Link></nav>}
      {!orders.length && <p role="status" className="rounded-2xl border bg-white p-8 text-center text-stone-600">No matching purchases.</p>}
      {orders.map(order => <article key={order.source + order.id} className="space-y-3 break-words rounded-3xl border border-[#eadbc0] bg-white p-6">
        <p className="text-xs text-stone-600">{stamp(order.createdAt)} · {order.source} · {order.id}</p>
        {order.review && <strong className="text-red-800">Needs review</strong>}
        <h2 className="font-semibold">Original total · {order.currency} {order.total.toFixed(2)} · {order.source === 'store' ?
          label(order.status) + ' · ' + order.paymentMethod : 'Earlier digital purchase'} · {label(order.paymentStatus)}</h2>
        {order.paidAt && <p>Paid {stamp(order.paidAt)}</p>}
        {order.source === 'legacy' ? <p>{order.title} · {order.storeName}</p> : <>
          {order.captureReview && <p>Capture on hold for stock review</p>}
          {!customer && order.address && order.address.recipientName && <p>{Object.values(order.address).filter(Boolean).join(', ')}</p>}
          {order.items.map(item => <section key={item.id} className="border-t py-3">
            <h3 className="font-semibold">{item.quantity} × {item.title} · {item.lineTotal.toFixed(2)}</h3>
            <OrderTracking role={role} orderId={order.id} item={item} ready={order.ready} cod={order.paymentMethod === 'COD'} />
            <RefundPanel order={order} itemId={item.id} role={role} />
            {admin && item.collection && <p>Receipt {item.collection.reference}</p>}
            {admin && item.grant?.activity?.map(a => <p key={a.id}>{stamp(a.createdAt)} · Download {a.outcome}</p>)}
          </section>)}
        </>}
        {order.source === "legacy" && <RefundPanel order={order} role={role} />}
        {order.source === 'legacy' && order.grant?.activity.map(a =>
          <p key={a.id}>{stamp(a.createdAt)} · Download {a.outcome}</p>)}
        {customer && <Link className="inline-block font-semibold underline" href={'/store/orders/' + order.id + '?source=' + order.source}>View order and downloads →</Link>}
        {admin && <details><summary className="cursor-pointer">Payment history</summary>
          <p>{order.providerOrder} {order.paymentId}</p>
          {order.attempts.map(a => <p key={a.paymentId}>{stamp(a.updatedAt)} · {a.paymentId} · {a.currency} {(a.amountPaise / 100).toFixed(2)} · {a.state}</p>)}
          {!order.attempts.length && <p>No gateway attempts recorded.</p>}
        </details>}
      </article>)}
      {next && <Link className="inline-block underline" href={'?' + params.toString()}>Older orders →</Link>}
    </div>
  </main>
}
