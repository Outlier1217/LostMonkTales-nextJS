import { jwtVerify } from 'jose'

export function sessionKey() {
  const secret = process.env.AUTH_SECRET
  if (!secret?.trim()) throw new Error('AUTH_SECRET is required')
  return new TextEncoder().encode(secret)
}

export async function readSession(token: string, role: 'customer' | 'admin') {
  try {
    const { payload } = await jwtVerify(token, sessionKey(), {
      algorithms: ['HS256'],
      requiredClaims: ['iat', 'exp'],
      maxTokenAge: role === 'customer' ? '30d' : '7d',
    })
    // Sessions issued before audience separation have only the identity claim.
    if (payload.aud !== undefined && payload.aud !== role) return null
    const identity = role === 'customer' ? payload.userId : payload.username
    const other = role === 'customer' ? payload.username : payload.userId
    if (typeof identity !== 'string' || !identity.trim() || other !== undefined) return null
    return payload
  } catch {
    return null
  }
}
