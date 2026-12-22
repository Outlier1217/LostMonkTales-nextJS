import { NextResponse } from 'next/server'
import { randomUUID } from 'node:crypto'
import { getUserSession } from '@/lib/auth'
import { prisma } from '@/lib/db'
import { acceptsMerchantWrite, ownApplication, validateApplication } from '@/lib/store/merchants'

const fail = (error: string, status: number) => NextResponse.json({ error }, { status })

export async function GET() {
  const session = await getUserSession()
  if (typeof session?.userId !== 'string') return fail('Sign in required', 401)
  return NextResponse.json({ merchant: await ownApplication(session.userId) },
    { headers: { 'Cache-Control': 'private, no-store' } })
}

export async function POST(request: Request) {
  return submit(request, false)
}

export async function PATCH(request: Request) {
  return submit(request, true)
}

async function submit(request: Request, resubmit: boolean) {
  const session = await getUserSession()
  const userId = session?.userId
  if (typeof userId !== 'string') return fail('Sign in required', 401)
  if (!acceptsMerchantWrite(request)) return fail('Invalid request', 403)
  const body = await request.json().catch(() => null)
  if (!body || typeof body !== 'object') return fail('Invalid application.', 400)
  const result = validateApplication(body)
  if (!result.profile) return fail(result.error, 400)
  const { profile, details } = result
  const select = { id: true, storeName: true, storeSlug: true, status: true,
    businessType: true, createdAt: true, reviewVersion: true } as const
  try {
    if (!resubmit) {
      const slug = profile.storeName.toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '')
        .replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'store'
      const merchant = await prisma.merchant.create({
        data: {
          userId, ...profile, storeSlug: slug + '-' + randomUUID().slice(0, 8),
          salesChannel: 'CHECKOUT', status: 'PENDING',
          applications: { create: { ...profile, ...details, revision: 1 } },
        },
        select,
      })
      return NextResponse.json({ success: true, merchant }, { status: 201 })
    }
    const previous = await prisma.merchant.findUnique({
      where: { userId },
      select: { status: true, reviewVersion: true, applications: {
        take: 1, orderBy: { revision: 'desc' }, select: { revision: true },
      } },
    })
    if (previous?.status !== 'REJECTED' || previous.reviewVersion !== body.reviewVersion)
      return fail('Only the latest rejected application can be resubmitted.', 409)
    const merchant = await prisma.merchant.update({
      where: { userId, status: 'REJECTED', reviewVersion: previous.reviewVersion },
      data: {
        ...profile, status: 'PENDING', reviewedBy: null, reviewedAt: null, rejectionReason: null,
        reviewVersion: { increment: 1 },
        applications: { create: { ...profile, ...details, revision: (previous.applications[0]?.revision ?? 0) + 1 } },
      },
      select,
    })
    return NextResponse.json({ success: true, merchant })
  } catch (error) {
    if (error && typeof error === 'object' && 'code' in error &&
        (error.code === 'P2002' || error.code === 'P2025'))
      return fail('An application already exists or has changed. Refresh to see its status.', 409)
    return fail('Unable to submit application.', 500)
  }
}
