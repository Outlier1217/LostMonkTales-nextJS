import { publicDetails, publicListing, publicProduct } from '@/lib/store/catalog'
import { NextResponse } from 'next/server'
import { prisma } from '@/lib/db'

export const dynamic = 'force-dynamic'

export async function GET() {
  const products = await prisma.digitalProduct.findMany({
    where: publicProduct,
    orderBy: { createdAt: 'desc' },
    select: {
      published: { select: publicDetails },
      id: true, title: true, slug: true, description: true, category: true,
      price: true, currency: true, coverImageUrl: true, productType: true,
      deliveryMinDays: true, deliveryMaxDays: true, codAvailable: true,
      merchant: { select: { storeName: true, storeSlug: true } },
    },
  })
  return NextResponse.json({ products: products.map(publicListing) })
}
