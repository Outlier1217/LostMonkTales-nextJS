import { createReadStream } from 'node:fs'
import { stat } from 'node:fs/promises'
import path from 'node:path'
import { Readable } from 'node:stream'
import { NextResponse } from 'next/server'
import { getUserSession } from '@/lib/auth'
import { prisma } from '@/lib/db'
import { productStorageRoot } from '@/lib/lm-store-storage'
export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export async function GET(_request: Request, context: { params: { orderId: string } }) {
  const session = await getUserSession()
  if (typeof session?.userId !== 'string') return NextResponse.json({ error: 'Sign in required.' }, { status: 401 })
  const order = await prisma.digitalProductOrder.findFirst({ where: { id: context.params.orderId, userId: session.userId, status: 'PAID' }, include: { product: { select: { title: true, storageKey: true, mimeType: true, originalFileName: true } } } })
  if (!order) return NextResponse.json({ error: 'Paid order not found.' }, { status: 404 })
  try {
    const { storageKey, originalFileName, mimeType } = order.product
    if (!storageKey || !originalFileName) throw new Error("Missing product file metadata")
    const filePath = path.join(productStorageRoot(), path.basename(storageKey))
    const info = await stat(filePath)
    if (!info.isFile()) throw new Error('Not a regular file')
    const stream = Readable.toWeb(createReadStream(filePath)) as ReadableStream
    const safeName = originalFileName.replace(/[^a-zA-Z0-9._ -]/g, '_')
    return new Response(stream, { headers: { 'Content-Type': mimeType ?? 'application/octet-stream', 'Content-Length': String(info.size), 'Content-Disposition': 'attachment; filename="' + safeName + '"', 'Cache-Control': 'private, no-store' } })
  } catch {
    return NextResponse.json({ error: 'The purchased file is temporarily unavailable.' }, { status: 503 })
  }
}
