import { changeLine } from '@/lib/store/fulfillment'

export function POST(request: Request, { params }: { params: { orderId: string; itemId: string } }) {
  return changeLine(request, params.orderId, params.itemId)
}
