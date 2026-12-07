import { NextResponse } from 'next/server'
import { getSession } from '@/lib/auth'
import { prisma } from '@/lib/db'

export const dynamic = 'force-dynamic'
export async function GET() {
  const session = await getSession()
  if (!session?.username) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const products = await prisma.digitalProduct.findMany({ orderBy: [{ status: 'asc' }, { createdAt: 'desc' }], include: { merchant: { select: { storeName: true, businessName: true, user: { select: { email: true, phone: true } } } } } })
  return NextResponse.json({ products })
}
