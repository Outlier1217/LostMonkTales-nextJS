import Link from 'next/link'
import { redirect } from 'next/navigation'
import { getUserSession } from '@/lib/auth'
import { prisma } from '@/lib/db'

export const dynamic = 'force-dynamic'

export default async function MerchantDashboardPage() {
  const session = await getUserSession()
  if (!session || typeof session.userId !== 'string') redirect('/merchant/register')
  const merchant = await prisma.merchant.findUnique({ where: { userId: session.userId } })
  if (!merchant) redirect('/merchant/register')

  const styles: Record<string, string> = {
    PENDING: 'bg-amber-100 text-amber-800',
    APPROVED: 'bg-emerald-100 text-emerald-800',
    REJECTED: 'bg-red-100 text-red-800',
    SUSPENDED: 'bg-gray-200 text-gray-700',
  }
  return <main className="lm-page"><div className="section-shell py-14 md:py-20">
    <div className="mx-auto max-w-3xl">
      <p className="lm-mono text-xs uppercase tracking-[0.16em] text-[#ca6706]">Merchant centre</p>
      <h1 className="lm-display mt-3 text-4xl text-[#171310] md:text-5xl">{merchant.storeName}</h1>
      <div className="mt-6 rounded-[2rem] border border-[#eadbc0] bg-white/75 p-6 md:p-8">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-lg font-semibold text-[#171310]">Application status</h2>
          <span className={`rounded-full px-3 py-1 text-xs font-bold ${styles[merchant.status] || styles.PENDING}`}>{merchant.status}</span>
        </div>
        {merchant.status === 'PENDING' && <p className="mt-4 text-sm leading-7 text-[#5f564f]">Your application has been received. The LM Store team will review your details. You cannot publish products until your merchant account is approved.</p>}
        {merchant.status === 'APPROVED' && <div className="mt-4"><p className="text-sm leading-7 text-[#5f564f]">Your merchant account is approved. You can now submit digital products for administrator review. Approved products will be prepared for the marketplace in a later phase.</p><p className="mt-3 text-sm text-[#5f564f]">Store URL slug: <strong>{merchant.storeSlug}</strong></p><Link href="/merchant/products" className="mt-5 inline-flex rounded-full bg-[#171310] px-6 py-3 text-sm font-semibold text-white">Manage digital products →</Link></div>}
        {merchant.status === 'REJECTED' && <div className="mt-4"><p className="text-sm text-[#5f564f]">Your application was not approved.</p>{merchant.rejectionReason && <p className="mt-2 rounded-xl bg-red-50 p-3 text-sm text-red-700">Reason: {merchant.rejectionReason}</p>}<p className="mt-2 text-xs text-[#8a7b6d]">Please contact LM Store support for next steps.</p></div>}
        {merchant.status === 'SUSPENDED' && <p className="mt-4 text-sm leading-7 text-[#5f564f]">Your merchant access is currently suspended. Please contact support for assistance.</p>}
        <div className="mt-7 border-t border-[#eadbc0] pt-5"><p className="text-xs text-[#8a7b6d]">Application submitted</p><p className="mt-1 text-sm text-[#171310]">{merchant.createdAt.toLocaleDateString('en-IN', { dateStyle: 'long' })}</p></div>
      </div>
      <Link href="/store" className="mt-6 inline-flex text-sm font-semibold text-[#171310] underline underline-offset-4">← Back to LM Store</Link>
    </div>
  </div></main>
}
