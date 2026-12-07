import { NextResponse } from 'next/server'
import { prisma } from '@/lib/db'
export const dynamic = 'force-dynamic'
export async function GET() {
  const products = await prisma.digitalProduct.findMany({ where: { status: 'APPROVED', salesChannel: { in: ['CHECKOUT','BOTH'] }, merchant: { status: 'APPROVED' } }, orderBy: { createdAt: 'desc' }, select: { id: true, title: true, slug: true, description: true, category: true, price: true, currency: true, coverImageUrl: true, merchant: { select: { storeName: true, storeSlug: true } } } })
  return NextResponse.json({ products })
}
