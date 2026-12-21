import { getUserSession } from '@/lib/auth'
import { prisma } from '@/lib/db'
import { cartItems, checkoutBody, priceCart, problem } from '@/lib/store/checkout'

export async function POST(request: Request) {
  try {
    const items = cartItems(await checkoutBody(request))
    const userId = (await getUserSession())?.userId
    const requestKey = request.headers.get('idempotency-key')
    const retry = typeof userId === 'string' && requestKey ? await prisma.storeOrder.findUnique({
      where: { userId_requestKey: { userId, requestKey } }, select: { id: true },
    }) : null
    const { subtotal, discount, shippingFee, total, quoteId, lines } = await priceCart(prisma, items, false, retry?.id)
    return Response.json({ subtotal, discount, shippingFee, total, quoteId,
      lines: lines.map(({ productId, lineTotal }) => ({ productId, lineTotal })) })
  } catch (error) { return problem(error) }
}
