import { DigitalProductCategory, Prisma } from '@prisma/client'
import { ProductError } from './product-files'

const digital = ['EBOOK', 'TEMPLATE', 'DESIGN_ASSET', 'SOFTWARE', 'DOCUMENT', 'OTHER']
const physical = ['PHYSICAL_GOODS', 'CLOTHING', 'HOME_LIVING', 'ELECTRONICS', 'ACCESSORIES', 'OTHER']

export function productInput(form: FormData) {
  function text(key: string) {
    const value = form.get(key)
    return typeof value === 'string' ? value.trim() : ''
  }
  function amount(key: string, fallback = '') {
    const raw = text(key) || fallback
    if (!/^\d{1,8}(\.\d{1,2})?$/.test(raw) || Number(raw) > 10000000)
      throw new ProductError('Enter valid INR amounts with up to two decimal places.')
    return new Prisma.Decimal(raw)
  }
  function integer(key: string, min: number, max = 100000000) {
    const raw = text(key)
    if (!/^\d+$/.test(raw) || Number(raw) < min || Number(raw) > max)
      throw new ProductError('Invalid ' + key + '. Enter a whole number from ' + min + ' to ' + max + '.')
    return Number(raw)
  }
  const productType = text('productType') || 'DIGITAL'
  if (productType !== 'PHYSICAL' && productType !== 'DIGITAL') throw new ProductError('Invalid product type.')
  const isPhysical = productType === 'PHYSICAL'
  const title = text('title')
  const description = text('description')
  if (title.length < 3 || title.length > 100) throw new ProductError('Title must be 3–100 characters.')
  if (description.length < 20 || description.length > 5000) throw new ProductError('Description must be 20–5,000 characters.')
  const category = Object.values(DigitalProductCategory).find(value => value === text('category'))
  if (!category || !(isPhysical ? physical : digital).includes(category)) throw new ProductError('Invalid category.')
  const listPrice = amount('price')
  const discount = amount('discount', '0')
  if (listPrice.minus(discount).lt(1)) throw new ProductError('The discounted price must be at least ₹1.')
  const deliveryMinDays = isPhysical ? integer('deliveryMinDays', 1, 90) : null
  const deliveryMaxDays = isPhysical ? integer('deliveryMaxDays', deliveryMinDays ?? 1, 90) : null
  const coverImageUrl = text('coverImageUrl') || null
  if (coverImageUrl) {
    try {
      const site = new URL('https://local.invalid')
      const url = new URL(coverImageUrl, site)
      if (coverImageUrl.length > 1000 || url.username || url.password ||
          !(coverImageUrl.startsWith('https://') || (coverImageUrl.startsWith('/') && url.origin === site.origin && !url.pathname.startsWith('/api/'))))
        throw new Error()
    } catch { throw new ProductError('Choose an HTTPS image or a local static image path.') }
  }
  const returnInfo = isPhysical ? text('returnInfo') : null
  const downloadInfo = isPhysical ? null : text('downloadInfo')
  if ((returnInfo?.length ?? 0) > 2000 || (downloadInfo?.length ?? 0) > 2000)
    throw new ProductError('Return or download information must be under 2,001 characters.')
  const action = text('action') || 'submit'
  if (action !== 'submit' && action !== 'draft') throw new ProductError('Invalid action.')
  return {
    productType, status: action === 'draft' ? 'DRAFT' : 'PENDING_REVIEW',
    fields: {
      title, description, category, listPrice, discount, coverImageUrl,
      stock: isPhysical ? integer('stock', 0) : null,
      weightGrams: isPhysical ? integer('weightGrams', 1) : null,
      lengthMm: isPhysical ? integer('lengthMm', 1) : null,
      widthMm: isPhysical ? integer('widthMm', 1) : null,
      heightMm: isPhysical ? integer('heightMm', 1) : null,
      shippingCharge: isPhysical ? amount('shippingCharge', '0') : null,
      deliveryMinDays, deliveryMaxDays, returnInfo, downloadInfo,
      codAvailable: isPhysical && text('codAvailable') === 'true',
    },
  } as const
}
