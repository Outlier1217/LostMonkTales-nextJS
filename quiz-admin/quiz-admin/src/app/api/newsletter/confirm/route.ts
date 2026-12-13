import { NextResponse } from 'next/server'
import { prisma } from '@/lib/db'
export async function GET(request: Request) {
  const token = new URL(request.url).searchParams.get('token')
  if (!token) return NextResponse.redirect(new URL('/newsletter?status=invalid', request.url))
  const subscriber = await prisma.newsletterSubscriber.findUnique({ where: { confirmationToken: token } })
  if (!subscriber) return NextResponse.redirect(new URL('/newsletter?status=invalid', request.url))
  await prisma.newsletterSubscriber.update({ where: { id: subscriber.id }, data: { confirmedAt: new Date(), confirmationToken: null } })
  return NextResponse.redirect(new URL('/newsletter?status=confirmed', request.url))
}
