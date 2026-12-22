import { NextRequest, NextResponse } from "next/server"
import { readSession } from './lib/session'

export async function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl

  if (!pathname.startsWith("/admin")) {
    return NextResponse.next()
  }

  const token = req.cookies.get("admin_session")?.value

  if (!token || !(await readSession(token, 'admin'))) {
    return NextResponse.redirect(new URL('/login', req.url))
  }
  return NextResponse.next()
}

export const config = {
  matcher: ["/admin/:path*"],
}