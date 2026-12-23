import { useEffect, useRef, useState, type CSSProperties } from "react"
import { afterIntro } from "../state/intro"
import { smoothScrollTo } from "../effects/smoothScroll"
import { openSection } from "../state/sections"
import type { Page } from "../state/pages"

// What arrives as the reader scrolls, and how. "soft" also comes out of a
// blur; "pop" grows in. Lists reveal one item after another.
const REVEALS: [selector: string, style?: "soft" | "pop"][] = [
  [".rs-main h1", "soft"],
  [".rs-home li"],
  [".rs-lead", "soft"],
  [".rs-main section h2", "soft"],
  // Content sits inside each section's fold. Whatever is still waiting when
  // a fold opens is shown by ResumePage, since clipped items can't intersect.
  [".rs-fold-inner > .rs-dash > li"],
  [".rs-entries > li"],
  [".rs-entries > li .rs-fold-inner > p"],
  [".rs-fold-inner > .rs-entry-head"],
  [".rs-fold-inner > p:not(.rs-links)"],
  [".rs-links > a", "pop"],
]

type Section = { id: string; label: string; colour: string }

/**
 * Quickview's scroll choreography: content rises into place as it enters the
 * window, a progress line across the top takes the colour of the section
 * being read, the introduction drifts up as the page scrolls past it, and on
 * wide screens an index beside the column marks the current section with a
 * spotlight: a pool of light in the section's colour that glides from entry
 * to entry, while the other entries fall into shade by distance.
 * Visitors who prefer reduced motion get plain fades, with nothing moving.
 * The home page is one screen meant to be read at a glance, so everything on
 * it arrives together instead of waiting to be scrolled to, and its index
 * holds only the way into the film. On the Projects page the index lists the
 * projects themselves.
 */
export default function QuickviewScroll({ page: kind }: { page: Page }) {
  const [sections, setSections] = useState<Section[]>([])
  const [active, setActive] = useState(0)
  const chosen = useRef<number | null>(null)
  // The spotlight rests on the current section, and runs ahead to whichever
  // entry the pointer or keyboard is on while the index is in use.
  const [hovered, setHovered] = useState<number | null>(null)
  const list = useRef<HTMLOListElement>(null)
  const links = useRef<(HTMLAnchorElement | null)[]>([])
  const [spot, setSpot] = useState<{ y: number; h: number; w: number } | null>(null)
  const lit = hovered ?? active

  useEffect(() => {
    const page = document.querySelector<HTMLElement>(".rs-page")
    if (!page) return
    // Home needs no section index: it is one screen, and the top bar has the pages.
    const heads =
      kind === "quick"
        ? []
        : [
            ...page.querySelectorAll<HTMLElement>(
              kind === "projects" ? ".rs-entries > li[id], #rs-contact" : ".rs-main section h2[id]",
            ),
          ]
    setSections(
      heads.map((h) => ({
        id: h.id,
        label: h.dataset.label || h.querySelector(".sr-only")?.textContent || h.textContent || "",
        colour: getComputedStyle(h).getPropertyValue(h.tagName === "LI" ? "--accent" : "--h2").trim() || "currentColor",
      })),
    )
    // With reduced motion, content still arrives, but as a plain fade.
    const still = !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches
    const observe = typeof IntersectionObserver !== "undefined"

    // Reveal on scroll. Elements entering together are staggered in page order.
    let seen: IntersectionObserver | undefined
    let pending: HTMLElement[] = []
    if (observe) {
      page.dataset.fx = still ? "fade" : "move"
      const targets: HTMLElement[] = []
      for (const [selector, style] of REVEALS)
        for (const element of page.querySelectorAll<HTMLElement>(selector)) {
          element.dataset.reveal = style ?? ""
          targets.push(element)
        }
      seen = new IntersectionObserver(
        (entries) => {
          const arriving = entries
            .filter((entry) => entry.isIntersecting)
            .map((entry) => entry.target as HTMLElement)
            .sort((a, b) => (a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1))
          arriving.forEach((element, i) => {
            element.style.setProperty("--d", `${Math.min(i, 10) * 70}ms`)
            element.dataset.shown = ""
            seen?.unobserve(element)
          })
        },
        { rootMargin: "0px 0px -8% 0px", threshold: 0.12 },
      )
      pending = targets
    }
    // Content starts arriving as the opening loader clears.
    const stopWaiting = afterIntro(() => {
      if (kind === "quick") {
        for (const element of pending) element.dataset.shown = ""
        pending = []
      }
      for (const element of pending) seen?.observe(element)
    }, kind === "quick" ? 0 : 200)

    // Progress, the current section, and the introduction's drift.
    let raf = 0
    const update = () => {
      raf = 0
      const max = document.documentElement.scrollHeight - window.innerHeight
      const progress = max > 0 ? Math.min(1, Math.max(0, window.scrollY / max)) : 0
      page.style.setProperty("--progress", progress.toFixed(4))
      // A section is current once its heading passes the reading line. The
      // closing sections are short and the page runs out of scroll before
      // their headings get that high, so over the last stretch the line
      // slides down the window and each still takes its turn.
      const height = window.innerHeight
      const remaining = Math.max(0, max - window.scrollY)
      const reach = Math.min(1, Math.max(0, 1 - remaining / (height * 0.6)))
      const line = height * (0.35 + 0.57 * reach)
      let current = 0
      heads.forEach((h, i) => {
        if (h.getBoundingClientRect().top < line) current = i
      })
      // At the very bottom the last section is current even if it is short.
      if (max > 0 && window.scrollY >= max - 2) current = Math.max(0, heads.length - 1)
      // A section chosen in the index stays marked while the page glides to
      // it, even where the page cannot scroll its heading all the way up.
      setActive(chosen.current ?? current)
      if (!still) page.style.setProperty("--drift", `${Math.min(window.scrollY, 600) * -0.18}px`)
      // A jump (a section link, the End key) can pass content without it ever
      // intersecting; whatever is already above the window simply appears.
      if (pending.length)
        pending = pending.filter((element) => {
          if ("shown" in element.dataset) return false
          if (element.getBoundingClientRect().bottom >= 0) return true
          element.style.setProperty("--d", "0ms")
          element.dataset.shown = ""
          seen?.unobserve(element)
          return false
        })
    }
    const schedule = () => {
      if (!raf) raf = window.requestAnimationFrame(update)
    }
    // The reader taking the wheel again ends a choice made in the index.
    const release = () => {
      if (chosen.current === null) return
      chosen.current = null
      schedule()
    }
    update()
    window.addEventListener("scroll", schedule, { passive: true })
    window.addEventListener("resize", schedule)
    for (const type of ["wheel", "touchstart", "keydown"])
      window.addEventListener(type, release, { passive: true })
    return () => {
      stopWaiting()
      seen?.disconnect()
      window.cancelAnimationFrame(raf)
      window.removeEventListener("scroll", schedule)
      window.removeEventListener("resize", schedule)
      for (const type of ["wheel", "touchstart", "keydown"]) window.removeEventListener(type, release)
      delete page.dataset.fx
    }
  }, [kind])

  // Measure the lit entry so the light can glide to it. Fonts arriving late
  // or the window resizing change the labels' widths, so watch the list too.
  useEffect(() => {
    const ol = list.current
    if (!ol) return
    const measure = () => {
      const link = links.current[lit]
      if (!link || !link.offsetHeight) return setSpot(null)
      const label = link.querySelector<HTMLElement>(".rs-index-label")
      // Each entry is the offset parent of its link; the entries sit at the
      // list's left edge, so adding the entry's offset gives list coordinates.
      setSpot({
        y: (link.parentElement?.offsetTop ?? 0) + link.offsetTop,
        h: link.offsetHeight,
        w: label ? label.offsetLeft + label.offsetWidth : link.offsetWidth,
      })
    }
    measure()
    if (typeof ResizeObserver === "undefined") return
    const watch = new ResizeObserver(measure)
    watch.observe(ol)
    return () => watch.disconnect()
  }, [lit, sections.length])

  const colour = sections[active]?.colour
  return (
    <>
      {kind !== "quick" && (
        <div className="rs-progress" aria-hidden="true" style={colour ? { background: colour } : undefined} />
      )}
      {(kind === "quick" || sections.length > 0) && (
        <nav
          className="rs-index"
          aria-label={kind === "quick" ? "More" : "Sections"}
          data-spot={spot ? "on" : undefined}
          data-previewing={hovered !== null && hovered !== active ? "" : undefined}
          style={
            {
              "--spot-c": sections[lit]?.colour,
              "--spot-y": `${spot?.y ?? 0}px`,
              "--spot-h": `${spot?.h ?? 0}px`,
              "--spot-w": `${spot?.w ?? 0}px`,
            } as CSSProperties
          }
          onPointerLeave={() => setHovered(null)}
          onBlur={(event) => {
            if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setHovered(null)
          }}
        >
          <ol ref={list}>
            <li className="rs-index-spot" aria-hidden="true" />
            {sections.map((section, i) => (
              <li
                key={section.id}
                data-far={Math.min(Math.abs(i - lit), 3)}
                style={{ "--c": section.colour } as CSSProperties}
              >
                <a
                  ref={(element) => {
                    links.current[i] = element
                  }}
                  href={`#${section.id}`}
                  aria-current={i === active ? "true" : undefined}
                  onPointerEnter={() => setHovered(i)}
                  onFocus={() => setHovered(i)}
                  onClick={(event) => {
                    event.preventDefault()
                    chosen.current = i
                    setActive(i)
                    openSection(section.id)
                    const target = document.getElementById(section.id)?.closest("li, section")
                    if (target) smoothScrollTo(target)
                  }}
                >
                  <span className="rs-index-tick" />
                  <span className="rs-index-label">{section.label}</span>
                </a>
              </li>
            ))}
            <FilmEntry />
          </ol>
        </nav>
      )}
    </>
  )
}

/** Last in the index: the way into the film. Pointing at it or tabbing to it
 *  opens a small frame that plays the film's opening; it stops when you leave.
 *  With reduced motion the frame holds a still instead. */
function FilmEntry() {
  const video = useRef<HTMLVideoElement>(null)
  const play = () => {
    const v = video.current
    if (!v || window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return
    v.play?.()?.catch?.(() => {})
  }
  const stop = () => video.current?.pause?.()
  return (
    <li className="rs-index-film" onPointerEnter={play} onPointerLeave={stop} onFocus={play} onBlur={stop}>
      <a href="/film" aria-label="Make it cool: watch the film version">
        <span className="rs-index-play" aria-hidden="true">
          <svg width="7" height="9" viewBox="0 0 7 9">
            <path d="M0 0 7 4.5 0 9Z" fill="currentColor" />
          </svg>
        </span>
        <span className="rs-index-label">Make it cool</span>
      </a>
      <span className="rs-index-peek" aria-hidden="true">
        <video ref={video} src="/film/film-peek.mp4" poster="/film/film-peek.webp" muted loop playsInline preload="none" />
      </span>
    </li>
  )
}
