import Link from 'next/link'
import { prisma } from '@/lib/db'
import LiveSearch from '@/components/public/LiveSearch'
import NewsletterSignup from '@/components/public/NewsletterSignup'

export const dynamic = 'force-dynamic'

export default async function QuizzesPage({ searchParams }: { searchParams: { q?: string } }) {
  const q = searchParams.q?.trim() || ''
  const quizzes = await prisma.quiz.findMany({
    where: {
      isPublished: true,
      ...(q ? {
        OR: [
          { title: { contains: q, mode: 'insensitive' } },
          { description: { contains: q, mode: 'insensitive' } },
          { category: { contains: q, mode: 'insensitive' } },
          { topic: { contains: q, mode: 'insensitive' } },
          { tags: { contains: q, mode: 'insensitive' } },
          { hashtags: { contains: q, mode: 'insensitive' } },
        ],
      } : {}),
    },
    orderBy: { createdAt: 'desc' },
    include: { _count: { select: { questions: true } } },
  })

  return (
    <main className="lm-page">
      <section className="section-shell py-16 md:py-20">
        <div className="mb-10">
          <p className="lm-mono mb-3 text-[0.68rem] text-[#ca6706]">Play</p>
          <h1 className="lm-display text-4xl text-[#171310] md:text-6xl">Curated quizzes</h1>
          <div className="mt-6"><LiveSearch value={q} placeholder="Search quizzes by title, topic, or keyword" /></div>
          <div className="mt-10"><NewsletterSignup compact title="Never miss a new challenge" description="Get notified when fresh quizzes and curious challenges are published." /></div>
        </div>

        {quizzes.length === 0 ? (
          <div className="rounded-[2rem] border border-[#eadbc0] bg-white/60 p-8 text-[#5f564f]">
            {q ? 'No quizzes match your search.' : 'No published quizzes yet.'}
          </div>
        ) : (
          <div className="grid gap-6 md:grid-cols-2 xl:grid-cols-3">
            {quizzes.map(quiz => (
              <Link key={quiz.id} href={`/quizzes/${quiz.id}`} className="group block rounded-[1.8rem] border border-[#eadbc0] bg-white/75 p-5 shadow-[0_18px_40px_rgba(23,19,16,0.04)] transition hover:-translate-y-1 hover:border-[#f2801c]">
                {quiz.coverImage && (
                  <img src={quiz.coverImage} alt="" className="mb-5 aspect-[16/9] w-full rounded-[1.2rem] object-cover" />
                )}
                <div className="mb-4 flex items-center justify-between gap-3 text-xs text-[#5f564f]">
                  <span className="lm-mono text-[0.62rem] text-[#ca6706]">{quiz.category}</span>
                  <span>{quiz.difficulty}</span>
                </div>

                <h2 className="lm-display text-2xl leading-tight text-[#171310] group-hover:text-[#ca6706]">{quiz.title}</h2>
                <p className="mt-3 text-sm uppercase tracking-[0.12em] text-[#5f564f]">{quiz.topic}</p>
                <p className="mt-4 text-base leading-7 text-[#5f564f]">{quiz.description ?? 'A thoughtful challenge built for curious minds.'}</p>

                <div className="mt-5 flex items-center justify-between text-sm text-[#171310]">
                  <span>{quiz._count.questions} questions</span>
                  <span>{quiz.timeLimit > 0 ? `${quiz.timeLimit} min` : 'No time limit'}</span>
                </div>
              </Link>
            ))}
          </div>
        )}
      </section>
    </main>
  )
}
