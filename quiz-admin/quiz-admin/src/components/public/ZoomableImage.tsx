'use client'

import { useEffect, useState } from 'react'
import { ChevronLeft, ChevronRight, Minus, Plus, RotateCcw, X } from 'lucide-react'

interface ZoomableImageProps {
  src: string
  alt: string
  className?: string
  images?: { src: string; alt: string }[]
  index?: number
}

export function ZoomableImage({ src, alt, className = '', images, index = 0 }: ZoomableImageProps) {
  const [open, setOpen] = useState(false)
  const [scale, setScale] = useState(1)
  const [activeIndex, setActiveIndex] = useState(index)
  const gallery = images?.length ? images : [{ src, alt }]
  const activeImage = gallery[activeIndex]

  useEffect(() => {
    if (!open) return

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') setOpen(false)
      if (gallery.length > 1 && (event.key === 'ArrowLeft' || event.key === 'ArrowRight')) {
        event.preventDefault()
        setActiveIndex(value => (value + (event.key === 'ArrowRight' ? 1 : -1) + gallery.length) % gallery.length)
        setScale(1)
      }
    }

    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [open, gallery.length])

  function close() {
    setOpen(false)
    setScale(1)
  }

  function changeImage(direction: -1 | 1) {
    setActiveIndex(value => (value + direction + gallery.length) % gallery.length)
    setScale(1)
  }

  return (
    <>
      <button
        type="button"
        onClick={() => {
          setActiveIndex(index)
          setOpen(true)
        }}
        className={`group relative block w-full cursor-zoom-in overflow-hidden ${className}`}
        aria-label={`Open ${alt} for zoom`}
      >
        <img src={src} alt={alt} className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]" />
      </button>

      {open && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-4"
          role="dialog"
          aria-modal="true"
          aria-label={`${activeImage.alt} image viewer`}
          onClick={close}
        >
          <div className="absolute right-4 top-4 flex items-center gap-2">
            <button
              type="button"
              onClick={event => {
                event.stopPropagation()
                setScale(value => Math.max(1, value - 0.25))
              }}
              className="rounded-full bg-white/10 p-2 text-white hover:bg-white/20 disabled:opacity-40"
              aria-label="Zoom out"
              disabled={scale === 1}
            >
              <Minus className="h-5 w-5" />
            </button>
            <button
              type="button"
              onClick={event => {
                event.stopPropagation()
                setScale(value => Math.min(3, value + 0.25))
              }}
              className="rounded-full bg-white/10 p-2 text-white hover:bg-white/20 disabled:opacity-40"
              aria-label="Zoom in"
              disabled={scale === 3}
            >
              <Plus className="h-5 w-5" />
            </button>
            <button
              type="button"
              onClick={event => {
                event.stopPropagation()
                setScale(1)
              }}
              className="rounded-full bg-white/10 p-2 text-white hover:bg-white/20"
              aria-label="Reset zoom"
            >
              <RotateCcw className="h-5 w-5" />
            </button>
            <button
              type="button"
              onClick={event => {
                event.stopPropagation()
                close()
              }}
              className="rounded-full bg-white/10 p-2 text-white hover:bg-white/20"
              aria-label="Close image viewer"
            >
              <X className="h-5 w-5" />
            </button>
          </div>

          <div className="max-h-full max-w-full overflow-auto" onClick={event => event.stopPropagation()}>
            <img
              src={activeImage.src}
              alt={activeImage.alt}
              className="max-h-[90vh] max-w-[90vw] object-contain transition-transform duration-200"
              style={{ transform: `scale(${scale})` }}
            />
          </div>
          {gallery.length > 1 && (
            <>
              <button
                type="button"
                onClick={event => {
                  event.stopPropagation()
                  changeImage(-1)
                }}
                className="absolute left-4 top-1/2 -translate-y-1/2 rounded-full bg-white/10 p-3 text-white hover:bg-white/20"
                aria-label={`Previous image, ${activeIndex + 1} of ${gallery.length}`}
              >
                <ChevronLeft className="h-7 w-7" />
              </button>
              <button
                type="button"
                onClick={event => {
                  event.stopPropagation()
                  changeImage(1)
                }}
                className="absolute right-4 top-1/2 -translate-y-1/2 rounded-full bg-white/10 p-3 text-white hover:bg-white/20"
                aria-label={`Next image, ${activeIndex + 1} of ${gallery.length}`}
              >
                <ChevronRight className="h-7 w-7" />
              </button>
              <span className="absolute bottom-4 left-1/2 -translate-x-1/2 rounded-full bg-black/60 px-3 py-1 text-sm text-white">
                {activeIndex + 1} / {gallery.length}
              </span>
            </>
          )}
        </div>
      )}
    </>
  )
}
