import { OrderHistory } from '@/components/OrderHistory'

export const dynamic = 'force-dynamic'
export default function Orders({ searchParams }: { searchParams: { after?: string; review?: string } }) {
  return <OrderHistory role="merchant" query={searchParams} />
}
