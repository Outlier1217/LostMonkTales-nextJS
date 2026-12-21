import { prisma } from "@/lib/db"
import { Prisma } from "@prisma/client"
import type { DigitalProduct, ProductRevision } from '@prisma/client'

export const latestRevision = { orderBy: { version: 'desc' }, take: 1 } satisfies Prisma.ProductRevisionFindManyArgs

export const publicProduct = {
  status: 'APPROVED', merchant: { status: 'APPROVED' }, salesChannel: { in: ['CHECKOUT', 'BOTH'] },
} satisfies Prisma.DigitalProductWhereInput

export const publicDetails = {
  listPrice: true, discount: true, stock: true, weightGrams: true, lengthMm: true,
  widthMm: true, heightMm: true, shippingCharge: true, returnInfo: true, downloadInfo: true,
  fileSize: true, extension: true, id: true, imageKeys: true,
} satisfies Prisma.ProductRevisionSelect

export function galleryUrls(revision: Pick<ProductRevision, 'id' | 'imageKeys'>) {
  return revision.imageKeys.map((_, index) => '/api/store/images/' + revision.id + '/' + index)
}

export function publicListing<T extends { published: Prisma.ProductRevisionGetPayload<{ select: typeof publicDetails }> | null }>(product: T) {
  const { published, ...listing } = product
  if (!published) return { ...listing, details: null }
  const { imageKeys, id, ...details } = published
  return { ...listing, details: { ...details, images: galleryUrls({ imageKeys, id }) } }
}

export function reviewListing(p: DigitalProduct & { revisions: ProductRevision[] }) {
  const r = p.revisions[0]
  const item = r ?? p
  return {
    id: p.id, slug: p.slug, productType: p.productType, currency: p.currency,
    editVersion: p.editVersion, createdAt: p.createdAt, live: p.status === 'APPROVED',
    title: item.title, description: item.description, category: item.category,
    status: p.status === 'ARCHIVED' ? p.status : item.status, rejectionReason: item.rejectionReason,
    listPrice: r?.listPrice ?? p.price, discount: r?.discount ?? 0,
    price: r ? r.listPrice.minus(r.discount) : p.price,
    coverImageUrl: item.coverImageUrl, images: r ? galleryUrls(r) : [],
    stock: r?.stock, weightGrams: r?.weightGrams, lengthMm: r?.lengthMm,
    widthMm: r?.widthMm, heightMm: r?.heightMm, shippingCharge: r?.shippingCharge,
    deliveryMinDays: item.deliveryMinDays, deliveryMaxDays: item.deliveryMaxDays,
    codAvailable: item.codAvailable, returnInfo: r?.returnInfo, downloadInfo: r?.downloadInfo,
    originalFileName: item.originalFileName, fileSize: item.fileSize, mimeType: item.mimeType,
    extension: item.extension, reviewedAt: item.reviewedAt, submittedAt: item.createdAt,
  }
}

// Only this projection is used by existing store and checkout readers.
export function listingFields(r: Prisma.ProductRevisionUncheckedCreateWithoutProductInput) {
  return {
    title: r.title, description: r.description, category: r.category,
    price: new Prisma.Decimal(String(r.listPrice)).minus(String(r.discount)),
    codAvailable: r.codAvailable, deliveryMinDays: r.deliveryMinDays, deliveryMaxDays: r.deliveryMaxDays,
    originalFileName: r.originalFileName, storageKey: r.storageKey, mimeType: r.mimeType,
    extension: r.extension, fileSize: r.fileSize,
  }
}

export async function moderationQueue() {
  const products = await prisma.digitalProduct.findMany({
    orderBy: { updatedAt: 'desc' },
    include: {
      revisions: latestRevision,
      merchant: { select: { status: true, storeName: true, businessName: true, user: { select: { email: true, phone: true } } } },
    },
  })
  return products.map(p => ({ ...reviewListing(p), merchant: p.merchant }))
    .sort((a, b) => Number(b.status === 'PENDING_REVIEW') - Number(a.status === 'PENDING_REVIEW'))
}
