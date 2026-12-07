import { randomUUID } from 'node:crypto'
import { unlink, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { NextResponse } from 'next/server'
import { getUserSession } from '@/lib/auth'
import { prisma } from '@/lib/db'
import { assertProductStorageCapacity, prepareProductStorage, productFileTypes, productMaxFileSize } from '@/lib/lm-store-storage'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
const categories = ['EBOOK', 'TEMPLATE', 'DESIGN_ASSET', 'SOFTWARE', 'DOCUMENT', 'OTHER'] as const
const channels = ['DIRECT', 'CHECKOUT', 'BOTH'] as const
function slugify(value: string) { return value.toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 70) }

export async function GET() {
  const session = await getUserSession()
  if (typeof session?.userId !== 'string') return NextResponse.json({ error: 'Sign in required' }, { status: 401 })
  const merchant = await prisma.merchant.findUnique({ where: { userId: session.userId }, select: { id: true, status: true } })
  if (!merchant) return NextResponse.json({ error: 'Merchant account not found' }, { status: 404 })
  const products = await prisma.digitalProduct.findMany({ where: { merchantId: merchant.id }, orderBy: { createdAt: 'desc' }, select: { id: true, title: true, category: true, price: true, currency: true, salesChannel: true, status: true, rejectionReason: true, fileSize: true, createdAt: true } })
  return NextResponse.json({ merchantStatus: merchant.status, products })
}

export async function POST(request: Request) {
  const session = await getUserSession()
  if (typeof session?.userId !== 'string') return NextResponse.json({ error: 'Sign in required' }, { status: 401 })
  let storedPath: string | null = null
  try {
    const merchant = await prisma.merchant.findUnique({ where: { userId: session.userId }, select: { id: true, status: true, salesChannel: true } })
    if (!merchant || merchant.status !== 'APPROVED') return NextResponse.json({ error: 'Only approved merchants can submit products.' }, { status: 403 })
    const form = await request.formData()
    const title = String(form.get('title') || '').trim()
    const description = String(form.get('description') || '').trim()
    const category = String(form.get('category') || '')
    const priceText = String(form.get('price') || '')
    const salesChannel = String(form.get('salesChannel') || merchant.salesChannel)
    const file = form.get('file')
    const price = Number(priceText)
    if (title.length < 3 || title.length > 100) return NextResponse.json({ error: 'Title must be 3–100 characters.' }, { status: 400 })
    if (description.length < 20 || description.length > 5000) return NextResponse.json({ error: 'Description must be 20–5,000 characters.' }, { status: 400 })
    if (!categories.includes(category as typeof categories[number])) return NextResponse.json({ error: 'Choose a valid product category.' }, { status: 400 })
    if (!Number.isFinite(price) || price < 0 || price > 10000000 || !/^\d{1,8}(\.\d{1,2})?$/.test(priceText)) return NextResponse.json({ error: 'Enter a valid price with up to two decimal places.' }, { status: 400 })
    if (!channels.includes(salesChannel as typeof channels[number]) || (merchant.salesChannel !== 'BOTH' && salesChannel !== merchant.salesChannel)) return NextResponse.json({ error: 'The selected sales channel is not enabled for your merchant account.' }, { status: 400 })
    if (!(file instanceof File) || !productFileTypes[file.type] || file.size < 1 || file.size > productMaxFileSize()) return NextResponse.json({ error: 'Unsupported file. Allowed: PDF, ZIP, Office documents, EPUB and TXT, within the upload limit.' }, { status: 400 })
    const root = await prepareProductStorage()
    await assertProductStorageCapacity(root, file.size)
    const extension = productFileTypes[file.type]
    const storageKey = randomUUID() + '.' + extension
    storedPath = path.join(root, storageKey)
    await writeFile(storedPath, Buffer.from(await file.arrayBuffer()), { flag: 'wx', mode: 0o640 })
    const baseSlug = slugify(title)
    const slug = baseSlug + '-' + randomUUID().slice(0, 8)
    const safeOriginalName = file.name.split('').map((character) => /[a-zA-Z0-9._ -]/.test(character) ? character : '_').join('').slice(0, 180) || 'digital-product.' + extension
    const product = await prisma.digitalProduct.create({
      data: {
        merchantId: merchant.id,
        title,
        slug,
        description,
        category: category as typeof categories[number],
        price,
        currency: 'INR',
        salesChannel: salesChannel as typeof channels[number],
        status: 'PENDING_REVIEW',
        originalFileName: safeOriginalName,
        storageKey,
        mimeType: file.type,
        extension,
        fileSize: file.size,
      },
      select: {
        id: true,
        title: true,
        category: true,
        price: true,
        currency: true,
        salesChannel: true,
        status: true,
        createdAt: true,
      },
    })
    return NextResponse.json({ success: true, product }, { status: 201 })
  } catch (error) {
    if (storedPath) await unlink(storedPath).catch(() => undefined)
    console.error('LM Store product submission failed', error)
    return NextResponse.json({ error: error instanceof Error ? error.message : 'Unable to submit product.' }, { status: 500 })
  }
}
