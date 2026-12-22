import type { StoreItemFulfillmentStatus as Status } from '@prisma/client'

export const transitions: Record<Status, Status[]> = {
  PENDING: ['ACCEPTED', 'REJECTED', 'CANCELLED'],
  ACCEPTED: ['PROCESSING', 'CANCELLED'],
  PROCESSING: ['PACKED', 'CANCELLED'],
  PACKED: ['SHIPPED', 'CANCELLED'],
  SHIPPED: ['OUT_FOR_DELIVERY'],
  OUT_FOR_DELIVERY: ['DELIVERED', 'DELIVERY_FAILED'],
  DELIVERY_FAILED: ['OUT_FOR_DELIVERY', 'RETURNED_TO_ORIGIN'],
  CANCELLED: [], REJECTED: [], RETURNED_TO_ORIGIN: [], DELIVERED: [],
}
export const closed = ['CANCELLED', 'REJECTED', 'RETURNED_TO_ORIGIN']
export const requiresReason = [...closed, 'DELIVERY_FAILED']
export const label = (value: string) => value.replaceAll('_', ' ').toLowerCase()

export function progress(states: Status[], digital: boolean) {
  const active = states.filter(s => !closed.includes(s))
  if (!active.length) return digital ? 'CONFIRMED' : 'CANCELLED'
  if (active.every(s => s === 'DELIVERED')) return 'DELIVERED'
  const shipped = active.filter(s => ['SHIPPED','OUT_FOR_DELIVERY','DELIVERY_FAILED','DELIVERED'].includes(s))
  if (shipped.length === active.length) return 'SHIPPED'
  if (shipped.length) return 'PARTIALLY_SHIPPED'
  return active.some(s => s !== 'PENDING') ? 'PROCESSING' : 'CONFIRMED'
}
