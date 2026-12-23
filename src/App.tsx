import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import Logo from './components/Logo'
import CommandMenu from './components/CommandMenu'
import { ASCII_MIRROR_EVENT } from './state/commands'
import { getContent } from './content/data'
import { AudioProvider } from './state/audio'
import { PreferencesProvider } from './state/preferences'
import { introReady } from './state/intro'
import { jumpToTop, smoothScrollTo } from './effects/smoothScroll'
import { isPage, PAGES, pageOf, type Page } from './state/pages'
import './modes.css'

// 'lost' is the 404 page, for any address the site does not have.
type Mode = 'film' | Page | 'lost'
// Each mode loads only its own code: Quickview visitors never download the film.
const quickview = () => import('./components/ResumePage')
const loaders = {
  film: () => import('./components/CinematicPortfolio'),
  quick: quickview,
  experience: quickview,
  projects: quickview,
  lost: () => import('./components/NotFound'),
}
const Film = lazy(loaders.film)
const Quickview = lazy(quickview)
const Lost = lazy(loaders.lost)
// Start fetching a mode the moment a visitor shows intent (hover, focus,
// touch), so by the click it is already here and the switch is instant.
const fetched = new Map<Mode, Promise<unknown>>()
const prefetchMode = (mode: Mode) => {
  if (!fetched.has(mode)) fetched.set(mode, loaders[mode]().catch(() => fetched.delete(mode)))
  return fetched.get(mode)!
}
// The camera mirror loads only when someone opens it.
const AsciiMirror = lazy(() => import('./components/AsciiMirror'))
// Quickview is the site: a home page, /experience and /projects. The film is
// an extra at /film.
const pathOf = (mode: Mode) =>
  mode === 'film' ? '/film' : PAGES.find((item) => item.page === mode)?.path ?? window.location.pathname
const FILM_PATH = /^\/film\/?$/
const modeOf = (pathname: string): Mode =>
  FILM_PATH.test(pathname) ? 'film' : pageOf(pathname) ?? 'lost'
const arriving: Record<Mode, string> = { film: 'Entering the film', quick: 'Opening Quickview', experience: 'Opening Experience', projects: 'Opening Projects', lost: 'Page not found' }
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))
type ViewTransitionStart = (update: () => void) => {
  finished: Promise<void>
  ready?: Promise<void>
  skipTransition?: () => void
}
// Browsers with view transitions morph the 李 mark between the two headers
// and reveal the new mode in a widening circle from the click. Others, and
// visitors who prefer reduced motion, get the curtain.
const viewTransition = (): ViewTransitionStart | undefined => {
  if (typeof document === 'undefined') return undefined
  const start = (document as Document & { startViewTransition?: ViewTransitionStart }).startViewTransition
  if (typeof start !== 'function') return undefined
  if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return undefined
  return start.bind(document)
}

// Mounts with the first view, once its code has arrived, and lets the opening
// loader finish.
function IntroReady() {
  useEffect(() => introReady(), [])
  return null
}

export default function App() {
  const [mode, setMode] = useState<Mode>(() =>
    typeof window === 'undefined' ? 'quick' : modeOf(window.location.pathname),
  )
  // The curtain rises from below, holds while the other mode loads, then
  // leaves through the top.
  const [curtain, setCurtain] = useState<'idle' | 'in' | 'out'>('idle')
  const [heading, setHeading] = useState<Mode>(mode)
  const current = useRef(mode)
  const busy = useRef(false)
  // A navigation asked for mid-switch (a quick Back, say) runs right after it
  // instead of being dropped.
  const queued = useRef<{ target: Mode; push: boolean } | null>(null)
  const origin = useRef({ x: 0, y: 0 })
  const [mirror, setMirror] = useState(false)
  const closeMirror = useCallback(() => setMirror(false), [])

  const go = useCallback(async (target: Mode, push: boolean): Promise<void> => {
    if (busy.current) {
      queued.current = { target, push }
      return
    }
    if (target === current.current) return
    // Between Quickview's own pages there is nothing to load or cover.
    if (isPage(target) && isPage(current.current)) {
      if (push) window.history.pushState(null, '', pathOf(target))
      current.current = target
      flushSync(() => setMode(target))
      jumpToTop()
      return
    }
    busy.current = true
    const settle = () => {
      busy.current = false
      const next = queued.current
      queued.current = null
      if (next) void go(next.target, next.push)
    }
    const morph = viewTransition()
    if (morph) {
      // Load first so the swap inside the transition is instant.
      await prefetchMode(target)
      const root = document.documentElement
      root.style.setProperty('--vt-x', `${origin.current.x}px`)
      root.style.setProperty('--vt-y', `${origin.current.y}px`)
      root.dataset.modeTransition = target
      try {
        const transition = morph(() => {
          flushSync(() => {
            if (push) window.history.pushState(null, '', pathOf(target))
            current.current = target
            setMode(target)
          })
          window.scrollTo?.(0, 0)
        })
        // An aborted transition (a hidden tab, say) still swaps the mode.
        transition.ready?.catch(() => {})
        transition.finished.catch(() => {})
        // A background tab can hold the animation; never leave navigation
        // locked. A transition still running holds every click, so end it.
        const done = await Promise.race([transition.finished.then(() => true, () => true), wait(1400).then(() => false)])
        if (!done) transition.skipTransition?.()
      } catch {
        // A skipped transition still swapped the mode.
      }
      delete root.dataset.modeTransition
      settle()
      return
    }
    setHeading(target)
    setCurtain('in')
    // Cover the page and fetch the other mode at the same time.
    await Promise.all([prefetchMode(target), wait(560)])
    if (push) window.history.pushState(null, '', pathOf(target))
    current.current = target
    setMode(target)
    window.scrollTo?.(0, 0)
    await wait(380)
    setCurtain('out')
    await wait(560)
    setCurtain('idle')
    settle()
  }, [])

  const navigate = useCallback((target: Mode) => {
    origin.current = { x: window.innerWidth / 2, y: window.innerHeight / 2 }
    void go(target, true)
  }, [go])

  useEffect(() => {
    // The old Quickview addresses settle on the home page's own address.
    const { pathname, search, hash } = window.location
    if (pathname !== '/' && pageOf(pathname) === 'quick') window.history.replaceState(null, '', `/${search}${hash}`)
    const click = (event: MouseEvent) => {
      if (event.defaultPrevented || event.button || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey)
        return
      const link = (event.target as Element | null)?.closest?.('a[href]') as HTMLAnchorElement | null
      if (!link || link.target === '_blank' || link.hasAttribute('download')) return
      const url = new URL(link.href, window.location.href)
      if (url.origin !== window.location.origin || url.hash) return
      if (modeOf(url.pathname) === 'lost') return
      event.preventDefault()
      // A link to the page already open goes back to the top.
      if (modeOf(url.pathname) === current.current) {
        smoothScrollTo(0)
        return
      }
      origin.current = { x: event.clientX, y: event.clientY }
      void go(modeOf(url.pathname), true)
    }
    const intent = (event: Event) => {
      const link = (event.target as Element | null)?.closest?.('a[href]') as HTMLAnchorElement | null
      if (!link) return
      const url = new URL(link.href, window.location.href)
      if (url.origin !== window.location.origin) return
      const target = modeOf(url.pathname)
      if (target !== 'lost' && target !== current.current) void prefetchMode(target)
    }
    const showMirror = () => setMirror(true)
    window.addEventListener(ASCII_MIRROR_EVENT, showMirror)
    const back = () => {
      origin.current = { x: window.innerWidth / 2, y: window.innerHeight / 2 }
      void go(modeOf(window.location.pathname), false)
    }
    document.addEventListener('click', click)
    for (const type of ['pointerover', 'focusin', 'touchstart'] as const)
      document.addEventListener(type, intent, { passive: true })
    window.addEventListener('popstate', back)
    return () => {
      window.removeEventListener(ASCII_MIRROR_EVENT, showMirror)
      document.removeEventListener('click', click)
      for (const type of ['pointerover', 'focusin', 'touchstart'] as const) document.removeEventListener(type, intent)
      window.removeEventListener('popstate', back)
    }
  }, [go])

  return (
    <PreferencesProvider>
      <AudioProvider tracks={getContent().tracks}>
        <Suspense fallback={null}>
          {mode === 'film' ? <Film /> : mode === 'lost' ? <Lost /> : <Quickview page={mode} />}
          <IntroReady />
        </Suspense>
        <CommandMenu mode={mode} go={navigate} prefetch={prefetchMode} />
        {mirror && (
          <Suspense fallback={null}>
            <AsciiMirror onClose={closeMirror} />
          </Suspense>
        )}
        <div className="mode-curtain" data-state={curtain} aria-hidden={curtain === 'idle'}>
          {curtain !== 'idle' && <Logo write pace={0.55} />}
          <p role="status">
            {curtain === 'idle' ? '' : arriving[heading]}
          </p>
          <span className="mode-curtain-bar" />
        </div>
      </AudioProvider>
    </PreferencesProvider>
  )
}
