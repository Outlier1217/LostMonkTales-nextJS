import Link from 'next/link'
import { getUserSession } from '@/lib/auth'
import { prisma } from '@/lib/db'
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

  const merchant = await prisma.merchant.findUnique({ where: { userId: session.userId } })
  if (merchant) redirect('/merchant/dashboard')

  return <main className="lm-page"><div className="section-shell py-14 md:py-20">
    <div className="mx-auto max-w-3xl">
      <p className="lm-mono text-xs uppercase tracking-[0.16em] text-[#ca6706]">LM Store · Seller application</p>
      <h1 className="lm-display mt-3 text-4xl text-[#171310] md:text-5xl">Open your digital store.</h1>
      <p className="mt-4 max-w-2xl text-sm leading-7 text-[#5f564f]">Tell us about your creator business. Our team reviews every application before a store can sell on LM Store.</p>
      <MerchantRegistrationForm />
    </div>
  </div></main>
}
