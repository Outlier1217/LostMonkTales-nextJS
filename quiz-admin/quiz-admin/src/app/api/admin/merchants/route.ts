import { NextResponse } from 'next/server'
import { getSession } from '@/lib/auth'
import { prisma } from '@/lib/db'

export async function GET() {
  const session = await getSession()
  if (!session?.username) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const merchants = await prisma.merchant.findMany({
    orderBy: [{ status: 'asc' }, { createdAt: 'desc' }],
    include: {
      applications: { orderBy: { revision: 'desc' }, include: { reviews: { orderBy: { reviewedAt: 'desc' } } } },

      user: { select: { id: true, email: true, phone: true, createdAt: true } },
    },
  })
  return NextResponse.json({ merchants }, { headers: { 'Cache-Control': 'private, no-store' } })
}
