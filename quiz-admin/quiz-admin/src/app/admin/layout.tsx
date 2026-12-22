'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useState } from 'react'
import { LayoutDashboard, ListChecks, Palette, FileText, Building2, ImageIcon, MessageSquare,
  Users, GraduationCap, Sparkles, Info, Store, Package, ShoppingBag, ChevronDown } from 'lucide-react'
import LogoutButton from '@/components/ui/LogoutButton'

const links = [
  ['/admin', 'Dashboard', LayoutDashboard],
  ['/admin/merchants', 'Merchant applications', Store],
  ['/admin/digital-products', 'Store products', Package],
  ['/admin/orders', 'Store orders', ShoppingBag],
  ['/admin/quizzes', 'All Quizzes', ListChecks],
  ['/admin/courses', 'Courses', GraduationCap],
  ['/admin/blogs', 'Blogs', FileText],
  ['/admin/art', 'Art Store', Palette],
  ['/admin/portraits', 'Art & Portraits', ImageIcon],
  ['/admin/architecture', 'Architecture', Building2],
  ['/admin/messages', 'Messages', MessageSquare],
  ['/admin/users', 'Users', Users],
  ['/admin/about', 'About page', Info],
] as const

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  const path = usePathname()
  const [open, setOpen] = useState(false)
  return <div className="studio">
    <aside>
      <div className="flex items-center justify-between gap-3">
        <Link href="/admin" className="lm-display text-xl" onClick={() => setOpen(false)}>Studio dashboard</Link>
        <button className="flex items-center gap-1 text-sm lg:hidden" aria-controls="studio-nav"
          aria-expanded={open} onClick={() => setOpen(!open)}>Menu <ChevronDown size={16} /></button>
      </div>
      <div id="studio-nav" className={open ? 'block' : 'hidden lg:block'}>
        <nav aria-label="Admin tools">
          {links.map(([href, title, Icon]) => <Link key={href} href={href} onClick={() => setOpen(false)}
            aria-current={path === href || (href !== '/admin' && path.startsWith(href + '/')) ? 'page' : undefined}>
            <Icon size={17} />{title}
          </Link>)}
        </nav>
        <LogoutButton />
        <p className="mt-4 flex items-center gap-2 text-xs text-gray-500"><Sparkles size={14} />Curate the homepage</p>
      </div>
    </aside>
    <div className="studio-content">{children}</div>
  </div>
}
