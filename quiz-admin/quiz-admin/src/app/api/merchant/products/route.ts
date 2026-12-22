import { randomUUID } from 'node:crypto'
import { NextResponse } from 'next/server'
import { getUserSession } from '@/lib/auth'
import { prisma } from '@/lib/db'
import { latestRevision, listingFields, reviewListing } from '@/lib/store/catalog'
import { productInput } from '@/lib/store/product-input'
import { ProductError, ProductUploads, productForm } from '@/lib/store/product-files'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
const include = { revisions: latestRevision }
const fail = (error: string, status: number) => NextResponse.json({ error }, { status })

async function seller() {
  const userId = (await getUserSession())?.userId
  if (typeof userId !== 'string') return fail('Sign in required.', 401)
  const merchant = await prisma.merchant.findUnique({
    where: { userId, status: 'APPROVED' }, select: { id: true, businessType: true, status: true },
  })
  return merchant ?? fail('Approved merchant required.', 403)
}

export async function GET() {
  const merchant = await seller()
  if (merchant instanceof Response) return merchant
  const products = await prisma.digitalProduct.findMany({
    where: { merchantId: merchant.id }, orderBy: { updatedAt: 'desc' }, include,
  })
  return NextResponse.json({ merchantStatus: merchant.status, businessType: merchant.businessType,
    products: products.map(reviewListing) }, { headers: { 'Cache-Control': 'private, no-store' } })
}

export async function POST(request: Request) { return save(request, false) }
export async function PATCH(request: Request) { return save(request, true) }

async function save(request: Request, editing: boolean) {
  const merchant = await seller()
  if (merchant instanceof Response) return merchant
  const origin = request.headers.get('origin')
  if (request.headers.get('sec-fetch-site') === 'cross-site' ||
      (origin && origin !== new URL(request.url).origin && origin !== process.env.NEXT_PUBLIC_SITE_URL))
    return fail('Invalid request origin.', 403)
  const uploads = new ProductUploads()
  let committed = false
  try {
    const form = await productForm(request)
    const merchantId = merchant.id
    const id = String(form.get('id') || '')
    const existing = editing ? await prisma.digitalProduct.findFirst({ where: { id, merchantId }, include }) : null
    if (editing && !existing) return fail('Product not found.', 404)
    const previous = existing?.revisions[0] ?? existing
    if (existing && (String(existing.editVersion) !== form.get('editVersion') ||
        previous?.status === 'PENDING_REVIEW' || existing.status === 'ARCHIVED'))
      return fail('Product changed or cannot be edited. Refresh your products.', 409)
    const { fields, productType, status } = productInput(form)
    if (merchant.businessType !== 'BOTH' && merchant.businessType !== productType)
      return fail('This product type is not enabled for your account.', 403)
    if (existing && existing.productType !== productType) return fail('Product type cannot change.', 400)
    const documents = form.getAll('file').filter((f): f is File => typeof f !== 'string' && !!f.name)
    if (documents.length > 1 || (productType === 'PHYSICAL' && documents.length))
      return fail('Only a digital product accepts one download file.', 400)
    if (documents.length && existing?.storageKey && existing.status === 'APPROVED')
      return fail('Keep the published file for existing buyers. Use a separate listing for a different file.', 409)
    const file = documents.length ? await uploads.document(documents[0]) : {
      storageKey: previous?.storageKey ?? null, originalFileName: previous?.originalFileName ?? null,
      fileSize: previous?.fileSize ?? null, extension: previous?.extension ?? null, mimeType: previous?.mimeType ?? null,
    }
    if (productType === 'DIGITAL' && status === 'PENDING_REVIEW' && !file.storageKey)
      throw new ProductError('Choose a digital file before submitting.')
    const images = form.getAll('images').filter((f): f is File => typeof f !== 'string' && !!f.name)
    const imageKeys = images.length ? await uploads.gallery(images)
      : form.get('clearImages') === 'true' ? [] : existing?.revisions[0]?.imageKeys ?? []
    const version = (existing?.editVersion ?? 0) + 1
    const revision = { id: randomUUID(), version, ...fields, ...file, status, imageKeys }
    const base = {
      ...listingFields(revision), status, rejectionReason: null, reviewedAt: null, reviewedBy: null,
      coverImageUrl: imageKeys.length ? '/api/store/images/' + revision.id + '/0' : fields.coverImageUrl,
    }
    const product = await prisma.$transaction(async tx => {
      const active = await tx.merchant.findUnique({ where: { id: merchantId, status: 'APPROVED' }, select: { id: true } })
      if (!active) throw new ProductError('Approved merchant required.', 403)
      if (existing) {
        return tx.digitalProduct.update({
          where: { id, merchantId, editVersion: existing.editVersion },
          data: {
            ...(existing.status === 'APPROVED' ? {} : base),
            editVersion: version, revisions: { create: revision },
          }, include,
        })
      }
      const slug = fields.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 70) + '-' + randomUUID().slice(0, 8)
      return tx.digitalProduct.create({
        data: { ...base, merchantId, productType, slug, editVersion: version, revisions: { create: revision } },
        include,
      })
    })
    committed = true
    return NextResponse.json({ success: true, product: reviewListing(product) }, { status: editing ? 200 : 201 })
  } catch (error) {
    if (!committed) await uploads.discard()
    if (error instanceof ProductError) return fail(error.message, error.status)
    if (error && typeof error === 'object' && 'code' in error && ['P2025','P2002'].includes(String(error.code)))
      return fail('Product changed. Refresh before saving.', 409)
    return fail('Unable to save this product.', 500)
  }
}
