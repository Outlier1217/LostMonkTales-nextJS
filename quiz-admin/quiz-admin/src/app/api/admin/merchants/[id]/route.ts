import { NextResponse } from 'next/server'
import { getSession } from '@/lib/auth'
import { prisma } from '@/lib/db'

export async function PATCH(request: Request, context: { params: { id: string } }) {
  const session = await getSession()
  if (!session?.username) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  try {
    const body = await request.json()
    const data: Record<string, unknown> = { reviewedAt: new Date(), reviewedBy: String(session.username) }
    if (body.status !== undefined) {
      if (!['APPROVED', 'REJECTED', 'SUSPENDED'].includes(body.status)) return NextResponse.json({ error: 'Invalid merchant status.' }, { status: 400 })
      const reason = typeof body.rejectionReason === 'string' ? body.rejectionReason.trim() : ''
      if (body.status === 'REJECTED' && reason.length < 5) return NextResponse.json({ error: 'Please provide a rejection reason (at least 5 characters).' }, { status: 400 })
      data.status = body.status
      data.rejectionReason = body.status === 'REJECTED' ? reason : null
    }
    if (Object.prototype.hasOwnProperty.call(body, 'commissionRate')) {
      if (body.commissionRate === null || body.commissionRate === '') data.commissionRate = null
      else {
        const rate = Number(body.commissionRate)
        if (!Number.isFinite(rate) || rate < 0 || rate > 100 || !/^\d{1,3}(\.\d{1,2})?$/.test(String(body.commissionRate))) return NextResponse.json({ error: 'Commission must be between 0 and 100, with up to two decimal places.' }, { status: 400 })
        data.commissionRate = rate
      }
    }
    if (Object.keys(data).length === 2) return NextResponse.json({ error: 'No merchant changes were provided.' }, { status: 400 })
    const merchant = await prisma.merchant.update({ where: { id: context.params.id }, data, select: { id: true, storeName: true, status: true, commissionRate: true, rejectionReason: true, reviewedAt: true } })
    return NextResponse.json({ success: true, merchant })
  } catch (error) {
    const code = error && typeof error === 'object' && 'code' in error ? error.code : null
    return NextResponse.json({ error: code === 'P2025' ? 'Merchant application not found.' : 'Unable to update merchant application.' }, { status: code === 'P2025' ? 404 : 400 })
  }
}
