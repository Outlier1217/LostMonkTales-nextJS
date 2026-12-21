import { randomUUID } from 'node:crypto'
import { unlink, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { DigitalProductCategory, StoreProductType } from '@prisma/client'
import { NextResponse } from 'next/server'
import { getUserSession } from '@/lib/auth'
import { prisma } from '@/lib/db'
import { assertProductStorageCapacity, prepareProductStorage, productFileTypes, productMaxFileSize } from '@/lib/lm-store-storage'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const digitalCategories: DigitalProductCategory[] = ['EBOOK', 'TEMPLATE', 'DESIGN_ASSET', 'SOFTWARE', 'DOCUMENT', 'OTHER']
const physicalCategories: DigitalProductCategory[] = ['PHYSICAL_GOODS', 'CLOTHING', 'HOME_LIVING', 'ELECTRONICS', 'ACCESSORIES', 'OTHER']

function slugify(value: string) {
  return value.toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 70)
}
function safeFileName(value: string, extension: string) {
  return value.split('').map(character => /[a-zA-Z0-9._ -]/.test(character) ? character : '_').join('').slice(0, 180) || 'digital-product.' + extension
}

export async function GET() {
  const session = await getUserSession()
  if (typeof session?.userId !== 'string') return NextResponse.json({ error: 'Sign in required' }, { status: 401 })
  const merchant = await prisma.merchant.findUnique({
    where: { userId: session.userId },
    select: { id: true, status: true, businessType: true },
  })
  if (!merchant) return NextResponse.json({ error: 'Merchant account not found' }, { status: 404 })
  if (merchant.status !== 'APPROVED') return NextResponse.json({ error: 'Approved merchant required' }, { status: 403 })
  const products = await prisma.digitalProduct.findMany({
    where: { merchantId: merchant.id },
    orderBy: { createdAt: 'desc' },
    select: {
      id: true, title: true, category: true, productType: true, price: true,
      currency: true, status: true, rejectionReason: true, fileSize: true,
      deliveryMinDays: true, deliveryMaxDays: true, codAvailable: true, createdAt: true,
    },
  })
  return NextResponse.json({ merchantStatus: merchant.status, businessType: merchant.businessType, products })
}

export async function POST(request: Request) {
  const session = await getUserSession()
  if (typeof session?.userId !== 'string') return NextResponse.json({ error: 'Sign in required' }, { status: 401 })
  let storedPath: string | null = null

  try {
    const merchant = await prisma.merchant.findUnique({
      where: { userId: session.userId },
      select: { id: true, status: true, businessType: true },
    })
    if (!merchant || merchant.status !== 'APPROVED') {
      return NextResponse.json({ error: 'Only approved merchants can submit products.' }, { status: 403 })
    }

    const form = await request.formData()
    const title = String(form.get('title') || '').trim()
    const description = String(form.get('description') || '').trim()
    const category = String(form.get('category') || '')
    const priceText = String(form.get('price') || '')
    const productType = String(form.get('productType') || 'DIGITAL')
    const deliveryMinDays = productType === 'PHYSICAL' ? Number(form.get('deliveryMinDays')) : null
    const deliveryMaxDays = productType === 'PHYSICAL' ? Number(form.get('deliveryMaxDays')) : null
    const codAvailable = productType === 'PHYSICAL' && String(form.get('codAvailable')) === 'true'
    const coverImageUrl = String(form.get('coverImageUrl') || '').trim() || null
    const file = form.get('file')
    const price = Number(priceText)

    if (title.length < 3 || title.length > 100) return NextResponse.json({ error: 'Title must be 3–100 characters.' }, { status: 400 })
    if (description.length < 20 || description.length > 5000) return NextResponse.json({ error: 'Description must be 20–5,000 characters.' }, { status: 400 })
    if (productType !== 'DIGITAL' && productType !== 'PHYSICAL') return NextResponse.json({ error: 'Choose a valid product type.' }, { status: 400 })
    if (productType === 'DIGITAL' && merchant.businessType === 'PHYSICAL') return NextResponse.json({ error: 'Your merchant account is approved for physical products only.' }, { status: 403 })
    if (productType === 'PHYSICAL' && merchant.businessType === 'DIGITAL') return NextResponse.json({ error: 'Your merchant account is approved for digital products only.' }, { status: 403 })

    const allowedCategories = productType === 'DIGITAL' ? digitalCategories : physicalCategories
    if (!allowedCategories.includes(category as DigitalProductCategory)) {
      return NextResponse.json({ error: 'Choose a category valid for this product type.' }, { status: 400 })
    }
    if (!Number.isFinite(price) || price < 1 || price > 10000000 || !/^\d{1,8}(\.\d{1,2})?$/.test(priceText)) {
      return NextResponse.json({ error: 'Enter a valid price of at least ₹1 with up to two decimal places.' }, { status: 400 })
    }

    if (productType === 'PHYSICAL') {
      if (!Number.isInteger(deliveryMinDays) || !Number.isInteger(deliveryMaxDays) ||
          deliveryMinDays! < 1 || deliveryMaxDays! < deliveryMinDays! || deliveryMaxDays! > 90) {
        return NextResponse.json({ error: 'Physical products require a valid delivery window between 1 and 90 days.' }, { status: 400 })
      }
      if (file instanceof File && file.size > 0) {
        return NextResponse.json({ error: 'Physical products do not need a digital download file.' }, { status: 400 })
      }
      if (coverImageUrl && !/^https:\/\//i.test(coverImageUrl) && !coverImageUrl.startsWith('/')) {
        return NextResponse.json({ error: 'Product image must be an HTTPS URL or a site-local path.' }, { status: 400 })
      }
    } else if (!(file instanceof File) || !productFileTypes[file.type] || file.size < 1 || file.size > productMaxFileSize()) {
      return NextResponse.json({ error: 'Digital products require a supported file: PDF, ZIP, Office documents, EPUB or TXT.' }, { status: 400 })
    }

    let storageKey: string | null = null
    let originalFileName: string | null = null
    let mimeType: string | null = null
    let extension: string | null = null
    let fileSize: number | null = null

    if (productType === 'DIGITAL' && file instanceof File) {
      const root = await prepareProductStorage()
      await assertProductStorageCapacity(root, file.size)
      extension = productFileTypes[file.type]
      storageKey = randomUUID() + '.' + extension
      storedPath = path.join(root, storageKey)
      await writeFile(storedPath, Buffer.from(await file.arrayBuffer()), { flag: 'wx', mode: 0o640 })
      originalFileName = safeFileName(file.name, extension)
      mimeType = file.type
      fileSize = file.size
    }

    const slug = slugify(title) + '-' + randomUUID().slice(0, 8)
    const product = await prisma.digitalProduct.create({
      data: {
        merchantId: merchant.id,
        title,
        slug,
        description,
        category: category as DigitalProductCategory,
        price,
        currency: 'INR',
        salesChannel: 'CHECKOUT',
        productType: productType as StoreProductType,
        deliveryMinDays,
        deliveryMaxDays,
        codAvailable,
        coverImageUrl,
        status: 'PENDING_REVIEW',
        originalFileName,
        storageKey,
        mimeType,
        extension,
        fileSize,
      },
      select: {
        id: true, title: true, category: true, productType: true, price: true,
        currency: true, status: true, deliveryMinDays: true, deliveryMaxDays: true,
        codAvailable: true, createdAt: true,
      },
    })
    return NextResponse.json({ success: true, product }, { status: 201 })
  } catch (error) {
    if (storedPath) await unlink(storedPath).catch(() => undefined)
    console.error('LM Store product submission failed', error)
    return NextResponse.json({ error: error instanceof Error ? error.message : 'Unable to submit product.' }, { status: 500 })
  }
}
