import type { history, Role } from '@/lib/store/history'
import { closed, label } from '@/lib/store/transitions'
import RefundForm from './RefundForm'
import { stamp } from './OrderTracking'

type Purchase = Awaited<ReturnType<typeof history>>['orders'][number]

export function RefundPanel({ order, role, itemId }: { order: Purchase; role: Role; itemId?: string }) {
  const item = order.source === 'store' ? order.items.find(i => i.id === itemId) : null
  const balance = order.finance.find(b => b.id === (itemId ?? order.id))
  const cases = order.refunds.filter(r => r.itemId === (itemId ?? null))
  const active = cases.some(r => !['SUCCESS','FAILED','REJECTED'].includes(r.status))
  const limit = item ? item.lineTotal.plus(item.shippingAmount) : order.total
  const left = cases.reduce((sum,r) => r.status === 'SUCCESS' ? sum.minus(r.amount) : sum, limit)
  const delivered = item?.productType === 'PHYSICAL' && item.fulfillmentStatus === 'DELIVERED'
  const eligible = order.source === 'legacy' ? order.paymentStatus === 'PAID' :
    order.paymentMethod === 'COD' ? item?.collection && order.paymentStatus !== 'REFUNDED' :
    order.paymentStatus === 'PAID' && (order.captureReview || item?.productType === 'DIGITAL' ||
      delivered || (item && closed.includes(item.fulfillmentStatus)))
  const canReturn = delivered && !cases.some(r => r.isReturn && r.status !== 'REJECTED')
  return <div className="space-y-2 text-sm">
    {balance && <div className="rounded-lg bg-stone-100 p-3">
      <p>Gross merchandise {balance.gross.toFixed(2)} · Refunds {balance.refunded.toFixed(2)} · Net shipping {balance.netShipping.toFixed(2)}</p>
      <p>Commission {balance.commission?.toFixed(2) ?? 'needs review'} · Merchant payable before settlement {balance.payable?.toFixed(2) ?? 'needs review'}</p>
      <p>Online {balance.online.toFixed(2)} · Cash collected {balance.collected.toFixed(2)} · COD due {balance.codDue.toFixed(2)}</p>
    </div>}
    {cases.map(r => {
      const actions = ['REQUESTED','RECEIVED'].includes(r.status) ? ['approve','reject'] :
        r.status === 'RETURN_APPROVED' ? ['receive'] : ['APPROVED','PROCESSING'].includes(r.status)
          ? [r.collectionRef ? 'manual' : r.status === 'PROCESSING' && !r.gatewayId ? 'verify' : 'process'] : []
      return <section className="border-l-2 border-orange-300 pl-3" key={r.id}>
        <strong>{r.isReturn ? 'Return and refund' : 'Refund'} · {r.currency} {r.amount.toFixed(2)} · {label(r.status)}</strong>
        {r.events.map(e => <p key={e.status}>{stamp(e.createdAt)} · {label(e.status)} · {e.actor && e.actor + ' · '}{e.reason}</p>)}
        {role === 'admin' && <p>{r.gatewayId || r.manualReference}</p>}
        {role === 'admin' && actions.length > 0 &&
          <RefundForm key={r.status} orderId={order.id} id={r.id} actions={actions} />}
      </section>
    })}
    {role === 'store' && eligible && !active && left.gt(0) &&
      <RefundForm orderId={order.id} itemId={itemId} max={left.toFixed(2)} actions={canReturn ? ['refund','return'] : ['refund']} />}
  </div>
}
