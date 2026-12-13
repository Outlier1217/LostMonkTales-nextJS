'use client'

import { FormEvent, useState } from 'react'
import { ArrowRight, Mail, CheckCircle2 } from 'lucide-react'

type NewsletterSignupProps = {
  title?: string
  description?: string
  compact?: boolean
}

export default function NewsletterSignup({
  title = 'Enjoying what you discover?',
  description = 'Get thoughtful stories, new quizzes, creative work, and fresh releases from Lost Monk Tales delivered to your inbox.',
  compact = false,
}: NewsletterSignupProps) {
  const [email, setEmail] = useState('')
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setMessage('')
    setError('')
    setLoading(true)
    try {
      const response = await fetch('/api/newsletter/subscribe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email }),
      })
      const data = await response.json()
      if (!response.ok) throw new Error(data.error || 'Unable to subscribe right now.')
      setMessage(data.message || 'Check your inbox to confirm your subscription.')
      setEmail('')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong. Please try again.')
    } finally {
      setLoading(false)
    }
  }

  return (
    <section aria-label="Newsletter subscription" className={`relative overflow-hidden rounded-[1.8rem] border border-[#5b4533] bg-[#211a15] text-[#f7f2eb] shadow-[0_18px_45px_rgba(23,19,16,0.10)] ${compact ? 'p-6 md:p-7' : 'my-12 p-7 md:p-10'}`}>
      <div className="pointer-events-none absolute -right-12 -top-16 h-48 w-48 rounded-full bg-[#f2801c]/10 blur-3xl" />
      <div className="relative grid gap-6 md:grid-cols-[1fr_0.9fr] md:items-center">
        <div>
          <p className="lm-mono mb-3 text-[0.62rem] uppercase tracking-[0.18em] text-[#f2801c]">The Lost Monk Letter</p>
          <h2 className="lm-display text-3xl leading-tight md:text-4xl">{title}</h2>
          <p className="mt-3 max-w-xl text-sm leading-7 text-[#c9bbb0]">{description}</p>
        </div>
        <form onSubmit={handleSubmit} className="flex flex-col gap-3 sm:flex-row md:flex-col lg:flex-row">
          <label className="flex min-w-0 flex-1 items-center gap-3 rounded-full border border-[#655346] bg-[#171310] px-4 py-3 focus-within:border-[#f2801c]">
            <Mail className="h-4 w-4 shrink-0 text-[#f2801c]" />
            <span className="sr-only">Email address</span>
            <input
              type="email"
              required
              value={email}
              onChange={event => setEmail(event.target.value)}
              placeholder="Your email address"
              className="min-w-0 w-full bg-transparent text-sm text-[#f7f2eb] outline-none placeholder:text-[#9d8d81]"
            />
          </label>
          <button type="submit" disabled={loading} className="inline-flex shrink-0 items-center justify-center gap-2 rounded-full bg-[#f2801c] px-6 py-3 text-sm font-semibold text-[#171310] transition hover:bg-[#ff9b42] disabled:cursor-not-allowed disabled:opacity-60">
            {loading ? 'Submitting…' : 'Subscribe'} <ArrowRight className="h-4 w-4" />
          </button>
        </form>
      </div>
      {(message || error) && (
        <p role="status" className={`relative mt-4 flex items-center gap-2 text-sm ${error ? 'text-red-300' : 'text-[#bfe4c5]'}`}>
          {!error && <CheckCircle2 className="h-4 w-4" />}{message || error}
        </p>
      )}
      <p className="relative mt-3 text-xs text-[#9d8d81]">No spam. You can unsubscribe from any update email.</p>
    </section>
  )
}
