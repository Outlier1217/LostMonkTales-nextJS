import { download } from '@/lib/store/downloads'

export const dynamic = 'force-dynamic'
export function HEAD() { return new Response(null, { status: 405 }) }
export function GET(_request: Request, { params }: { params: { orderId: string } }) {
  return download(params.orderId, true)
}
