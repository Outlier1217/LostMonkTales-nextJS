import Link from 'next/link'
import Image from 'next/image'
import { ArrowRight, BookOpenText } from 'lucide-react'
import Landscape from './Landscape'

export default function Hero() {
  return <section className="section-shell hero">
    <div className="hero-copy">
      <p className="lm-mono">Stories · Quizzes · Art · Architecture</p>
      <h1 className="lm-display">Lost Monk<br /><em>Tales</em></h1>
      <p className="hero-intro">A refined collection of long-form stories, immersive quizzes, artwork, and thoughtful spaces shaped by memory, craft, and curiosity.</p>
      <div className="mt-7 flex flex-wrap items-center gap-4">
        <Link href="/blogs" className="lm-action">Read the Journal <ArrowRight size={17} /></Link>
        <Link href="/quizzes" className="hero-quiz"><BookOpenText size={17} /> Explore Quizzes</Link>
      </div>
    </div>
    <div className="hero-art">
      <Landscape />
      <Image src="/logo.png" alt="Lost Monk Tales" width={132} height={40} className="hero-signature" />
    </div>
  </section>
}
