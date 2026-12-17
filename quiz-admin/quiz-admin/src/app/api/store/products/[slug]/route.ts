import { NextResponse } from 'next/server'
import { prisma } from '@/lib/db'

export const dynamic = 'force-dynamic'

export async function GET(_request: Request, context: { params: { slug: string } }) {
  const product = await prisma.digitalProduct.findFirst({
    where: {
      slug: context.params.slug,
      status: 'APPROVED',
      salesChannel: { in: ['CHECKOUT', 'BOTH'] },
      merchant: { status: 'APPROVED' },
    },
    select: {
      id: true, title: true, slug: true, description: true,
      category: true, price: true, currency: true, coverImageUrl: true,
      productType: true, deliveryMinDays: true, deliveryMaxDays: true,
      codAvailable: true,
      merchant: { select: { storeName: true, storeSlug: true } },
    },
  })
  if (!product) return NextResponse.json({ error: 'Product not found' }, { status: 404 })
  return NextResponse.json({ product })
}
