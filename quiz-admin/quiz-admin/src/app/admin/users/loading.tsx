import { LoaderCircle } from 'lucide-react'

export default function Loading() {
  return <div className="lm-state" role="status"><LoaderCircle className="animate-spin" /> Loading…</div>
}
