import { NextResponse } from 'next/server'
import { getSession } from '@/lib/auth'
import { prisma } from '@/lib/db'
import { acceptsMerchantWrite } from '@/lib/store/merchants'
import { galleryUrls, latestRevision, listingFields, reviewListing } from '@/lib/store/catalog'

const fail = (error: string, status = 400) => NextResponse.json({ error }, { status })

export async function PATCH(request: Request, { params }: { params: { id: string } }) {
  const reviewer = (await getSession())?.username
  if (typeof reviewer !== 'string') return fail('Unauthorized', 401)
  if (!acceptsMerchantWrite(request)) return fail('Invalid request', 403)
  const body = await request.json().catch(() => null)
  const status: unknown = body?.status
  if (status !== 'APPROVED' && status !== 'REJECTED' && status !== 'ARCHIVED') return fail('Invalid action.')
  const reason: string = typeof body.rejectionReason === 'string' ? body.rejectionReason.trim() : ''
  if (status === 'REJECTED' && (reason.length < 5 || reason.length > 1000))
    return fail('Enter a rejection reason of 5–1,000 characters.')
  try {
    const current = await prisma.digitalProduct.findUnique({
      where: { id: params.id }, include: { revisions: latestRevision },
    })
    if (!current) return fail('Product not found.', 404)
    const revision = current.revisions[0]
    if (current.editVersion !== body.editVersion || current.status === 'ARCHIVED')
      return fail('The product has changed. Refresh before reviewing.', 409)
    if (status !== 'ARCHIVED' && (revision ?? current).status !== 'PENDING_REVIEW')
      return fail('Only pending submissions can be reviewed.', 409)
    if (status === 'APPROVED' && current.productType === 'DIGITAL' && !(revision ?? current).storageKey)
      return fail('A digital file is required.', 409)
    const decision = {
      status, reviewedBy: reviewer, reviewedAt: new Date(),
      rejectionReason: status === 'REJECTED' ? reason : null,
    } as const
    const publishing = revision && status === 'APPROVED' ? {
      ...listingFields(revision), publishedId: revision.id,
      coverImageUrl: galleryUrls(revision)[0] ?? revision.coverImageUrl,
    } : {}
    // Rejection of an edit must not unpublish the previously approved version.
    const keepLive = current.status === 'APPROVED' && status === 'REJECTED'
    const updated = await prisma.digitalProduct.update({
      where: {
        id: current.id, editVersion: current.editVersion,
        ...(status === 'APPROVED' ? { merchant: { status: 'APPROVED' } } : {}),
      },
      data: {
        editVersion: { increment: 1 }, ...publishing, ...(keepLive ? {} : decision),
        ...(revision && status !== 'ARCHIVED' ? {
          revisions: { update: { where: { id: revision.id, status: 'PENDING_REVIEW' }, data: decision } },
        } : {}),
      },
      include: { revisions: latestRevision },
    })
    return NextResponse.json({ success: true, product: reviewListing(updated) })
  } catch (error) {
    if (error && typeof error === 'object' && 'code' in error && error.code === 'P2025')
      return fail('Merchant inactive or submission changed. Refresh before reviewing.', 409)
    return fail('Unable to update product.', 500)
  }
}
