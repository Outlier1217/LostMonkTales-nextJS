import { OrderTracking, stamp } from '@/components/OrderTracking'
import Link from 'next/link'
import { notFound, redirect } from 'next/navigation'
import { getUserSession } from '@/lib/auth'
import { readCustomerOrder } from '@/lib/store/orders'

export const dynamic = 'force-dynamic'

type Props = {
  params: { orderId: string }
  searchParams: { source?: string | string[] }
}

export default async function PurchasedProductPage({ params, searchParams }: Props) {
  const { source } = searchParams
  if (source !== undefined && source !== 'store' && source !== 'legacy') notFound()
  const path = '/store/orders/' + encodeURIComponent(params.orderId)
  const session = await getUserSession()
  if (typeof session?.userId !== 'string') {
    const next = source ? path + '?source=' + source : path
    redirect('/store?auth=signin&next=' + encodeURIComponent(next))
  }

  const result = await readCustomerOrder(session.userId, params.orderId, source)
  if (!result) notFound()

  return (
    <main className="lm-page">
      <div className="section-shell py-16">
        <div className="mx-auto max-w-xl rounded-3xl border border-[#eadbc0] bg-white/80 p-8">
          <p className="text-xs uppercase tracking-widest text-[#a65a12]">LM Store order</p>
          {result.kind === 'ambiguous' ? (
            <>
              <h1 className="lm-display mt-3 text-3xl">Choose your purchase</h1>
              <Link className="mt-4 block underline" href={path + '?source=store'}>Cart order</Link>
              <Link className="mt-4 block underline" href={path + '?source=legacy'}>Earlier digital purchase</Link>
            </>
          ) : result.kind === 'legacy' ? (
            <>
              <h1 className="lm-display mt-3 text-3xl">{result.order.title}</h1>
              <p>{result.order.storeName} · {result.order.currency} {result.order.amount} · {stamp(result.order.createdAt)}</p>
              {result.order.status === 'PAID' ? (
                <>
                  <p className="mt-4 text-sm text-emerald-700">Payment verified. Your digital product is ready.</p>
                  <a href={'/api/store/download/' + encodeURIComponent(result.order.id)}
                    className="mt-6 inline-flex rounded-full bg-[#171310] px-6 py-3 text-sm font-semibold text-white">
                    Download your purchase
                  </a>
                </>
              ) : (
                <p className="mt-4 text-sm">Order status: {result.order.status}
                  {result.order.status === 'PENDING' && '. If payment was completed, refresh this page after webhook confirmation.'}
                </p>
              )}
            </>
          ) : (
            <CartOrder order={result.order} />
          )}
          <Link href="/profile/orders" className="mt-6 block text-sm underline">All orders and downloads</Link>
          <Link href="/store" className="mt-6 block text-sm underline">Return to LM Store</Link>
        </div>
      </div>
    </main>
  )
}

type Purchase = NonNullable<Awaited<ReturnType<typeof readCustomerOrder>>>

function CartOrder({ order }: { order: Extract<Purchase, { kind: 'store' }>['order'] }) {
  const expired = order.paymentStatus === 'PENDING' && order.reservationUntil && order.reservationUntil <= new Date()
  const discount = order.items.reduce((sum, item) => sum.plus(item.discountAmount), order.total.minus(order.total))
  const amount = (value: typeof order.total) => order.currency + ' ' + value.toFixed(2)
  return (
    <>
      <h1 className="lm-display mt-3 text-3xl">Order {order.status.toLowerCase().replaceAll('_', ' ')}</h1>
      <p className="mt-2 break-all text-sm">{order.id}</p>
      <p className="mt-4 text-sm">
        {order.paymentMethod === 'COD' ? 'Cash on delivery' : 'Razorpay'} · {order.paymentStatus === 'PAID' ? 'Payment verified' : 'Payment ' + order.paymentStatus.toLowerCase().replace(/^cod_/, '')}
      </p>
      {order.captureReview && <p>Payment received. Your order needs a stock review before confirmation. Please do not pay again.</p>}
      {expired && <p>The stock hold expired. If you paid, wait for payment verification before ordering again.</p>}
      {order.paymentStatus === 'PENDING' && !expired && <p>Refresh this page after payment confirmation.</p>}
      {order.paymentStatus === 'FAILED' && <p>Payment failed. Check your payment status before retrying from the cart.</p>}
      <p>Created {stamp(order.createdAt)}</p>
      {order.paidAt && <p>Paid {stamp(order.paidAt)}</p>}
      {order.recipientName && <p className="mt-3 text-sm">{[order.recipientName, order.recipientPhone, order.addressLine1,
        order.addressLine2, order.city, order.state, order.postalCode, order.country].filter(Boolean).join(', ')}</p>}
      <ul className="my-5 divide-y border-y">
        {order.items.map(item => (
          <li key={item.id} className="flex flex-wrap justify-between gap-3 py-3">
            <div>
              <p className="font-semibold">{item.title}</p>
              <p className="text-sm">{item.productType === 'DIGITAL' ? 'Digital' : 'Physical'} · Qty {item.quantity}</p>
            </div>
            <span>{amount(item.lineTotal)}</span>
            <OrderTracking role="store" orderId={order.id} item={item} cod={order.paymentMethod === 'COD'}
              ready={!order.captureReview && ['PAID','COD_PENDING'].includes(order.paymentStatus) &&
                !['PENDING','CANCELLED','FAILED','REFUNDED'].includes(order.status)} />
          </li>
        ))}
      </ul>
      {discount.gt(0) && <p>Discount included {amount(discount)}</p>}
      <p>Subtotal {amount(order.subtotal)}</p>
      <p>Shipping {amount(order.shippingFee)}</p>
      <p className="font-semibold">Original order total {amount(order.total)}</p>
    </>
  )
}
