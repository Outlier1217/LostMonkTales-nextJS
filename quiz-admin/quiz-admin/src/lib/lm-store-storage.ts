import { mkdir, statfs } from 'node:fs/promises'
import path from 'node:path'

export const productFileTypes: Record<string, string> = {
  'application/pdf': 'pdf',
  'application/zip': 'zip',
  'application/x-zip-compressed': 'zip',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': 'docx',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': 'xlsx',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation': 'pptx',
  'application/msword': 'doc',
  'application/vnd.ms-excel': 'xls',
  'application/vnd.ms-powerpoint': 'ppt',
  'text/plain': 'txt',
  'application/epub+zip': 'epub',
}

export function productStorageRoot() {
  const configured = process.env.LM_STORE_PRODUCT_STORAGE_DIR
  if (!configured) throw new Error('LM_STORE_PRODUCT_STORAGE_DIR is not configured.')
  return path.resolve(configured)
}

export function productMaxFileSize() {
  const value = Number(process.env.LM_STORE_PRODUCT_MAX_FILE_SIZE_BYTES || 100 * 1024 * 1024)
  if (!Number.isSafeInteger(value) || value <= 0) throw new Error('Invalid LM Store upload limit.')
  return value
}

export async function prepareProductStorage() {
  const root = productStorageRoot()
  await mkdir(root, { recursive: true, mode: 0o750 })
  return root
}

export async function assertProductStorageCapacity(root: string, size: number) {
  const fs = await statfs(root)
  if (size > fs.bavail * fs.bsize) throw new Error('Insufficient storage space for this upload.')
}
