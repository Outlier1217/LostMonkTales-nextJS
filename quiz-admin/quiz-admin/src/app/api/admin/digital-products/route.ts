import { NextResponse } from 'next/server'
import { getSession } from '@/lib/auth'
import { moderationQueue } from '@/lib/store/catalog'

export const dynamic = 'force-dynamic'
export async function GET() {
  const session = await getSession()
  if (!session?.username) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const products = await moderationQueue()
  return NextResponse.json({ products })
}
