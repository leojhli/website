import { Decrypt } from "./TextFx"
import { openAsciiMirror } from "../state/commands"
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react"
import { getContent, type Experience, type Project } from "../content/data"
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
import { startSmoothScroll } from "../effects/smoothScroll"
import { OPEN_SECTION } from "../state/sections"
import { PAGES, type Page } from "../state/pages"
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

/**
 * One experience or project. Its heading row opens and closes the bullets
 * (and any demo) below it; links in the row still just open.
 */
function Entry({ id, label, accent, title, meta, children }: { id: string; label: string; accent?: string; title: ReactNode; meta: ReactNode; children: ReactNode }) {
  const [open, setOpen] = useState(true)
  const body = useFold(open)
  // A jump from the side index opens the entry it lands on.
  useEffect(() => {
    const show = (event: Event) => {
      if ((event as CustomEvent<string>).detail === id) setOpen(true)
    }
    window.addEventListener(OPEN_SECTION, show)
    return () => window.removeEventListener(OPEN_SECTION, show)
  }, [id])
  const toggle = () => setOpen((o) => !o)
  return (
    <li id={id} data-label={label} style={tint(accent)} data-open={open}>
      <div
        className="rs-entry-head rs-entry-fold"
        onClick={(event) => {
          if (!(event.target as HTMLElement).closest("a, button")) toggle()
        }}
      >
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
        {meta}
      </div>
      <div ref={body} id={`${id}-body`} className="rs-fold-body" data-open={open} inert={!open}>
        <div className="rs-fold-inner">{children}</div>
      </div>
    </li>
  )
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

/** A project's name, linked to its source, with where it was built. */
function ProjectTitle({ item }: { item: Project }) {
  return (
    <>
      {item.repoUrl ? (
        <PreviewLink className="rs-org" style={tint(item.accent)} href={item.repoUrl} preview={item.preview}>
          <ContactIcon id="github" />
          {item.title}
        </PreviewLink>
      ) : (
        item.title
      )}
      {item.event && <span className="rs-event">Built @ {item.event}</span>}
    </>
  )
}

const ContactLinks = () => (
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
)

/** Who Leo is, what they do and what they've built, in one screen: a line or
 *  two each, with the details a click away. */
function Home() {
  return (
    <>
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
      <ContactLinks />

      <section aria-labelledby="rs-experience">
        <HomeHeading id="rs-experience" label="Experience" href="/experience" />
        <ul className="rs-home">
          {c.experience.map((item) => (
            <li key={item.id} style={tint(item.accent)}>
              <span className="rs-home-title">
                {item.role} @ <Org item={item} />
              </span>
              <span className="rs-date">{item.dates}</span>
              <span className="rs-home-brief">{item.brief}</span>
            </li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="rs-projects">
        <HomeHeading id="rs-projects" label="Projects" href="/projects" />
        <ul className="rs-home rs-home-projects">
          {c.projects.map((item) => (
            <li key={item.id} style={tint(item.accent)}>
              <span className="rs-home-title">
                <ProjectTitle item={item} />
              </span>
              <span className="rs-home-brief">{item.brief}</span>
            </li>
          ))}
        </ul>
      </section>
    </>
  )
}

const HomeHeading = ({ id, label, href }: { id: string; label: string; href: string }) => (
  <div className="rs-home-head">
    <h2 id={id}>{label}</h2>
    <a href={href} aria-label={`${label} in detail`}>
      Details →
    </a>
  </div>
)

type FoldProps = (id: string) => { id: string; open: boolean; onToggle: () => void }

function ExperiencePage({ fold }: { fold: FoldProps }) {
  return (
    <>
      <h1>Experience</h1>
      <section aria-labelledby="rs-experience">
        <Fold {...fold("rs-experience")} label="Technical">
          <ol className="rs-entries">
            {c.experience.map((item) => (
              <Entry
                key={item.id}
                id={`rs-exp-${item.id}`}
                label={item.organization}
                accent={item.accent}
                title={
                  <>
                    {item.role} @ <Org item={item} />
                  </>
                }
                meta={<span className="rs-date">{item.dates}</span>}
              >
                {(item.points.length ? item.points : [item.summary])
                  .filter(filled)
                  .map((point) => (
                    <p key={point}>
                      <Rich text={point} accent={item.accent} />
                    </p>
                  ))}
              </Entry>
            ))}
          </ol>
          <div className="rs-sub" role="group" aria-labelledby="rs-other-work">
            <Fold {...fold("rs-other-work")} label="Non-Technical" sub>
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

      <section aria-labelledby="rs-education">
        <Fold {...fold("rs-education")} label="Education">
          <div className="rs-entry-head">
            <h3>
              <Org
                item={{
                  organization: c.education.school,
                  logo: c.education.logo,
                  url: "https://uwaterloo.ca/",
                  accent: UW_GOLD,
                }}
              />
            </h3>
            <span className="rs-date">{c.education.dates}</span>
          </div>
          <p>{c.education.degree}</p>
          <p className="rs-muted">
            Coursework: {c.education.coursework.join(", ")}
          </p>
        </Fold>
      </section>
    </>
  )
}

function ProjectsPage() {
  return (
    <>
      <h1>Projects</h1>
      <section aria-label="Projects">
        <ol className="rs-entries">
          {c.projects.map((item) => (
            <Entry
              key={item.id}
              id={`rs-project-${item.id}`}
              label={item.title}
              accent={item.accent}
              title={
                <>
                  <ProjectTitle item={item} />
                  {item.demo === "ascii" && (
                    <button type="button" className="rs-try" onClick={openAsciiMirror}>
                      Try it live on your camera →
                    </button>
                  )}
                </>
              }
              meta={<span className="rs-date rs-tech">{item.technologies.join(" · ")}</span>}
            >
              {(item.points?.length ? item.points : [item.summary]).map((point) => (
                <p key={point}>
                  <Rich text={point} accent={item.accent} />
                </p>
              ))}
              {item.preview && <ProjectDemo id={item.id} preview={item.preview} label={item.mediaLabel} />}
            </Entry>
          ))}
        </ol>
      </section>
    </>
  )
}

/** Quickview: a home page that says it all in one screen, and a page each for
 *  the details of Experience and Projects. No film, no waiting. */
export default function ResumePage({ page = "quick" }: { page?: Page }) {
  useEffect(() => {
    const here = PAGES.find((item) => item.page === page)!
    document.title =
      page === "quick"
        ? `${c.profile.displayName} — ${c.profile.chineseName}`
        : `${here.label} — ${c.profile.displayName}`
    const canonical = document.querySelector('link[rel="canonical"]')
    const point = (path: string) => canonical?.setAttribute("href", new URL(path, "https://www.leoli.dev").href)
    point(here.path)
    return () => point("/")
  }, [page])
  useEffect(() => startSmoothScroll(), [])
  // The top edge only blurs once there is text scrolling under it.
  const [scrolled, setScrolled] = useState(false)
  // On the detail pages every section can fold away. All start open except
  // Non-Technical, which lives inside Experience and waits to be pressed.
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

  return (
    <div className="rs-page" data-page={page}>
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
      <QuickviewScroll key={`index-${page}`} page={page} />
      <header className="rs-top rs-quickbar">
        <a className="rs-brand" href="/" aria-label="Leo Li, home">
          <Logo />
        </a>
        <nav className="rs-pages" aria-label="Pages">
          {PAGES.map((item) => (
            <a key={item.page} href={item.path} aria-current={item.page === page ? "page" : undefined}>
              {item.label}
            </a>
          ))}
        </nav>
        <nav aria-label="Tools">
          <ResumeLink href={c.contacts.find((x) => x.id === "resume")?.href ?? "/Leo_Li_Resume.pdf"} />
          <ShortcutKeys />
          <ThemeToggle />
          <ClickSounds />
          <VisitorCount />
        </nav>
      </header>

      <main key={page} className="rs-main">
        {page === "quick" ? <Home /> : page === "experience" ? <ExperiencePage fold={fold} /> : <ProjectsPage />}
        {page !== "quick" && (
          <section aria-labelledby="rs-contact">
            <Fold {...fold("rs-contact")} label="Contact">
              <ContactLinks />
            </Fold>
          </section>
        )}
      </main>

      <footer className="rs-foot">
        <span>© {new Date().getFullYear()} Leo Li</span>
        <a href="/film">Watch the film →</a>
      </footer>
      <Cursor />
    </div>
  )
}
