import { ShareButton } from '@/components/public/ShareButton'

export default function ShareArtworkButton({ title, url }: { title: string; url?: string }) {
  return <ShareButton title={title} url={url} label="Share artwork" />
}