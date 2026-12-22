import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { getSession, getUserSession } from '@/lib/auth'
import { prisma } from '@/lib/db'
import { productStorageRoot } from '@/lib/lm-store-storage'

export const dynamic = 'force-dynamic'

export async function GET(_: Request, { params }: { params: { revision: string; index: string } }) {
  const missing = () => new Response(null, { status: 404 })
  if (!/^[0-5]$/.test(params.index)) return missing()
  const revision = await prisma.productRevision.findUnique({
    where: { id: params.revision },
    select: { imageKeys: true, status: true, product: { select: {
      publishedId: true, status: true, salesChannel: true,
      merchant: { select: { status: true, userId: true } },
    } } },
  })
  if (!revision) return missing()
  const { product } = revision
  const live = product.publishedId === params.revision && revision.status === 'APPROVED'
    && product.status === 'APPROVED' && product.merchant.status === 'APPROVED' && product.salesChannel !== 'DIRECT'
  if (!live) {
    const owner = product.merchant.status === 'APPROVED' && (await getUserSession())?.userId === product.merchant.userId
    if (!owner && !(await getSession())?.username) return missing()
  }
  const key = revision.imageKeys[Number(params.index)]
  if (!key || !/^[a-f0-9-]{36}\.webp$/.test(key)) return missing()
  try {
    const image = await readFile(path.join(productStorageRoot(), key))
    return new Response(new Uint8Array(image), { headers: {
      'Content-Type': 'image/webp', 'Cache-Control': 'private, no-store',
      'X-Content-Type-Options': 'nosniff', 'Content-Security-Policy': "default-src 'none'",
    } })
  } catch { return missing() }
}
