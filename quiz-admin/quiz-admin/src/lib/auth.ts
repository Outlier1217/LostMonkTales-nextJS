import { cookies } from "next/headers"
import { SignJWT } from "jose"
import { createHash, randomBytes, scrypt, timingSafeEqual } from "crypto"

import { readSession, sessionKey } from './session'

export async function createSessionToken(username: string): Promise<string> {
  return await new SignJWT({ username })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setAudience("admin")
    .setExpirationTime("7d")
    .sign(sessionKey())
}

export async function createUserSessionToken(userId: string): Promise<string> {
  return await new SignJWT({ userId })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setAudience("customer")
    .setExpirationTime("30d")
    .sign(sessionKey())
}

export async function getSession() {
  const cookieStore = cookies()
  const token = cookieStore.get("admin_session")?.value
  if (!token) return null
  return readSession(token, "admin")
}

export async function getUserSession() {
  const cookieStore = cookies()
  const token = cookieStore.get("user_session")?.value
  if (!token) return null
  return readSession(token, "customer")
}

export function verifyCredentials(username: string, password: string): boolean {
  return (
    typeof username === "string" && !!username && !!password &&
    username === process.env.ADMIN_USERNAME &&
    password === process.env.ADMIN_PASSWORD
  )
}

function derivePassword(password: string, salt: string) {
  return new Promise<Buffer>((resolve, reject) => {
    scrypt(password, salt, 64, { N: 32768, r: 8, p: 3, maxmem: 64 * 1024 * 1024 },
      (error, key) => error ? reject(error) : resolve(key))
  })
}

export async function hashPassword(password: string) {
  const salt = randomBytes(16).toString('hex')
  const key = await derivePassword(password, salt)
  return `scrypt-v1$${salt}$${key.toString('hex')}`
}

export async function verifyPassword(password: string, stored: string) {
  const match = /^scrypt-v1\$([a-f0-9]{32})\$([a-f0-9]{128})$/.exec(stored)
  if (match) {
    const key = await derivePassword(password, match[1])
    return timingSafeEqual(key, Buffer.from(match[2], 'hex'))
  }
  if (!/^[a-f0-9]{64}$/.test(stored)) return false
  return timingSafeEqual(Buffer.from(legacyHash(password), 'hex'), Buffer.from(stored, 'hex'))
}

function legacyHash(password: string): string {
  const salt = process.env.PASSWORD_SALT || "lost-monk-tales-salt"
  return createHash("sha256")
    .update(`${password}:${salt}`)
    .digest("hex")
}

export function normalizePhone(phone: string): string {
  return phone.replace(/\D/g, "")
}

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase()
}