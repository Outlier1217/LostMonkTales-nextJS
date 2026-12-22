import { orderApi } from '@/lib/store/history'

export const dynamic = 'force-dynamic'
export function GET(request: Request) {
  return orderApi('merchant', request)
}
