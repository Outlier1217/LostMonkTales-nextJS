import Link from 'next/link'
import { redirect } from 'next/navigation'
import { getUserSession } from '@/lib/auth'
import { prisma } from '@/lib/db'
import ProductManager from './ProductManager'

export const dynamic = 'force-dynamic'
export default async function MerchantProductsPage() {
  const session = await getUserSession()
  if (typeof session?.userId !== 'string') redirect('/store?auth=signin&next=/merchant/products')
  const merchant = await prisma.merchant.findUnique({ where: { userId: session.userId }, select: { storeName: true, status: true } })
  if (merchant?.status !== 'APPROVED') redirect('/merchant/register')
  return <main className="lm-page"><div className="section-shell py-12 md:py-16"><div className="mx-auto max-w-4xl"><p className="lm-mono text-xs uppercase tracking-[0.16em] text-[#ca6706]">Merchant centre</p><h1 className="lm-display mt-3 text-4xl text-[#171310] md:text-5xl">Manage products</h1><p className="mt-3 text-sm text-[#71665d]">{merchant.storeName} · {merchant.status}</p><div className="mt-8"><ProductManager /></div><Link href="/merchant/dashboard" className="mt-8 inline-flex text-sm font-semibold underline underline-offset-4">← Merchant dashboard</Link></div></div></main>
}
