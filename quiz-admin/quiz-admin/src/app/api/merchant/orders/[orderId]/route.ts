import { orderApi } from '@/lib/store/history'

export const dynamic = 'force-dynamic'
export function GET(request: Request, { params }: { params: { orderId: string } }) {
  return orderApi('merchant', request, params.orderId)
}
