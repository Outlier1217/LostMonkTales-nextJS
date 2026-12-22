import Link from 'next/link'
import { getUserSession } from '@/lib/auth'
import { ownApplication } from '@/lib/store/merchants'
import { redirect } from 'next/navigation'
import MerchantRegistrationForm from './RegistrationForm'

export const dynamic = 'force-dynamic'

export default async function MerchantRegisterPage() {
  const session = await getUserSession()
  if (!session || typeof session.userId !== 'string') {
    return (
      <main className="lm-page"><div className="section-shell py-20">
        <div className="mx-auto max-w-xl rounded-[2rem] border border-[#eadbc0] bg-white/70 p-8 text-center">
          <p className="lm-mono text-xs text-[#ca6706]">LM STORE · SELLER PROGRAM</p>
          <h1 className="lm-display mt-3 text-4xl text-[#171310]">Become a Merchant</h1>
          <p className="mt-4 text-sm leading-6 text-[#5f564f]">Sign in or create your free LM account first. You will return here to complete your merchant application.</p>
          <div className="mt-7 flex flex-wrap justify-center gap-3">
            <Link href="/store?auth=signin&next=/merchant/register" className="rounded-full border border-[#c7b7a5] px-5 py-3 text-sm font-semibold text-[#171310]">Sign in</Link>
            <Link href="/store?auth=signup&next=/merchant/register" className="rounded-full bg-[#171310] px-5 py-3 text-sm font-semibold text-white">Create account</Link>
          </div>
        </div>
      </div></main>
    )
  }

  const merchant = await ownApplication(session.userId)
  if (merchant?.status === 'APPROVED') redirect('/merchant/dashboard')

  const latest = merchant?.applications[0]
  const rejected = merchant?.status === 'REJECTED'
  const initial = merchant ? {
    storeName: merchant.storeName, businessName: merchant.businessName, businessType: merchant.businessType,
    supportEmail: merchant.supportEmail ?? '', supportPhone: merchant.supportPhone ?? '',
    description: merchant.description ?? '', websiteUrl: merchant.websiteUrl ?? '',
    ownerName: latest?.ownerName ?? '', businessAddress: latest?.businessAddress ?? '',
    legalStructure: latest?.legalStructure ?? '', verificationType: latest?.verificationType ?? 'Business registration',
    verificationRef: latest?.verificationRef ?? '',
  } : undefined

  return <main className="lm-page"><div className="section-shell py-14 md:py-20">
    <div className="mx-auto max-w-3xl">
      <p className="lm-mono text-xs uppercase tracking-[0.16em] text-[#ca6706]">LM Store · Seller application</p>
      <h1 className="lm-display mt-3 text-4xl text-[#171310] md:text-5xl">{merchant?.storeName ?? 'Open your store'}</h1>
      {merchant ? (
        <section className="my-7 rounded-3xl border border-[#eadbc0] bg-white/80 p-6">
          <h2 className="text-lg font-semibold">Application · {merchant.status.toLowerCase()}</h2>
          <p className="my-3 text-sm text-[#5f564f]">
            {rejected ? 'Review the feedback below and correct your application before resubmitting.'
              : merchant.status === 'SUSPENDED' ? 'Your store access is paused. Contact LM Store support.'
              : 'Your application is in review. Your dashboard will open here once approved.'}
          </p>
          {merchant.rejectionReason && <p className="mb-4 break-words rounded-xl bg-amber-50 p-4">{merchant.rejectionReason}</p>}
          <details>
            <summary className="cursor-pointer text-sm font-semibold">Application history</summary>
            {merchant.applications.map(a => <div key={a.id} className="mt-3 border-t pt-3 text-sm">
              Submission {a.revision} · {a.submittedAt.toLocaleDateString('en-IN')}
              {a.reviews.map(r => <p key={r.reviewedAt.toISOString()} className="mt-2 break-words">
                {r.status} · {r.reviewedAt.toLocaleString('en-IN')} {r.reason}
              </p>)}
            </div>)}
          </details>
        </section>
      ) : <p className="mt-4 text-sm text-[#5f564f]">Tell us about your business. Our team reviews every store before it can sell on LM Store.</p>}
      {(!merchant || rejected) && <MerchantRegistrationForm initial={initial} reviewVersion={merchant?.reviewVersion} />}
    </div>
  </div></main>
}
