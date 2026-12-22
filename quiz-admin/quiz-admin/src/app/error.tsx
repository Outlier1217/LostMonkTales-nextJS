'use client'

export default function PageError({ reset }: { reset: () => void }) {
  return <section className="lm-state" role="alert">
    <h1 className="lm-display text-3xl">We couldn’t load this page</h1>
    <p>Check your connection and try again.</p>
    <button className="lm-action" onClick={reset}>Try again</button>
  </section>
}
