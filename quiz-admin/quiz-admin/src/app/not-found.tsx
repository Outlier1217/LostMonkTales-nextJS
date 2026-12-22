import Link from 'next/link'

export default function NotFound() {
  return <section className="lm-state">
    <p className="lm-mono">404</p>
    <h1 className="lm-display text-4xl">Page not found</h1>
    <Link className="lm-action" href="/">Back to Lost Monk Tales</Link>
  </section>
}
