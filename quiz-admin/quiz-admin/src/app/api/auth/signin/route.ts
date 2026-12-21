import { NextResponse } from 'next/server'
import { prisma } from '@/lib/db'
import { createUserSessionToken, hashPassword, verifyPassword, normalizeEmail, normalizePhone } from '@/lib/auth'

export async function POST(req: Request) {
  try {
    if (!process.env.AUTH_SECRET?.trim()) {
      return NextResponse.json({ error: 'Authentication unavailable' }, { status: 503 })
    }
    const body = await req.json()
    const identifier = String(body.identifier || '').trim()
    const password = typeof body.password === 'string' ? body.password.trim() : ''

    if (!identifier || !password) {
      return NextResponse.json({ error: 'Email/phone and password are required' }, { status: 400 })
    }

    const email = identifier.includes('@') ? normalizeEmail(identifier) : null
    const phone = normalizePhone(identifier)
    if (!email && !phone) return NextResponse.json({ error: "Invalid email/phone or password" }, { status: 401 })

    const user = await prisma.user.findUnique({
      where: email ? { email } : { phone },
    })

    if (!user || !(await verifyPassword(password, user.passwordHash))) {
      return NextResponse.json({ error: 'Invalid email/phone or password' }, { status: 401 })
    }

    if (!user.passwordHash.startsWith('scrypt-v1$')) {
      await prisma.user.updateMany({
        where: { id: user.id, passwordHash: user.passwordHash },
        data: { passwordHash: await hashPassword(password) },
      })
    }

    const response = NextResponse.json({ success: true, user: {
      id: user.id,
      email: user.email,
      phone: user.phone,
      image: user.image,
    } })

    const token = await createUserSessionToken(user.id)
    response.cookies.set('user_session', token, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      maxAge: 60 * 60 * 24 * 30,
      path: '/',
    })

    return response
  } catch (error) {
    console.error('signin error', error)
    return NextResponse.json({ error: 'Unable to sign in' }, { status: 500 })
  }
}
