import { NextResponse } from 'next/server'
import { getSession } from '@/lib/auth'
import { prisma } from '@/lib/db'

export async function PATCH(request: Request, context: { params: { id: string } }) {
  const session = await getSession()
  if (!session?.username) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  try {
    const body = await request.json()
    const status = body.status
    if (!['APPROVED', 'REJECTED', 'SUSPENDED'].includes(status)) {
      return NextResponse.json({ error: 'Invalid merchant status.' }, { status: 400 })
    }
    const rejectionReason = typeof body.rejectionReason === 'string' ? body.rejectionReason.trim() : ''
    if (status === 'REJECTED' && rejectionReason.length < 5) {
      return NextResponse.json({ error: 'Please provide a rejection reason (at least 5 characters).' }, { status: 400 })
    }

    const merchant = await prisma.merchant.update({
      where: { id: context.params.id },
      data: {
        status,
        rejectionReason: status === 'REJECTED' ? rejectionReason : null,
        reviewedAt: new Date(),
        reviewedBy: String(session.username),
      },
      select: { id: true, storeName: true, status: true, rejectionReason: true, reviewedAt: true },
    })
    return NextResponse.json({ success: true, merchant })
  } catch (error) {
    const code = error && typeof error === 'object' && 'code' in error ? error.code : null
    return NextResponse.json({ error: code === 'P2025' ? 'Merchant application not found.' : 'Unable to update merchant application.' }, { status: code === 'P2025' ? 404 : 400 })
  }
}
