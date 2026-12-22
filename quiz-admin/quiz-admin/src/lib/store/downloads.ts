import { constants } from 'node:fs'
import { open } from 'node:fs/promises'
import path from 'node:path'
import type { Prisma } from '@prisma/client'
import { getUserSession } from '@/lib/auth'
import { prisma } from '@/lib/db'
import { productStorageRoot } from '@/lib/lm-store-storage'

type Tx = Prisma.TransactionClient

export async function grantCart(tx: Tx, orderId: string) {
  const items = await tx.storeOrderItem.findMany({ where: { orderId, productType: 'DIGITAL' } })
  await tx.downloadEntitlement.createMany({ skipDuplicates: true,
    data: items.flatMap(({ id, fileKey, fileName, fileType }) =>
      fileKey && fileName ? [{ itemId: id, fileKey, fileName, fileType }] : []) })
}

export async function grantLegacy(tx: Tx, legacyOrderId: string) {
  const { product } = await tx.digitalProductOrder.findUniqueOrThrow({ where: { id: legacyOrderId },
    select: { product: { select: { storageKey: true, originalFileName: true, mimeType: true } } } })
  const { storageKey: fileKey, originalFileName: fileName, mimeType: fileType } = product
  if (!fileKey || !fileName) return null
  return tx.downloadEntitlement.upsert({ where: { legacyOrderId }, update: {},
    create: { legacyOrderId, fileKey, fileName, fileType } })
}

const failure = (status: number) => Response.json({ error: status === 503 ?
  'The purchased file is temporarily unavailable.' : 'Download unavailable.' },
  { status, headers: { 'Cache-Control': 'private, no-store' } })

async function reserve(tx: Tx, userId: string, id: string, legacy: boolean) {
  if (legacy) {
    const rows = await tx.$queryRaw<{id:string}[]>`SELECT id FROM digital_product_orders
      WHERE id=${id} AND "userId"=${userId} AND status='PAID' FOR SHARE`
    if (!rows.length) return failure(404)
    if (!await tx.downloadEntitlement.findUnique({ where: { legacyOrderId: id } }) &&
        !await grantLegacy(tx, id)) return failure(503)
    await tx.$queryRaw`SELECT id FROM "DownloadEntitlement" WHERE "legacyOrderId"=${id} FOR UPDATE`
  } else {
    const rows = await tx.$queryRaw<{id:string}[]>`SELECT g.id FROM "DownloadEntitlement" g
      JOIN store_order_items i ON i.id=g."itemId" JOIN store_orders o ON o.id=i."orderId"
      WHERE g.id=${id} AND o."userId"=${userId} AND o."paymentMethod"='RAZORPAY'
      AND o."paymentStatus"='PAID' AND NOT o."captureReview"
      AND o.status NOT IN ('CANCELLED','REFUNDED','PENDING','FAILED')
      AND i."productType"='DIGITAL' AND i."fileKey"=g."fileKey"
      AND i."fulfillmentStatus" NOT IN ('CANCELLED','REJECTED','RETURNED_TO_ORIGIN')
      FOR SHARE OF o,i FOR UPDATE OF g`
    if (!rows.length) return failure(404)
  }
  const grant = await tx.downloadEntitlement.findUniqueOrThrow({ where: legacy ? { legacyOrderId: id } : { id } })
  const denied = grant.revokedAt || (grant.expiresAt && grant.expiresAt <= new Date()) ||
    (grant.maxDownloads !== null && grant.usedCount >= grant.maxDownloads)
  const activity = await tx.downloadActivity.create({ data: { grantId: grant.id, outcome: denied ? 'DENIED' : 'RESERVED' } })
  if (denied) return failure(403)
  await tx.downloadEntitlement.update({ where: { id: grant.id }, data: { usedCount: { increment: 1 } } })
  return { grant, activity }
}

export async function download(id: string, legacy = false) {
  const userId = (await getUserSession())?.userId
  if (typeof userId !== 'string') return failure(401)
  const claim = await prisma.$transaction(tx => reserve(tx, userId, id, legacy))
  if (claim instanceof Response) return claim
  const { grant, activity } = claim
  let file: Awaited<ReturnType<typeof open>> | undefined
  async function finish(outcome: 'SENT' | 'INTERRUPTED' | 'UNAVAILABLE') {
    await file?.close().catch(() => undefined)
    // Return a retry credit exactly once for failed reads or client cancellations.
    await prisma.$transaction(async tx => {
      const changed = await tx.downloadActivity.updateMany({ where: { id: activity.id, outcome: 'RESERVED' }, data: { outcome } })
      if (changed.count && outcome !== 'SENT')
        await tx.downloadEntitlement.update({ where: { id: grant.id }, data: { usedCount: { decrement: 1 } } })
    })
  }
  try {
    if (!/^[a-zA-Z0-9_-][a-zA-Z0-9._-]*$/.test(grant.fileKey)) throw Error()
    file = await open(path.join(productStorageRoot(), grant.fileKey), constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK)
    const handle = file
    const info = await handle.stat()
    if (!info.isFile() || !info.size) throw Error()
    let remaining = info.size
    const stream = new ReadableStream<Uint8Array>({
      async pull(controller) {
        try {
          const buffer = new Uint8Array(Math.min(65536, remaining))
          const { bytesRead } = await handle.read(buffer)
          if (!bytesRead) throw Error()
          remaining -= bytesRead
          controller.enqueue(buffer.subarray(0, bytesRead))
          if (!remaining) {
            await finish('SENT')
            controller.close()
          }
        } catch {
          await finish('INTERRUPTED')
          controller.error(new Error('Transfer interrupted.'))
        }
      },
      cancel: () => finish('INTERRUPTED'),
    })
    const name = grant.fileName.replace(/[^a-zA-Z0-9._ -]/g, '_')
    return new Response(stream, { headers: {
      'Content-Type': grant.fileType && /^[\w+.-]+\/[\w+.-]+$/.test(grant.fileType) ? grant.fileType : 'application/octet-stream',
      'Content-Length': String(info.size), 'Content-Disposition': 'attachment; filename="' + name + '"',
      'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff',
    } })
  } catch {
    await finish('UNAVAILABLE')
    return failure(503)
  }
}
