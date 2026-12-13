import { NextResponse } from 'next/server'
import { randomBytes } from 'node:crypto'
import { prisma } from '@/lib/db'
import { sendNewsletterConfirmation } from '@/lib/newsletter-mail'

export const runtime = 'nodejs'
export async function POST(request: Request) {
  try {
    const body = await request.json()
    const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : ''
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return NextResponse.json({ error: 'Enter a valid email address.' }, { status: 400 })
    const existing = await prisma.newsletterSubscriber.findUnique({ where: { email } })
    if (existing?.confirmedAt) return NextResponse.json({ message: 'This email is already subscribed.' })
    const token = randomBytes(32).toString('hex')
    const subscriber = await prisma.newsletterSubscriber.upsert({
      where: { email },
      create: { email, confirmationToken: token, unsubscribeToken: randomBytes(32).toString('hex') },
      update: { confirmationToken: token },
    })
    await sendNewsletterConfirmation(email, token)
    return NextResponse.json({ message: 'Check your inbox to confirm your subscription.' })
  } catch (error) {
    console.error('Newsletter subscription failed', error)
    return NextResponse.json({ error: 'Unable to process subscription right now. Please try again later.' }, { status: 500 })
  }
}
