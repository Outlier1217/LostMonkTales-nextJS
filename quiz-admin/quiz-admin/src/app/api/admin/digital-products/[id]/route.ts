import { NextResponse } from 'next/server'
import { getSession } from '@/lib/auth'
import { prisma } from '@/lib/db'

export async function PATCH(request: Request, context: { params: { id: string } }) {
  const session = await getSession()
  if (!session?.username) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  try {
    const body = await request.json()
    const status = body.status
    if (!['APPROVED', 'REJECTED', 'ARCHIVED'].includes(status)) return NextResponse.json({ error: 'Invalid product status.' }, { status: 400 })
    const reason = typeof body.rejectionReason === 'string' ? body.rejectionReason.trim() : ''
    if (status === 'REJECTED' && reason.length < 5) return NextResponse.json({ error: 'Provide a rejection reason (at least 5 characters).' }, { status: 400 })
    const existing = await prisma.digitalProduct.findUnique({ where: { id: context.params.id }, select: { id: true, merchant: { select: { status: true } } } })
    if (!existing) return NextResponse.json({ error: 'Product not found.' }, { status: 404 })
    if (status === 'APPROVED' && existing.merchant.status !== 'APPROVED') return NextResponse.json({ error: 'The merchant must be approved before approving a product.' }, { status: 409 })
    const product = await prisma.digitalProduct.update({ where: { id: context.params.id }, data: { status, rejectionReason: status === 'REJECTED' ? reason : null, reviewedAt: new Date(), reviewedBy: String(session.username) }, select: { id: true, title: true, status: true, rejectionReason: true, reviewedAt: true } })
    return NextResponse.json({ success: true, product })
  } catch (error) {
    console.error('Digital product moderation failed', error)
    return NextResponse.json({ error: 'Unable to update product.' }, { status: 400 })
  }
}
