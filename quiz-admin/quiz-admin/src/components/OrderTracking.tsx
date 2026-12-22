import type { readCustomerOrder } from '@/lib/store/orders'
import { closed, label, transitions } from '@/lib/store/transitions'
import type { Role } from '@/lib/store/history'
import OrderActions from './OrderActions'

type Cart = Extract<Awaited<ReturnType<typeof readCustomerOrder>>, { kind: 'store' }>['order']
type Item = Omit<Cart['items'][number], 'grant'> & { grant?: Cart['items'][number]['grant'] }
export const stamp = (date: Date) => date.toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', dateStyle: 'medium', timeStyle: 'short' }) + ' IST'

export function OrderTracking({ item, role, orderId, ready, cod }: {
  item: Item; role: Role; orderId: string; ready: boolean; cod: boolean
}) {
  const merchant = role === 'merchant'
  const { fulfillmentStatus: state, grant, collection } = item
  const inactive = closed.includes(state)
  const usable = !inactive && ready && !cod && grant && !grant.revokedAt && (!grant.expiresAt || grant.expiresAt > new Date()) &&
    (grant.maxDownloads === null || grant.usedCount < grant.maxDownloads)
  const actions = merchant ? state === 'DELIVERED' && cod && !collection ? ['COLLECTED'] : transitions[state]
    : transitions[state].filter(s => s === 'CANCELLED')
  return <div className="w-full space-y-1 break-words text-sm">
    <p>{item.merchant.storeName} · Shipping {item.shippingAmount.toFixed(2)}</p>
    {item.productType === 'DIGITAL' ? <>
      {role === 'store' && (usable ? <a className="font-semibold underline" href={'/api/store/downloads/' + grant.id}>Download {item.title}</a>
        : <p>{ready ? 'Download unavailable. Contact support with your order number.' : 'Download requires confirmed online payment.'}</p>)}
      {grant && <p>{grant.maxDownloads !== null && (grant.maxDownloads - grant.usedCount) + ' downloads remaining '}
        {grant.expiresAt && 'Expires ' + stamp(grant.expiresAt)}{grant.revokedAt && ' · Revoked'}</p>}
    </> : <>
      <p className="font-semibold capitalize">{state === 'PENDING' && ready ? 'Placed' : label(state)}</p>
      {item.courierName && <p>{item.courierName} · Tracking {item.trackingNumber}</p>}
      {cod && ready && !inactive && !collection && <p>Cash due {item.lineTotal.plus(item.shippingAmount).toFixed(2)}</p>}
      {inactive ? null : item.deliveredAt ? <p>Delivered {stamp(item.deliveredAt)}</p> : item.expectedDeliveryAt ?
        <p>Expected delivery {item.expectedDeliveryAt.toISOString().slice(0,10)}</p> :
        item.deliveryMaxDays && <p>Delivery in {item.deliveryMinDays ?? 1}–{item.deliveryMaxDays} days</p>}
      <ol className="border-l border-orange-300 pl-3 text-stone-600">
        {item.events.map(event => <li key={event.version}>{stamp(event.createdAt)} · {event.role} · {
          event.previous === event.status ? 'Cash collected' : label(event.previous) + ' → ' + label(event.status)}
          {event.reason && ' · ' + event.reason}</li>)}
      </ol>
      {collection && <p>Cash received {collection.amount.toFixed(2)} · {stamp(collection.receivedAt)}</p>}
      {role !== 'admin' && ready && <OrderActions key={item.version} merchant={merchant} orderId={orderId}
        itemId={item.id} version={item.version} options={actions} />}
    </>}
  </div>
}
