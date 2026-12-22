import { randomUUID } from 'node:crypto'
import { open, realpath, unlink } from 'node:fs/promises'
import path from 'node:path'
import sharp from 'sharp'
import { assertProductStorageCapacity, prepareProductStorage, productFileTypes, productMaxFileSize } from '@/lib/lm-store-storage'

export class ProductError extends Error {
  constructor(message: string, readonly status = 400) { super(message) }
}

const imageLimit = 5 * 1024 * 1024
const maxImages = 6

export async function productForm(request: Request) {
  const type = request.headers.get('content-type')
  if (!type?.startsWith('multipart/form-data') || !request.body) throw new ProductError('Expected a multipart form.')
  const limit = productMaxFileSize() + maxImages * imageLimit + 65536
  const length = Number(request.headers.get('content-length'))
  if (!length || length > limit) throw new ProductError('Missing or excessive upload size.', 413)
  let bytes = 0
  const stream = request.body.pipeThrough(new TransformStream<Uint8Array, Uint8Array>({
    transform(chunk, controller) {
      bytes += chunk.length
      if (bytes > limit) throw new ProductError('Upload too large.', 413)
      controller.enqueue(chunk)
    },
  }))
  try {
    return await new Response(stream, { headers: { 'Content-Type': type } }).formData()
  } catch {
    throw new ProductError('Incomplete or oversized upload.')
  }
}

function validDocument(data: Buffer, ext: string) {
  if (ext === 'txt') {
    try {
      return !data.includes(0) && !!new TextDecoder('utf-8', { fatal: true }).decode(data).trim()
    } catch { return false }
  }
  if (ext === 'pdf') return data.subarray(0, 5).toString() === '%PDF-' && data.subarray(-1024).includes('%%EOF')
  if (['doc', 'xls', 'ppt'].includes(ext)) return data.subarray(0, 8).toString('hex') === 'd0cf11e0a1b11ae1'
  if (data.subarray(0, 4).toString('hex') !== '504b0304' || !data.subarray(-65557).includes('PK\x05\x06')) return false
  if (ext === 'epub') return data.includes('application/epub+zip')
  if (ext === 'zip') return true
  const marker = { docx: 'word/', xlsx: 'xl/', pptx: 'ppt/' }[ext]
  return !!marker && data.includes('[Content_Types].xml') && data.includes(marker)
}

export class ProductUploads {
  private written: string[] = []

  async discard() {
    await Promise.all(this.written.map(file => unlink(file).catch(() => undefined)))
  }

  private async save(data: Buffer, extension: string) {
    const root = await realpath(await prepareProductStorage())
    if (root === path.resolve('public') || root.startsWith(path.resolve('public') + path.sep))
      throw new Error('A private storage directory is required.')
    await assertProductStorageCapacity(root, data.length)
    const key = randomUUID() + '.' + extension
    const target = path.join(root, key)
    const handle = await open(target, 'wx', 0o600)
    this.written.push(target)
    try { await handle.writeFile(data) } finally { await handle.close() }
    return key
  }

  async document(file: File) {
    const ext = productFileTypes[file.type]
    if (typeof ext !== 'string' || path.extname(file.name).toLowerCase() !== '.' + ext ||
        !file.size || file.size > productMaxFileSize()) throw new ProductError('Unsupported file type, extension or size.')
    const bytes = Buffer.from(await file.arrayBuffer())
    if (!validDocument(bytes, ext)) throw new ProductError('File content does not match the selected format.')
    const name = path.basename(file.name, path.extname(file.name)).replace(/[^a-zA-Z0-9._ -]/g, '_').slice(0, 160)
    return {
      originalFileName: (name || 'download') + '.' + ext,
      storageKey: await this.save(bytes, ext), mimeType: file.type, extension: ext, fileSize: bytes.length,
    }
  }

  async gallery(files: File[]) {
    if (files.length > maxImages) throw new ProductError('Choose up to six images.')
    const keys: string[] = []
    for (const file of files) {
      if (!file.size || file.size > imageLimit || !['image/png', 'image/webp', 'image/jpeg'].includes(file.type))
        throw new ProductError('Use JPEG, PNG or WebP images up to 5 MiB each.')
      let bytes: Buffer
      try {
        const image = sharp(Buffer.from(await file.arrayBuffer()), { limitInputPixels: 24000000, failOn: 'warning' })
        const meta = await image.metadata()
        if (file.type !== 'image/' + meta.format || (meta.pages ?? 1) > 1) throw new Error()
        bytes = await image.rotate().resize(2000, 2000, { fit: 'inside', withoutEnlargement: true }).webp().toBuffer()
      } catch { throw new ProductError('Invalid image. Use a still image up to 24 megapixels.') }
      keys.push(await this.save(bytes, 'webp'))
    }
    return keys
  }
}
