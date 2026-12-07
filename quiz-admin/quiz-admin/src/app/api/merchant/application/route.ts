import { NextResponse } from 'next/server'
import { getUserSession } from '@/lib/auth'
import { prisma } from '@/lib/db'

function slugify(value: string) {
  return value.toLowerCase().trim().normalize('NFKD')
    .replace(/[\\u0300-\\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
}

export async function GET() {
  const session = await getUserSession()
  if (!session || typeof session.userId !== 'string') {
    return NextResponse.json({ error: 'Sign in required' }, { status: 401 })
  }
  const merchant = await prisma.merchant.findUnique({
    where: { userId: session.userId },
    select: {
      id: true, storeName: true, storeSlug: true, businessName: true,
      description: true, supportEmail: true, supportPhone: true, websiteUrl: true,
      status: true, salesChannel: true, businessType: true, commissionRate: true,
      rejectionReason: true, reviewedAt: true, createdAt: true,
    },
  })
  return NextResponse.json({ merchant })
}

export async function POST(request: Request) {
  const session = await getUserSession()
  if (!session || typeof session.userId !== 'string') {
    return NextResponse.json({ error: 'Sign in required' }, { status: 401 })
  }

  try {
    const body = await request.json()
    const storeName = typeof body.storeName === 'string' ? body.storeName.trim() : ''
    const businessName = typeof body.businessName === 'string' ? body.businessName.trim() : ''
    const description = typeof body.description === 'string' ? body.description.trim() : ''
    const supportEmail = typeof body.supportEmail === 'string' ? body.supportEmail.trim().toLowerCase() : ''
    const supportPhone = typeof body.supportPhone === 'string' ? body.supportPhone.trim() : ''
    const websiteUrl = typeof body.websiteUrl === 'string' ? body.websiteUrl.trim() : ''
    const salesChannel = ['DIRECT', 'CHECKOUT', 'BOTH'].includes(body.salesChannel) ? body.salesChannel : 'BOTH'

    if (storeName.length < 3 || storeName.length > 60) {
      return NextResponse.json({ error: 'Store name must be between 3 and 60 characters.' }, { status: 400 })
    }
    if (businessName.length < 2 || businessName.length > 100) {
      return NextResponse.json({ error: 'Please enter a valid business or creator name.' }, { status: 400 })
    }
    if (description.length > 1000) {
      return NextResponse.json({ error: 'Description must be 1,000 characters or fewer.' }, { status: 400 })
    }
    if (supportEmail && !/^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$/.test(supportEmail)) {
      return NextResponse.json({ error: 'Please enter a valid support email.' }, { status: 400 })
    }
    if (websiteUrl) {
      try {
        const url = new URL(websiteUrl)
        if (!['http:', 'https:'].includes(url.protocol)) throw new Error('Invalid protocol')
      } catch {
        return NextResponse.json({ error: 'Website URL must start with http:// or https://.' }, { status: 400 })
      }
    }
    if (body.acceptTerms !== true) {
      return NextResponse.json({ error: 'Please accept the merchant terms to continue.' }, { status: 400 })
    }

    const existing = await prisma.merchant.findUnique({ where: { userId: session.userId } })
    if (existing) {
      return NextResponse.json({ error: 'You already have a merchant application.', merchant: existing }, { status: 409 })
    }

    const baseSlug = slugify(storeName)
    if (!baseSlug) return NextResponse.json({ error: 'Please choose a different store name.' }, { status: 400 })
    const storeSlug = `${baseSlug}-${session.userId.slice(-6).toLowerCase()}`

    const merchant = await prisma.merchant.create({
      data: {
        userId: session.userId,
        storeName,
        storeSlug,
        businessName,
        description: description || null,
        supportEmail: supportEmail || null,
        supportPhone: supportPhone || null,
        websiteUrl: websiteUrl || null,
        salesChannel,
        businessType: 'DIGITAL',
        status: 'PENDING',
        termsAcceptedAt: new Date(),
      },
      select: { id: true, storeName: true, storeSlug: true, status: true, salesChannel: true, createdAt: true },
    })

    return NextResponse.json({ success: true, merchant }, { status: 201 })
  } catch (error) {
    if (error && typeof error === 'object' && 'code' in error && error.code === 'P2002') {
      return NextResponse.json({ error: 'This store name is already in use. Please choose another.' }, { status: 409 })
    }
    console.error('merchant application error', error)
    return NextResponse.json({ error: 'Unable to submit your application right now.' }, { status: 500 })
  }
}
