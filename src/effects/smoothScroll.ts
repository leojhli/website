import Lenis from "lenis"
import "lenis/dist/lenis.css"

// Quickview's page scroll glides: wheel and trackpad input ease into place
// instead of jumping, and jumps to a section travel there on one curve.
// Touch keeps the phone's own scrolling, and visitors who prefer reduced
// motion keep plain scrolling.
let lenis: Lenis | null = null

const glide = (t: number) => 1 - Math.pow(1 - t, 4)

/** Starts smooth scrolling for the page. Returns a function that stops it. */
export function startSmoothScroll() {
  if (typeof window === "undefined" || typeof requestAnimationFrame === "undefined") return () => {}
  if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return () => {}
  if (!window.matchMedia?.("(pointer: fine)").matches) return () => {}
  const instance = new Lenis({
    lerp: 0.1,
    autoRaf: true,
    // The command menu, hover cards and other panels scroll on their own.
    allowNestedScroll: true,
    prevent: (node) => !!node.closest?.("dialog, [data-lenis-prevent]"),
    stopInertiaOnNavigate: true,
  })
  lenis = instance
  return () => {
    instance.destroy()
    if (lenis === instance) lenis = null
  }
}

/** Goes to the top at once, for a new page; ends any glide still running. */
export function jumpToTop() {
  if (lenis) lenis.scrollTo(0, { immediate: true, force: true })
  else window.scrollTo?.(0, 0)
}

/** Scrolls the page to an element or offset, gliding when smooth scroll is on. */
export function smoothScrollTo(target: Element | number) {
  if (lenis) {
    lenis.scrollTo(target, { duration: 1.2, easing: glide })
    return
  }
  if (typeof target === "number") window.scrollTo?.({ top: target, behavior: "smooth" })
  else target.scrollIntoView?.({ behavior: "smooth", block: "start" })
}
