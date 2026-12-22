import { refundRoute } from '@/lib/store/refunds'

export function POST(request: Request, { params }: { params: { orderId: string } }) {
  return refundRoute(request, params.orderId, false)
}
