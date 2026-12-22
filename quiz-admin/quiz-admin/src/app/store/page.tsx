export const dynamic = 'force-dynamic'
import { prisma } from '@/lib/db'
import StoreClient from './StoreClient'
import MarketplaceProducts from './MarketplaceProducts'
export default async function StorePage() {
  const [artworks, categories] = await Promise.all([
    prisma.artwork.findMany({ where: { isPublished: true }, orderBy: { createdAt: 'desc' }, include: { category: true } }),
    prisma.artCategory.findMany({ orderBy: { name: 'asc' } }),
  ])
  return <><StoreClient artworks={artworks} categories={categories} /><div className="lm-page"><div className="section-shell pb-16"><div className="border-t border-[#eadbc0] pt-12"><p className="lm-mono text-xs uppercase tracking-widest text-[#ca6706]">LM Store marketplace</p><h2 className="lm-display mt-3 text-4xl text-[#171310]">Physical and digital products</h2><p className="mt-3 max-w-xl text-sm leading-7 text-[#71665d]">Discover physical goods, eBooks, templates and creative assets from approved LM Store merchants.</p><MarketplaceProducts/></div></div></div></>
}
