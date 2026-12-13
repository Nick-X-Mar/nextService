'use client'

import { useRef, useState, useEffect, useCallback } from 'react'
import staticOffers from '../../../data/offers.json'
import Link from 'next/link'
import Image from 'next/image'
import Icon from '@/components/ui/Icon'
import PlusVat from '@/components/PlusVat'
import { Badge } from '@/components/ui/badge'
import { motion, useMotionValue, useSpring, type PanInfo } from 'motion/react'

interface Offer {
  id?: string
  dealId?: string
  slug: string
  image: string
  title: string
  subtitle: string
  description: string
  details: string[]
  price: string
  priceNum: number
  category: string
  workType: string
  duration: string
  icon: string
  popular?: boolean
}

/** A deal from the table is keyed by `dealId`; the shipped ones by `id`. */
const withIds = (deals: Offer[]): Offer[] => deals.map((d) => ({ ...d, id: d.dealId || d.id }))

/**
 * Folds its child away (height and all) when closed, so what follows moves up.
 * Only to the eye: a screen reader still reads it, and the panel's link can
 * still be tabbed to, which opens its card (`onFocus` below).
 */
function Fold({ open, children }: { open: boolean; children: React.ReactNode }) {
  return (
    <div
      className={`grid transition-[grid-template-rows,opacity] duration-500 ease-out ${open ? 'grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0'}`}
    >
      <div className="min-h-0 overflow-hidden">{children}</div>
    </div>
  )
}

const GAP = 24
/** Around an open card's title, price and panel: 24 above, 12 and 12 between, 16 below. */
const OPEN_CARD_SPACING = 64
/** A swipe counts past either of these: far enough, or a quick flick. */
const SWIPE_DISTANCE = 50
const SWIPE_VELOCITY = 300
const MAX_CARDS_PER_SWIPE = 3

/**
 * `initialOffers` are the server's (the page reads the table), so the jobs are
 * in the HTML as the admin has them. The fetch below then only refreshes a copy
 * that sat in a cache.
 */
export default function OffersSection({ initialOffers }: { initialOffers?: Offer[] }) {
  const [offers, setOffers] = useState<Offer[]>(() => withIds(initialOffers?.length ? initialOffers : staticOffers))
  const N = offers.length
  // The row turns without an end because a copy of it sits on either side.
  // Those copies are for the hand only, so they are added once the page runs:
  // the server's HTML holds each job once, where it used to hold three of each
  // and that is what a crawler that runs no script read. Until then the one
  // copy already carries the middle copy's indexes (and keys), so its cards
  // stay where they are when the other two arrive around them.
  const [looping, setLooping] = useState(false)
  useEffect(() => setLooping(true), [])
  const shownOffers = looping ? [...offers, ...offers, ...offers] : offers
  const firstShownIndex = looping ? 0 : N

  const containerRef = useRef<HTMLDivElement>(null)
  const wrapRef = useRef<HTMLDivElement>(null)
  const x = useMotionValue(0)
  const springX = useSpring(x, { stiffness: 300, damping: 30 })
  const physicalRef = useRef(N)
  const [activePhysical, setActivePhysical] = useState(N)
  const [revealedIndex, setRevealedIndex] = useState<number | null>(null)
  const [cardW, setCardW] = useState(0)
  const [containerW, setContainerW] = useState(0)
  // What the tallest job needs when open. The admin decides how many lines a job
  // has: at the fixed 420px, five of them pushed the title over the card's edge.
  const [openHeight, setOpenHeight] = useState(0)
  const revealTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const recenterTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const panStartX = useRef(0)
  // With a mouse a swipe ends in a click on the card under the pointer, which would
  // move the row straight back. Held until the next press, since that click comes
  // after the pan's end in some browsers and before it in others.
  const justPanned = useRef(false)

  const logicalIndex = ((activePhysical % N) + N) % N

  // Fetch deals from DB (falls back to static JSON on error)
  useEffect(() => {
    async function fetchDeals() {
      try {
        const res = await fetch('/api/hot-deals/')
        if (res.ok) {
          const data = await res.json()
          if (Array.isArray(data) && data.length > 0) setOffers(withIds(data))
        }
      } catch { /* keep static fallback */ }
    }
    fetchDeals()
  }, [])

  // A different number of jobs moves every index, so the row starts over from
  // the first. The same number leaves it where the visitor has brought it: the
  // refresh above used to send the row back to the start whenever it landed
  // after a first swipe.
  useEffect(() => {
    physicalRef.current = N
    setActivePhysical(N)
  }, [N])

  useEffect(() => {
    const measure = () => {
      if (!containerRef.current || !wrapRef.current) return
      setContainerW(containerRef.current.offsetWidth)
      const firstCard = wrapRef.current.children[0] as HTMLElement
      if (firstCard) setCardW(firstCard.offsetWidth)
    }
    measure()
    window.addEventListener('resize', measure)
    return () => window.removeEventListener('resize', measure)
  }, [])

  // Every card gets the same height, whichever is open, so opening one moves
  // nothing below the row. Measured on the parts, which keep their own height
  // while the panel is folded.
  useEffect(() => {
    const measure = () => {
      if (!wrapRef.current) return
      const needed = Array.from(wrapRef.current.children, (card) => {
        const height = (part: string) => card.querySelector<HTMLElement>(`[data-part="${part}"]`)?.offsetHeight ?? 0
        return height('title') + height('price') + height('panel') + OPEN_CARD_SPACING
      })
      setOpenHeight(Math.max(0, ...needed))
    }
    measure()
    document.fonts?.ready.then(measure)
    window.addEventListener('resize', measure)
    return () => window.removeEventListener('resize', measure)
  }, [offers])

  const getOffsetForIndex = useCallback((index: number) => {
    if (cardW <= 0 || containerW <= 0) return 0
    const cardCenter = index * (cardW + GAP) + cardW / 2
    return -(cardCenter - containerW / 2)
  }, [cardW, containerW])

  // Silently re-center to the middle copy (same visual position, different physical index)
  const recenter = useCallback(() => {
    const current = physicalRef.current
    if (current >= N && current < 2 * N) return // already in middle copy

    const equivalent = N + (((current % N) + N) % N)
    // Jump spring instantly — visually identical since edge copy = middle copy
    springX.jump(getOffsetForIndex(equivalent))
    x.set(getOffsetForIndex(equivalent))
    physicalRef.current = equivalent
    setActivePhysical(equivalent)
  }, [x, springX, getOffsetForIndex, N])

  // Animate to a physical index, then schedule re-center after spring settles
  const animateTo = useCallback((index: number) => {
    // Only a move closes the open card. Its own dot, or a swipe that fell short,
    // closed it for good: the 2s timer below starts on a change of card.
    if (index !== physicalRef.current) setRevealedIndex(null)
    physicalRef.current = index
    setActivePhysical(index)
    x.set(getOffsetForIndex(index))

    // Schedule re-center after spring settles (~400ms for this stiffness/damping)
    if (recenterTimer.current) clearTimeout(recenterTimer.current)
    recenterTimer.current = setTimeout(recenter, 500)
  }, [x, getOffsetForIndex, recenter])

  // Navigate by +1/-1 — always works, no boundaries
  const navigate = useCallback((delta: number) => {
    animateTo(physicalRef.current + delta)
  }, [animateTo])

  const scrollToLogical = useCallback((logical: number) => {
    // Find the shortest path from current position to target logical index
    const currentLogical = ((physicalRef.current % N) + N) % N
    let diff = logical - currentLogical
    // Shortest wrap: if diff > N/2, go the other way
    if (diff > N / 2) diff -= N
    if (diff < -N / 2) diff += N
    animateTo(physicalRef.current + diff)
  }, [animateTo, N])

  // Center first card on mount
  useEffect(() => {
    if (cardW > 0 && containerW > 0) {
      springX.jump(getOffsetForIndex(N))
      x.set(getOffsetForIndex(N))
    }
  }, [cardW, containerW, x, springX, getOffsetForIndex, N])

  // Auto-reveal after 2s centered
  useEffect(() => {
    if (revealTimer.current) clearTimeout(revealTimer.current)
    revealTimer.current = setTimeout(() => {
      setRevealedIndex(activePhysical)
    }, 2000)
    return () => {
      if (revealTimer.current) clearTimeout(revealTimer.current)
    }
  }, [activePhysical])

  // Cleanup timers
  useEffect(() => {
    return () => {
      if (recenterTimer.current) clearTimeout(recenterTimer.current)
    }
  }, [])

  const handlePanStart = useCallback(() => {
    // A swipe right after another: start from the middle copy, or the row runs out.
    if (recenterTimer.current) clearTimeout(recenterTimer.current)
    recenter()
    panStartX.current = x.get()
    justPanned.current = true
  }, [recenter, x])

  const handlePan = useCallback((_: PointerEvent, info: PanInfo) => {
    x.set(panStartX.current + info.offset.x)
  }, [x])

  const handlePanEnd = useCallback((_: PointerEvent, info: PanInfo) => {
    const { offset, velocity } = info
    if (Math.abs(offset.x) < SWIPE_DISTANCE && Math.abs(velocity.x) < SWIPE_VELOCITY) {
      animateTo(physicalRef.current)
      return
    }
    const direction = (offset.x || velocity.x) < 0 ? 1 : -1
    const cards = Math.round(Math.abs(offset.x) / (cardW + GAP))
    animateTo(physicalRef.current + direction * Math.min(Math.max(cards, 1), MAX_CARDS_PER_SWIPE, N))
  }, [animateTo, cardW, N])

  const handleCardClick = useCallback((extIndex: number) => {
    if (cardW <= 0 || justPanned.current) return

    if (extIndex === physicalRef.current) {
      setRevealedIndex(prev => prev === extIndex ? null : extIndex)
    } else {
      const diff = extIndex - physicalRef.current
      if (Math.abs(diff) <= 2) {
        animateTo(extIndex)
      } else {
        navigate(diff > 0 ? 1 : -1)
      }
    }
  }, [cardW, animateTo, navigate])

  return (
    <section id="offers" className="scroll-mt-4 py-14 relative overflow-hidden">
      {/* Header */}
      <div className="px-8 text-center mb-8">
        <h2 className="text-2xl md:text-3xl font-black italic tracking-tighter text-white drop-shadow-lg">
          Ολοκληρωμένες εργασίες
        </h2>
        <p className="text-white/70 text-sm mt-1 drop-shadow">
          Πραγματικές τιμές από εργασίες μέσω της πλατφόρμας μας.
        </p>
      </div>

      {/* Carousel with arrows */}
      <div className="relative">
        {/* Left Arrow */}
        <button
          onClick={() => navigate(-1)}
          aria-label="Προηγούμενη εργασία"
          className="absolute left-2 top-1/2 -translate-y-1/2 z-10 w-11 h-11 rounded-full bg-white/15 backdrop-blur-sm flex items-center justify-center opacity-100 hover:bg-white/25 active:scale-90 transition-opacity"
        >
          <Icon name="chevron_left" size="md" className="text-white" />
        </button>

        {/* Right Arrow */}
        <button
          onClick={() => navigate(1)}
          aria-label="Επόμενη εργασία"
          className="absolute right-2 top-1/2 -translate-y-1/2 z-10 w-11 h-11 rounded-full bg-white/15 backdrop-blur-sm flex items-center justify-center opacity-100 hover:bg-white/25 active:scale-90 transition-opacity"
        >
          <Icon name="chevron_right" size="md" className="text-white" />
        </button>

        <div ref={containerRef} className="overflow-hidden">
          <motion.div
            ref={wrapRef}
            className="flex select-none"
            // pan-y: the page still scrolls under a vertical swipe.
            style={{ x: springX, gap: GAP, touchAction: 'pan-y' }}
            onPointerDownCapture={() => { justPanned.current = false }}
            onPanStart={handlePanStart}
            onPan={handlePan}
            onPanEnd={handlePanEnd}
          >
          {shownOffers.map((offer, shownIndex) => {
            const extIndex = firstShownIndex + shownIndex
            const isRevealed = revealedIndex === extIndex
            // The copies either side are there for the endless swipe only: a
            // screen reader read every job three times.
            const isCopy = extIndex < N || extIndex >= 2 * N

            return (
              <div
                key={`${offer.id}-${extIndex}`}
                className="w-[80vw] md:w-[38vw] xl:w-[28vw] shrink-0"
                aria-hidden={isCopy || undefined}
                onClick={() => handleCardClick(extIndex)}
                // Tabbing onto a card's link brings that card to the middle, open.
                onFocus={() => {
                  if (extIndex !== physicalRef.current) animateTo(extIndex)
                  setRevealedIndex(extIndex)
                }}
              >
                <div
                  className="relative h-[420px] md:h-[480px] rounded-2xl overflow-hidden shadow-xl border border-white/10 bg-surface-container-lowest"
                  style={{ minHeight: openHeight || undefined }}
                >
                  <div className="absolute inset-0">
                    {/* Background image */}
                    {offer.image ? (
                      <Image
                        src={offer.image}
                        alt={offer.title}
                        fill
                        sizes="(max-width: 768px) 80vw, (max-width: 1280px) 38vw, 28vw"
                        draggable={false}
                        className="object-cover"
                      />
                    ) : (
                      <div className="absolute inset-0 bg-gradient-to-br from-primary-container/40 via-primary-container/20 to-surface-container-lowest flex items-center justify-center">
                        <span
                          className="material-symbols-outlined text-primary/40"
                          style={{
                            fontSize: 80,
                            fontVariationSettings: "'FILL' 0, 'wght' 300, 'GRAD' 0, 'opsz' 48",
                          }}
                          data-icon={offer.icon}
                          aria-hidden="true"
                        />
                      </div>
                    )}

                    {/* Gradient overlay for text readability */}
                    <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/30 to-transparent" />
                  </div>

                  {/* The text and the «Τι περιλάμβανε» panel are one column pinned
                      to the card's bottom: the panel opening pushes the text up by
                      exactly its own height. It used to be lifted a fixed 45%, and
                      on a phone the panel then sat over the price. */}
                  <div className="absolute inset-x-0 bottom-0 flex flex-col p-4">
                    <div className={`flex flex-col items-center px-2 transition-[padding] duration-500 ease-out ${isRevealed ? 'pb-3' : 'pb-4'}`}>
                      <h3 data-part="title" className="font-bold text-xl text-white text-center drop-shadow-lg">
                        {offer.title}
                      </h3>
                      <Fold open={!isRevealed}>
                        <p className="text-white/80 text-sm text-center drop-shadow pt-3">
                          {offer.subtitle}
                        </p>
                      </Fold>

                      <span data-part="price" className="mt-3 text-3xl font-black text-tertiary drop-shadow-lg">
                        {offer.price}
                        <PlusVat />
                      </span>

                      <Fold open={!isRevealed}>
                        <div className="pt-3 flex justify-center">
                          <div className="inline-flex items-center gap-1.5 bg-black/40 backdrop-blur-sm px-3 py-1.5 rounded-full">
                            <Icon name="verified" size="sm" className="text-green-600" />
                            <span className="text-xs font-bold text-white/90">
                              Εργασία & ανταλλακτικά
                            </span>
                          </div>
                        </div>
                      </Fold>
                    </div>

                    <Fold open={isRevealed}>
                      <div
                        data-part="panel"
                        className={`p-4 rounded-2xl bg-black/60 backdrop-blur-xl transition-all duration-500 ease-out space-y-3 ${
                          isRevealed ? 'translate-y-0 opacity-100' : 'translate-y-4 opacity-0'
                        }`}
                      >
                        <div className="space-y-2">
                          <h3 className="text-xs font-bold uppercase tracking-wider text-white/70">
                            Τι περιλάμβανε
                          </h3>
                          <div className="flex flex-wrap gap-1.5">
                            {offer.details.map((detail) => (
                              <Badge
                                key={detail}
                                className="rounded-full bg-white/15 text-white border-white/10 text-xs"
                              >
                                {detail}
                              </Badge>
                            ))}
                          </div>
                        </div>

                        <span className="text-sm font-bold text-green-400 block">
                          <Icon name="schedule" size="sm" className="text-green-400 inline mr-1" />
                          {offer.duration}
                        </span>

                        <Link
                          href={`/offer/${offer.slug}/`}
                          tabIndex={isCopy ? -1 : undefined}
                          className="flex items-center justify-center gap-2 w-full min-h-11 py-3 rounded-xl machined-gradient text-on-primary font-bold text-sm shadow-lg shadow-primary/20 active:scale-95 transition-transform"
                        >
                          <Icon name="build" size="sm" className="text-on-primary" />
                          {/* Six links reading only «Δες την εργασία» tell a screen
                              reader, and a crawler reading link text, nothing about
                              where each goes. */}
                          <span>Δες την εργασία<span className="sr-only">: {offer.title}</span></span>
                        </Link>
                      </div>
                    </Fold>
                  </div>
                </div>
              </div>
            )
          })}
        </motion.div>
        </div>
      </div>

      {/* Bullets */}
      <div className="flex justify-center mt-3">
        {offers.map((_, index) => (
          <button
            key={index}
            onClick={() => scrollToLogical(index)}
            aria-label={`Εργασία ${index + 1}`}
            aria-current={index === logicalIndex}
            // The dot is 10px; the button around it is a 44px target.
            className="w-11 h-11 flex items-center justify-center rounded-full"
          >
            <span
              className={`block w-2.5 h-2.5 rounded-full transition-all duration-300 ${
                index === logicalIndex
                  ? 'bg-[#ff9900] scale-125'
                  : 'bg-white/50 hover:bg-white/70'
              }`}
            />
          </button>
        ))}
      </div>

      {/* These are six jobs on six cars; the price pages say what a job usually costs. */}
      <div className="mt-8 flex justify-center px-8">
        <Link
          href="/kostos/"
          className="inline-flex items-center gap-2 rounded-full border border-white/40 bg-white/10 px-5 py-2.5 text-sm font-bold text-white backdrop-blur transition-colors duration-200 hover:bg-white/20"
        >
          Πόσο κοστίζει συνήθως
          <Icon name="arrow_forward" size="sm" />
        </Link>
      </div>
    </section>
  )
}
