import { Decrypt } from "./TextFx"
import { openAsciiMirror } from "../state/commands"
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react"
import { getContent, type Experience } from "../content/data"
import Logo from "./Logo"
import NameScramble from "./NameScramble"
import ResumeLink from "./ResumeLink"
import ShortcutKeys from "./ShortcutKeys"
import ThemeToggle from "./ThemeToggle"
import QuickviewBackdrop from "./QuickviewBackdrop"
import QuickviewScroll from "./QuickviewScroll"
import Rich from "./Rich"
import ContactIcon from "./ContactIcon"
import PreviewLink from "./PreviewLink"
import ProjectDemo from "./ProjectDemo"
import ClickSounds from "./ClickSounds"
import VisitorCount from "./VisitorCount"
import Cursor from "./Cursor"
import { smoothScrollTo, startSmoothScroll } from "../effects/smoothScroll"
import { OPEN_SECTION, openSection } from "../state/sections"
import "../resume.css"
import "../cursor.css"

const c = getContent()
const filled = (value: string | undefined) =>
  !!value?.trim() && !value.trim().startsWith("[")
const contacts = c.contacts.filter((item) => item.href && item.id !== "resume")

const UW_GOLD = "#bc8c30"
const tint = (accent?: string) => (accent ? ({ "--accent": accent } as CSSProperties) : undefined)
// Each link gets a colour from the page palette.
const CONTACT_COLOURS: Record<string, string> = {
  email: "#bc8c30",
  linkedin: "#4e9cda",
  github: "#9b85d7",
  x: "var(--rs-fg)",
  instagram: "#ce7499",
}

function Org({ item }: { item: Pick<Experience, "organization" | "logo" | "url" | "accent" | "preview"> }) {
  const body = (
    <>
      {item.logo && <img src={item.logo} alt="" width="16" height="16" />}
      {item.organization}
    </>
  )
  return item.url ? (
    <PreviewLink className="rs-org" style={tint(item.accent)} href={item.url} preview={item.preview}>
      {body}
    </PreviewLink>
  ) : (
    <span className="rs-org" style={tint(item.accent)}>
      {body}
    </span>
  )
}

const Chevron = () => (
  <svg className="rs-fold-chevron" viewBox="0 0 12 12" width="12" height="12" aria-hidden="true">
    <path d="M3 4.5 6 7.5 9 4.5" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
)

/**
 * Shared by every fold. While a fold is shut or moving, its content is
 * clipped; once fully open the clip comes off (data-settled), so accent bars
 * and the clips in the right margin can sit outside the column. Content that
 * never got to scroll into view while folded is shown as the fold opens.
 */
function useFold(open: boolean) {
  const body = useRef<HTMLDivElement>(null)
  const first = useRef(true)
  useEffect(() => {
    const element = body.current
    if (!element) return
    const initial = first.current
    first.current = false
    if (!open) {
      delete element.dataset.settled
      return
    }
    if (!initial) {
      const waiting = element.querySelectorAll<HTMLElement>("[data-reveal]:not([data-shown])")
      waiting.forEach((item, i) => {
        item.style.setProperty("--d", `${Math.min(i, 10) * 50}ms`)
        item.dataset.shown = ""
      })
    }
    const still = !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches
    if (initial || still) {
      element.dataset.settled = ""
      return
    }
    const settle = () => {
      element.dataset.settled = ""
    }
    const done = (event: TransitionEvent) => {
      if (event.target === element && event.propertyName === "grid-template-rows") settle()
    }
    element.addEventListener("transitionend", done)
    const fallback = window.setTimeout(settle, 700)
    return () => {
      element.removeEventListener("transitionend", done)
      window.clearTimeout(fallback)
    }
  }, [open])
  return body
}

const Tags = ({ items, label }: { items: string[]; label: string }) => (
  <ul className="rs-tags" aria-label={label}>
    {items.map((item) => (
      <li key={item}>{item}</li>
    ))}
  </ul>
)

/** The mark an entry hangs from: a logo, or an icon tinted in its colour. */
function Mark({ logo, children }: { logo?: string; children?: ReactNode }) {
  return (
    <span className="rs-mark" data-icon={logo ? undefined : ""} aria-hidden="true">
      {logo ? <img src={logo} alt="" width="40" height="40" /> : children}
    </span>
  )
}

/**
 * One experience or project. Its mark sits beside the title and a line in the
 * entry's colour runs from it down past everything that belongs to it. The
 * heading opens and closes the bullets (and any demo) below it; links in it
 * still just open. A jump to the entry opens it first.
 */
function Entry({ id, accent, node, title, children, details }: { id: string; accent?: string; node: ReactNode; title: ReactNode; children: ReactNode; details: ReactNode }) {
  const [open, setOpen] = useState(true)
  const body = useFold(open)
  const toggle = () => setOpen((o) => !o)
  useEffect(() => {
    const show = (event: Event) => {
      if ((event as CustomEvent<string>).detail === id) setOpen(true)
    }
    window.addEventListener(OPEN_SECTION, show)
    return () => window.removeEventListener(OPEN_SECTION, show)
  }, [id])
  return (
    <li id={id} style={tint(accent)} data-open={open}>
      <div
        className="rs-entry-head rs-entry-fold"
        onClick={(event) => {
          if (!(event.target as HTMLElement).closest("a, button")) toggle()
        }}
      >
        {node}
        <h3>
          {title}
          <button
            type="button"
            className="rs-fold rs-entry-toggle"
            aria-expanded={open}
            aria-controls={`${id}-body`}
            aria-label={open ? "Hide details" : "Show details"}
            onClick={toggle}
          >
            <Chevron />
          </button>
        </h3>
        {children}
      </div>
      <div ref={body} id={`${id}-body`} className="rs-fold-body" data-open={open} inert={!open}>
        <div className="rs-fold-inner">{details}</div>
      </div>
    </li>
  )
}

/** From "Currently" down to the full entry it is about. */
function jumpToEntry(id: string) {
  openSection("rs-experience")
  openSection(id)
  const entry = document.getElementById(id)
  if (entry) smoothScrollTo(entry)
}

/**
 * A section heading that folds its content away. The heading is a button;
 * the body eases shut (instantly with reduced motion) and is inert while
 * closed. Anything nested inside, like Non-Technical inside Experience,
 * closes with it.
 */
function Fold({
  id,
  label,
  open,
  onToggle,
  sub = false,
  children,
}: {
  id: string
  label: string
  open: boolean
  onToggle: () => void
  sub?: boolean
  children: ReactNode
}) {
  const body = useFold(open)
  const Heading = sub ? "h3" : "h2"
  return (
    <>
      <Heading id={id} className={sub ? "rs-subhead" : undefined} data-index={sub ? "off" : undefined} data-open={open}>
        <button type="button" className="rs-fold" aria-expanded={open} aria-controls={`${id}-body`} onClick={onToggle}>
          <Decrypt text={label} />
          <Chevron />
        </button>
      </Heading>
      <div ref={body} id={`${id}-body`} className="rs-fold-body" data-open={open} inert={!open}>
        <div className="rs-fold-inner">{children}</div>
      </div>
    </>
  )
}

/** Quickview: everything on one quiet page, with no film or waiting. */
export default function ResumePage() {
  useEffect(() => {
    document.title = `${c.profile.displayName} — ${c.profile.chineseName}`
  }, [])
  useEffect(() => startSmoothScroll(), [])
  // The top edge only blurs once there is text scrolling under it.
  const [scrolled, setScrolled] = useState(false)
  // Every section can fold away. All start open except Non-Technical, which
  // lives inside Experience and waits for its own heading to be pressed.
  const [folds, setFolds] = useState<Record<string, boolean>>({})
  const isOpen = (id: string) => folds[id] ?? id !== "rs-other-work"
  const fold = (id: string) => ({
    id,
    open: isOpen(id),
    onToggle: () => setFolds((all) => ({ ...all, [id]: !(all[id] ?? id !== "rs-other-work") })),
  })
  useEffect(() => {
    const open = (event: Event) => {
      const id = (event as CustomEvent<string>).detail
      setFolds((all) => ({ ...all, [id]: true }))
    }
    window.addEventListener(OPEN_SECTION, open)
    return () => window.removeEventListener(OPEN_SECTION, open)
  }, [])
  useEffect(() => {
    const check = () => setScrolled(window.scrollY > 24)
    check()
    window.addEventListener("scroll", check, { passive: true })
    return () => window.removeEventListener("scroll", check)
  }, [])
  const current = c.experience.filter((item) => /present/i.test(item.dates))

  return (
    <div className="rs-page">
      <QuickviewBackdrop />
      {/* Text softens as it scrolls under the window's top and bottom edges. */}
      <div className="rs-edge rs-edge-top" data-on={scrolled} aria-hidden="true">
        <i />
        <i />
        <i />
        <i />
      </div>
      <div className="rs-edge rs-edge-bottom" aria-hidden="true">
        <i />
        <i />
        <i />
        <i />
      </div>
      <QuickviewScroll />
      <header className="rs-top rs-quickbar">
        <a className="rs-brand" href="/" aria-label="Leo Li, home">
          <Logo />
        </a>
        <nav aria-label="Main">
          <ResumeLink href={c.contacts.find((x) => x.id === "resume")?.href ?? "/Leo_Li_Resume.pdf"} />
          <ShortcutKeys />
          <ThemeToggle />
          <ClickSounds />
          <VisitorCount />
        </nav>
      </header>

      <main className="rs-main">
        <div className="rs-intro">
          <NameScramble />
        </div>
        <p className="rs-lead">
          <PreviewLink className="rs-hl rs-hl-link" style={tint(UW_GOLD)} href={c.education.programUrl} preview={c.education.programPreview}>
            Computer Engineering
          </PreviewLink>{" "}
          @{" "}
          <Org
            item={{
              organization: "Waterloo",
              logo: c.education.logo,
              url: c.education.programUrl,
              accent: UW_GOLD,
              preview: c.education.programPreview,
            }}
          />
        </p>

        <section aria-labelledby="rs-now">
          <Fold {...fold("rs-now")} label="Currently">
            <ul className="rs-now">
              {current.map((item) => (
                <li key={item.id} style={tint(item.accent)}>
                  <a
                    href={`#rs-exp-${item.id}`}
                    onClick={(event) => {
                      event.preventDefault()
                      jumpToEntry(`rs-exp-${item.id}`)
                    }}
                  >
                    <Mark logo={item.logo} />
                    <strong>{item.organization}</strong>
                    <span>{item.brief}</span>
                  </a>
                </li>
              ))}
            </ul>
          </Fold>
        </section>

        <section aria-labelledby="rs-experience">
          <Fold {...fold("rs-experience")} label="Experience">
            <ol className="rs-entries">
              {c.experience.map((item) => (
                <Entry
                  key={item.id}
                  id={`rs-exp-${item.id}`}
                  accent={item.accent}
                  node={<Mark logo={item.logo} />}
                  title={item.role}
                  details={(item.points.length ? item.points : [item.summary])
                    .filter(filled)
                    .map((point) => (
                      <p key={point}>
                        <Rich text={point} accent={item.accent} />
                      </p>
                    ))}
                >
                  <div className="rs-entry-meta">
                    <Org item={{ ...item, logo: undefined }} />
                    <span className="rs-date">{item.dates}</span>
                  </div>
                </Entry>
              ))}
            </ol>
            <div className="rs-sub" role="group" aria-labelledby="rs-other-work">
              <Fold {...fold("rs-other-work")} label="Non-Technical Experience" sub>
                <ul className="rs-dash">
                  {c.nonTechnical.map((item) => (
                    <li key={item.id} className="rs-dated" style={tint(item.accent)}>
                      <span>
                        {item.role} @ <Org item={item} />
                      </span>
                      <span className="rs-date">{item.dates}</span>
                    </li>
                  ))}
                </ul>
              </Fold>
            </div>
          </Fold>
        </section>

        <section aria-labelledby="rs-projects">
          <Fold {...fold("rs-projects")} label="Projects">
            <ol className="rs-entries">
              {c.projects.map((item) => (
                <Entry
                  key={item.id}
                  id={`rs-project-${item.id}`}
                  accent={item.accent}
                  node={
                    <Mark>
                      <ContactIcon id="github" />
                    </Mark>
                  }
                  title={
                    <>
                      {item.repoUrl ? (
                        <PreviewLink className="rs-title" href={item.repoUrl} preview={item.preview}>
                          {item.title}
                        </PreviewLink>
                      ) : (
                        item.title
                      )}
                      {item.event && <span className="rs-event">Built @ {item.event}</span>}
                      {item.demo === "ascii" && (
                        <button type="button" className="rs-try" onClick={openAsciiMirror}>
                          Try it live on your camera →
                        </button>
                      )}
                    </>
                  }
                  details={
                    <>
                      {(item.points?.length ? item.points : [item.summary]).map((point) => (
                        <p key={point}>
                          <Rich text={point} accent={item.accent} />
                        </p>
                      ))}
                      {item.preview && <ProjectDemo id={item.id} preview={item.preview} label={item.mediaLabel} />}
                    </>
                  }
                >
                  <p className="rs-brief">{item.brief}</p>
                  <Tags items={item.technologies} label="Built with" />
                </Entry>
              ))}
            </ol>
          </Fold>
        </section>

        <section aria-labelledby="rs-education">
          <Fold {...fold("rs-education")} label="Education">
            <div className="rs-school" style={tint(UW_GOLD)}>
              <div className="rs-entry-head">
                <Mark logo={c.education.logo} />
                <h3>{c.education.degree}</h3>
                <div className="rs-entry-meta">
                  <Org
                    item={{
                      organization: c.education.school,
                      url: "https://uwaterloo.ca/",
                      accent: UW_GOLD,
                    }}
                  />
                  <span className="rs-date">{c.education.dates}</span>
                </div>
                <Tags items={c.education.coursework} label="Coursework" />
              </div>
            </div>
          </Fold>
        </section>

        <section aria-labelledby="rs-contact">
          <Fold {...fold("rs-contact")} label="Contact">
            <p className="rs-links">
              {contacts.map((item) => (
                <a
                  key={item.id}
                  style={tint(CONTACT_COLOURS[item.id])}
                  href={item.href}
                  {...(item.id === "email" ? {} : { target: "_blank", rel: "noreferrer" })}
                >
                  <ContactIcon id={item.id} />
                  {item.label}
                </a>
              ))}
            </p>
          </Fold>
        </section>
      </main>

      <footer className="rs-foot">
        <span>© {new Date().getFullYear()} Leo Li</span>
        <a href="/film">Watch the film →</a>
      </footer>
      <Cursor />
    </div>
  )
}
