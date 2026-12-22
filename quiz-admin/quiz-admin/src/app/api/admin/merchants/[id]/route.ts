import { NextResponse } from 'next/server'
import { getSession } from '@/lib/auth'
import { prisma } from '@/lib/db'
import { acceptsMerchantWrite } from '@/lib/store/merchants'

const fail = (error: string, status = 400) => NextResponse.json({ error }, { status })

export async function PATCH(request: Request, context: { params: { id: string } }) {
  const reviewer = (await getSession())?.username
  if (typeof reviewer !== 'string') return fail('Unauthorized', 401)
  if (!acceptsMerchantWrite(request)) return fail('Invalid request', 403)
  const body = await request.json().catch(() => null)
  if (!body || typeof body !== 'object') return fail('Invalid request.')
  const status: unknown = body.status
  if (status !== undefined && status !== 'APPROVED' && status !== 'REJECTED' && status !== 'SUSPENDED')
    return fail('Invalid decision.')
  const reason = typeof body.rejectionReason === 'string' ? body.rejectionReason.trim() : ''
  if (status === 'REJECTED' && (reason.length < 5 || reason.length > 1000))
    return fail('Enter a rejection reason of 5–1,000 characters.')
  let commissionRate: number | null | undefined
  if (body.commissionRate === null || body.commissionRate === '') commissionRate = null
  else if (body.commissionRate !== undefined) {
    const rate: unknown = body.commissionRate
    if ((typeof rate !== 'string' && typeof rate !== 'number') ||
        !/^\d{1,3}(\.\d{1,2})?$/.test(String(rate)) || Number(rate) > 100)
      return fail('Commission must be between 0 and 100 with up to two decimal places.')
    commissionRate = Number(rate)
  }
  if (!status && commissionRate === undefined) return fail('No changes provided.')
  const id = context.params.id
  const current = await prisma.merchant.findUnique({
    where: { id },
    select: { reviewVersion: true, status: true,
      applications: { take: 1, orderBy: { revision: 'desc' }, select: { id: true } } },
  })
  if (!current) return fail('Application not found.', 404)
  if (current.reviewVersion !== body.reviewVersion)
    return fail('Application changed. Refresh before reviewing.', 409)
  const allowed = (current.status === 'PENDING' && (status === 'APPROVED' || status === 'REJECTED'))
    || (current.status === 'APPROVED' && status === 'SUSPENDED')
    || (current.status === 'SUSPENDED' && status === 'APPROVED')
  if (status && !allowed) return fail('Invalid status transition.', 409)
  const application = current.applications[0]
  if (status && !application) return fail('Application details unavailable.', 409)
  const reviewedAt = new Date()
  const rejectionReason = status === 'REJECTED' ? reason : null
  try {
    const merchant = await prisma.$transaction(async tx => {
      const updated = await tx.merchant.update({
        where: { id, status: current.status, reviewVersion: current.reviewVersion },
        data: {
          commissionRate, reviewVersion: { increment: 1 },
          ...(status ? { status, rejectionReason, reviewedAt, reviewedBy: reviewer } : {}),
        },
        select: { id: true, storeName: true, status: true, commissionRate: true,
          rejectionReason: true, reviewedAt: true, reviewVersion: true },
      })
      if (status) await tx.merchantReview.create({
        data: { applicationId: application.id, status, reason: rejectionReason, reviewer, reviewedAt },
      })
      return updated
    })
    return NextResponse.json({ success: true, merchant })
  } catch (error) {
    if (error && typeof error === 'object' && 'code' in error && error.code === 'P2025')
      return fail('Application changed. Refresh before reviewing.', 409)
    return fail('Unable to update application.', 500)
  }
}
