import type { Metadata } from 'next'
import './globals.css'
import { Fraunces, Inter, IBM_Plex_Mono } from 'next/font/google'
import { SiteHeader } from '@/components/public/SiteHeader'
import { SiteFooter } from '@/components/public/SiteFooter'

const fraunces = Fraunces({ subsets: ['latin'], variable: '--font-fraunces', weight: ['400', '500', '600'] })
const inter = Inter({ subsets: ['latin'], variable: '--font-inter' })
const plexMono = IBM_Plex_Mono({ subsets: ['latin'], variable: '--font-plex-mono', weight: ['400', '500'] })

export const metadata: Metadata = {
  metadataBase: new URL('https://lostmonktales.com'),
  title: {
    default: 'Lost Monk Tales',
    template: '%s | Lost Monk Tales',
  },
  description: 'Lost Monk Tales brings together stories, art, architecture, and immersive quizzes in one refined world.',
  applicationName: 'Lost Monk Tales',
  icons: {
    icon: '/lostmonktales-logo.png',
    shortcut: '/lostmonktales-logo.png',
    apple: '/lostmonktales-logo.png',
  },
  openGraph: {
    title: 'Lost Monk Tales',
    description: 'Stories, architecture, art and curated experiences from Lost Monk Tales.',
    type: 'website',
  },
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning className={`${fraunces.variable} ${inter.variable} ${plexMono.variable}`}>
      <head>
        {/* Apply the saved preference before the browser paints any page content. */}
        <script dangerouslySetInnerHTML={{ __html: `(function(){
          var t;
          try { t = localStorage.getItem('lm-theme') } catch(e) {}
          document.documentElement.dataset.theme = t === 'light' || t === 'dark' ? t :
            (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light')
        })()` }} />
      </head>
      <body>
        <div className="site-shell">
          <SiteHeader />
          {children}
          <SiteFooter />
        </div>
      </body>
    </html>
  )
}
