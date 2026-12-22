import { changeLine } from '@/lib/store/fulfillment'

export function POST(request: Request, { params }: { params: { orderId: string } }) {
  return changeLine(request, params.orderId)
}
