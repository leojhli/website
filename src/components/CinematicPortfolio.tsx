import {
  type CSSProperties,
  Component,
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react"
import { getContent, type Project } from "../content/data"
import { usePrefs } from "../state/preferences"
import Logo from "./Logo"
import AsciiPreview from "./AsciiPreview"
import ShortcutKeys from "./ShortcutKeys"
import VisitorCount from "./VisitorCount"
import { openAsciiMirror } from "../state/commands"
import ContactIcon from "./ContactIcon"
import Rich from "./Rich"
import { createCloisterAudio, type CloisterAudio } from "../effects/cloisterAudio"
import type { SceneSound } from "../effects/cloisterFoley"
import "../cinematic.css"

export type CinematicPhase = "loading" | "playing" | "paused" | "reading" | "aerial" | "fallback"

export type { SceneSound }

export type CloisterSceneProps = {
  phase: CinematicPhase
  segment: number
  revision: number
  onReady: () => void
  onProgress?: (fraction: number) => void
  onSound?: (event: SceneSound) => void
  /** Eagle Vision: hold V, or the switch in the footer. */
  vision?: boolean
  onComplete: (segment: number) => void
  onFailure: (message: string) => void
}
const CloisterView = lazy(() => import("../three/CloisterView"))

const chapters = [
  { id: "experience", title: "Experience" },
  { id: "projects", title: "Projects" },
  { id: "contact", title: "Contact" },
] as const
const LAST = chapters.length - 1
/** The segment after the last chapter: wall jump, Leap of Faith, aerial view. */
const FINALE = chapters.length

const c = getContent()
const isFilled = (value: string | undefined) =>
  !!value?.trim() && !value.trim().startsWith("[")
// Each role and project keeps the colour it has in Quickview.
const accentOf = (item: { accent?: string }) => ({ "--accent": item.accent ?? "#dededa" }) as CSSProperties
const experiences = c.experience.filter((item) => isFilled(item.role))
const projects: Project[] = c.projects.filter((item) => isFilled(item.title))
const contacts = c.contacts.flatMap(({ id, label, href }) =>
  href ? [{ id, label, href }] : [],
)
const indexFromHash = () =>
  chapters.findIndex((chapter) => `#${chapter.id}` === window.location.hash)

class SceneBoundary extends Component<{
  children: ReactNode
  onFailure: (message: string) => void
}, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError() {
    return { failed: true }
  }
  componentDidCatch(error: Error) {
    this.props.onFailure(error.message)
  }
  render() {
    return this.state.failed ? null : this.props.children
  }
}

export default function CinematicPortfolio() {
  const { mode, setMode } = usePrefs()
  // Arrival shows the loading screen; one click enters and starts the film
  // with sound. A chapter link skips straight to reading.
  const [skipMotion, setSkipMotion] = useState(false)
  const [story, setStory] = useState<{
    phase: CinematicPhase
    segment: number
    revision: number
  }>(() => {
    const chapter = typeof window === "undefined" ? -1 : indexFromHash()
    return {
      phase: chapter >= 0 || skipMotion ? "reading" : "loading",
      segment: Math.max(chapter, 0),
      revision: 0,
    }
  })
  const [ready, setReady] = useState(false)
  const [progress, setProgress] = useState(0)
  const [entered, setEntered] = useState(story.phase !== "loading")
  const enteredRef = useRef(entered)
  const [sound, setSound] = useState(() => {
    try {
      return localStorage.getItem("pf.sound") !== "off"
    } catch {
      return true
    }
  })
  const audio = useRef<CloisterAudio | null>(null)
  // Eagle Vision: hold V, or latch it with the footer switch.
  const [visionHeld, setVisionHeld] = useState(false)
  const [visionLatched, setVisionLatched] = useState(false)
  const vision = visionHeld || visionLatched
  const [failed, setFailed] = useState(false)
  const [credits, setCredits] = useState(false)
  const hasPlayed = useRef(false)
  const readingHeading = useRef<Array<HTMLHeadingElement | null>>([])
  const panel = useRef<HTMLDivElement>(null)
  const pause = useRef<HTMLButtonElement>(null)
  const creditsTrigger = useRef<HTMLButtonElement>(null)
  const creditsClose = useRef<HTMLButtonElement>(null)
  const previousPhase = useRef(story.phase)
  const reading = story.phase === "reading" || story.phase === "fallback"
  const chapter = chapters[Math.min(story.segment, LAST)]

  useEffect(() => {
    document.title = `${c.profile.displayName} — The film`
    // The cloister is a fixed art direction, including for returning ASCII visitors.
    if (mode !== "dynamic") setMode("dynamic")
  }, [mode, setMode])

  useEffect(() => {
    const preference = window.matchMedia?.("(prefers-reduced-motion: reduce)")
    if (!preference) return
    const update = () => {
      setSkipMotion(preference.matches)
      if (preference.matches)
        setStory((s) =>
          s.phase === "playing" || s.phase === "loading" || s.phase === "paused"
            ? { ...s, phase: s.segment === FINALE ? "aerial" : "reading" }
            : s,
        )
    }
    preference.addEventListener("change", update)
    return () => preference.removeEventListener("change", update)
  }, [])

  useEffect(() => {
    if (!credits) return
    creditsClose.current?.focus({ preventScroll: true })
    const dismiss = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return
      setCredits(false)
      creditsTrigger.current?.focus({ preventScroll: true })
    }
    window.addEventListener("keydown", dismiss)
    return () => window.removeEventListener("keydown", dismiss)
  }, [credits])

  useEffect(() => {
    const navigate = () => {
      const index = indexFromHash()
      if (index >= 0)
        setStory((s) => ({
          ...s,
          segment: index,
          phase: failed ? "fallback" : "reading",
          revision: s.revision + 1,
        }))
    }
    window.addEventListener("hashchange", navigate)
    window.addEventListener("popstate", navigate)
    return () => {
      window.removeEventListener("hashchange", navigate)
      window.removeEventListener("popstate", navigate)
    }
  }, [failed])

  useEffect(() => {
    const engine = createCloisterAudio(c.profile.music)
    audio.current = engine
    if (import.meta.env.DEV)
      (window as { __cloisterAudio?: CloisterAudio }).__cloisterAudio = engine
    // Browsers allow sound only after a click or key press.
    const unlock = () => engine.unlock()
    // The scene stops requesting frames in a hidden tab. Let the next
    // frame cue the action again when the visitor returns.
    const visibility = () => engine.setReading(document.hidden || previousPhase.current !== "playing")
    window.addEventListener("pointerdown", unlock, true)
    window.addEventListener("keydown", unlock, true)
    document.addEventListener("visibilitychange", visibility)
    return () => {
      window.removeEventListener("pointerdown", unlock, true)
      window.removeEventListener("keydown", unlock, true)
      document.removeEventListener("visibilitychange", visibility)
      audio.current = null
      engine.dispose()
    }
  }, [])

  useEffect(() => {
    const typing = (target: EventTarget | null) =>
      target instanceof HTMLElement &&
      (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName))
    const down = (event: KeyboardEvent) => {
      if (event.key.toLowerCase() !== "v" || event.repeat || event.metaKey || event.ctrlKey || event.altKey || typing(event.target))
        return
      setVisionHeld(true)
    }
    const up = (event: KeyboardEvent) => {
      if (event.key.toLowerCase() === "v") setVisionHeld(false)
    }
    const release = () => setVisionHeld(false)
    window.addEventListener("keydown", down)
    window.addEventListener("keyup", up)
    window.addEventListener("blur", release)
    return () => {
      window.removeEventListener("keydown", down)
      window.removeEventListener("keyup", up)
      window.removeEventListener("blur", release)
    }
  }, [])

  useEffect(() => {
    audio.current?.setVision(vision)
  }, [vision])

  useEffect(() => {
    audio.current?.setEnabled(sound)
    try {
      localStorage.setItem("pf.sound", sound ? "on" : "off")
    } catch {
      // Private browsing: the choice lasts for this visit only.
    }
  }, [sound])

  useEffect(() => {
    const was = previousPhase.current
    audio.current?.setReading(document.hidden || story.phase !== "playing")
    if (was !== story.phase && was !== "loading" && story.phase !== "loading") {
      if (story.phase === "playing") audio.current?.cue("go")
      else if (was === "playing") audio.current?.cue("stop")
    }
    if (story.phase === "playing") hasPlayed.current = true
    if (reading) {
      panel.current?.scrollTo({ top: 0, behavior: "instant" })
      readingHeading.current[story.segment]?.focus({ preventScroll: true })
    } else if (
      story.phase === "playing" &&
      previousPhase.current !== "loading"
    ) {
      pause.current?.focus({ preventScroll: true })
    }
    previousPhase.current = story.phase
  }, [reading, story.phase, story.segment, story.revision])

  const visit = (index: number) => {
    const hash = `#${chapters[index].id}`
    if (window.location.hash !== hash) window.history.pushState(null, "", hash)
    setCredits(false)
    setStory((s) => ({
      ...s,
      phase: failed ? "fallback" : "reading",
      segment: index,
      revision: s.revision + 1,
    }))
  }

  const next = () => {
    if (failed || !ready) {
      visit((story.segment + 1) % chapters.length)
      return
    }
    if (skipMotion && story.segment < LAST) {
      visit(story.segment + 1)
      return
    }
    setStory((s) => ({
      ...s,
      segment: Math.min(s.segment + 1, FINALE),
      phase: skipMotion ? "aerial" : "playing",
    }))
    window.history.replaceState(
      null,
      "",
      window.location.pathname + window.location.search,
    )
  }

  const enter = () => {
    enteredRef.current = true
    setEntered(true)
    setStory((s) =>
      s.phase === "loading" && ready ? { ...s, phase: "playing" } : s,
    )
  }

  const replay = () => {
    enteredRef.current = true
    setEntered(true)
    setSkipMotion(false)
    setCredits(false)
    setStory((s) => ({
      ...s,
      phase: ready ? "playing" : "loading",
      segment: 0,
      revision: s.revision + 1,
    }))
    window.history.replaceState(
      null,
      "",
      window.location.pathname + window.location.search,
    )
  }

  const complete = useCallback(
    (segment: number) => {
      setStory((s) =>
        s.phase === "playing" &&
        s.segment === segment &&
        s.revision === story.revision
          ? { ...s, phase: segment === FINALE ? "aerial" : "reading" }
          : s,
      )
    },
    [story.revision],
  )

  const sceneReady = useCallback(() => {
    setReady(true)
    setStory((s) =>
      s.phase === "loading" && enteredRef.current
        ? { ...s, phase: "playing" }
        : s,
    )
  }, [])

  const sceneSound = useCallback((event: SceneSound) => {
    audio.current?.scene(event)
  }, [])

  const sceneProgress = useCallback((fraction: number) => {
    setProgress((value) => Math.max(value, Math.round(fraction * 100) / 100))
  }, [])

  const sceneFailed = useCallback(() => {
    setFailed(true)
    setStory((s) => ({
      ...s,
      segment: Math.min(s.segment, LAST),
      phase: "fallback",
    }))
  }, [])

  const skip = () => {
    if (story.segment === FINALE) setStory((s) => ({ ...s, phase: "aerial" }))
    else visit(story.segment)
  }

  return (
    <div
      className="cine-portfolio"
      data-chapter={reading ? chapter.id : undefined}
      data-phase={story.phase}
      data-reading={reading}
      data-vision={vision}
      onClick={(event) => {
        // A drag to select text, media controls and links keep their usual behaviour.
        if (
          reading && !credits && !event.defaultPrevented &&
          window.getSelection()?.isCollapsed !== false &&
          !(event.target as Element).closest(
            "a, button, summary, input, textarea, select, video, audio, aside, [role=button]",
          )
        ) next()
      }}
    >
      <a
        className="cine-skip"
        href="#experience"
        onClick={(event) => {
          event.preventDefault()
          visit(0)
        }}
      >
        Skip to portfolio content
      </a>
      <div className="cine-world">
        {failed ? (
          <img
            className="cine-still"
            src="/models/cloister/cloister-still.webp"
            width="1400"
            height="1040"
            alt="Aerial drawing of the cloister at Santes Creus, with Gothic arcades around a garden."
          />
        ) : (
          <SceneBoundary onFailure={sceneFailed}>
            <Suspense fallback={null}>
              <CloisterView
                {...story}
                onReady={sceneReady}
                onProgress={sceneProgress}
                onSound={sceneSound}
                vision={vision}
                onComplete={complete}
                onFailure={sceneFailed}
              />
            </Suspense>
          </SceneBoundary>
        )}
      </div>
      <div className="cine-letterbox" aria-hidden="true" />
      <div className="cine-vignette" aria-hidden="true" />
      <header className="cine-header">
        <a
          href="#intro"
          className="cine-brand"
          aria-label="Leo Li, replay the introduction"
          onClick={(event) => {
            event.preventDefault()
            if (!failed) replay()
            else visit(0)
          }}
        >
          <Logo />
          <span>
            LEO LI <small>{c.profile.chineseName}</small>
          </span>
        </a>
        <nav className="cine-chapters" aria-label="Portfolio chapters">
          {chapters.map((item, index) => (
            <a
              key={item.id}
              href={`#${item.id}`}
              aria-current={
                reading && story.segment === index ? "page" : undefined
              }
              onClick={(event) => {
                event.preventDefault()
                visit(index)
              }}
            >
              {item.title}
            </a>
          ))}
        </nav>
        <a className="cine-mode-link" href="/">
          Exit film
        </a>
        <ShortcutKeys />
        <button
          type="button"
          className="cine-sound"
          aria-pressed={sound}
          aria-label={sound ? "Turn music and sound off" : "Turn music and sound on"}
          title={sound ? "Sound on" : "Sound off"}
          onClick={() => setSound((value) => !value)}
        >
          <span className="cine-sound-bars" aria-hidden="true">
            <i />
            <i />
            <i />
            <i />
          </span>
          <span className="cine-sound-label">{sound ? "Sound on" : "Sound off"}</span>
        </button>
        <VisitorCount className="rs-visits cine-visits" />
      </header>
      <div
        className="cine-gate"
        data-open={story.phase !== "loading" || failed}
      >
        {story.phase === "loading" && !failed && (
          <div className="cine-loading">
            <span className="cine-loading-mark">
              <Logo write pace={1.15} />
            </span>
            <p className="cine-loading-name">
              Leo Li <span lang="zh">{c.profile.chineseName}</span>
            </p>
            <div
              className="cine-progress"
              role="progressbar"
              aria-label="Loading the cloister"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={ready ? 100 : Math.min(99, Math.round(progress * 100))}
            >
              <span
                style={{
                  transform: `scaleX(${ready ? 1 : Math.min(.99, progress)})`,
                }}
              />
            </div>
            <p className="cine-loading-status" role="status">
              {ready
                ? "The cloister is ready"
                : `Entering the cloister ${String(Math.min(99, Math.round(progress * 100))).padStart(2, "0")}%`}
            </p>
            {ready && !entered ? (
              <button
                type="button"
                className="cine-enter"
                autoFocus
                onClick={enter}
              >
                Click to enter
                <span aria-hidden="true">→</span>
              </button>
            ) : (
              <span className="cine-enter-space" aria-hidden="true" />
            )}
            <button
              type="button"
              className="cine-text-button"
              onClick={() => visit(0)}
            >
              Read the portfolio now ↗
            </button>
          </div>
        )}
      </div>
      {!reading && story.phase !== "aerial" && (
        <div className="cine-introduction" aria-hidden={story.segment > 0}>
          {story.segment === 0 && (
            <>
              <p className="cine-kicker">
                Computer Engineering @ Waterloo
              </p>
              <h1>
                Leo Li<span>.</span>
              </h1>
            </>
          )}
        </div>
      )}
      <main
        className="cine-reading"
        ref={panel}
        hidden={!reading}
        aria-label="Portfolio content"
      >
        {failed && (
          <p className="cine-fallback-note" role="status">
            The film couldn’t load. You can still read every chapter.
          </p>
        )}
        {chapters.map((item, index) => (
          <section
            key={item.id}
            id={item.id}
            hidden={!reading || story.segment !== index}
            aria-labelledby={`cine-${item.id}-heading`}
          >
            <p className="cine-chapter-number" aria-hidden="true">
              {String(index + 1).padStart(2, "0")} <span>/ {String(chapters.length).padStart(2, "0")}</span>
            </p>
            <h2
              id={`cine-${item.id}-heading`}
              tabIndex={-1}
              ref={(node) => {
                readingHeading.current[index] = node
              }}
            >
              {item.title}
            </h2>
            {index === 0 && (
              <>
                <p className="cine-lead">{c.profile.headline}</p>
                {experiences.length > 0 ? (
                  <ol className="cine-entry-list cine-roles">
                    {experiences.map((item) => (
                      <li key={item.id} style={accentOf(item)}>
                        {item.logo ? (
                          <img
                            className="cine-role-logo"
                            src={item.logo}
                            alt=""
                            width="40"
                            height="40"
                            loading="lazy"
                          />
                        ) : (
                          <span className="cine-role-logo" aria-hidden="true" />
                        )}
                        <div>
                          <h3>
                            {item.role}{" "}
                            <span className="cine-role-at">
                              @{" "}
                              {item.url ? (
                                <a href={item.url} target="_blank" rel="noreferrer">
                                  {item.organization}
                                </a>
                              ) : (
                                item.organization
                              )}
                            </span>
                          </h3>
                          <p className="cine-entry-meta">{item.dates}</p>
                          <p><Rich text={item.summary} accent={item.accent} /></p>
                        </div>
                      </li>
                    ))}
                  </ol>
                ) : null}
                {c.nonTechnical.length > 0 && (
                  <>
                    <h3 className="cine-subhead">Outside tech</h3>
                    <ul className="cine-entry-list cine-roles-plain">
                      {c.nonTechnical.map((item) => (
                        <li key={item.id}>
                          {item.logo ? (
                            <img
                              className="cine-role-logo"
                              src={item.logo}
                              alt=""
                              width="40"
                              height="40"
                              loading="lazy"
                            />
                          ) : (
                            <span className="cine-role-logo" aria-hidden="true" />
                          )}
                          <p>
                            {item.role}{" "}
                            <span className="cine-role-at">
                              @{" "}
                              {item.url ? (
                                <a href={item.url} target="_blank" rel="noreferrer">
                                  {item.organization}
                                </a>
                              ) : (
                                item.organization
                              )}
                            </span>
                            {item.dates && <span className="cine-role-dates">{item.dates}</span>}
                          </p>
                        </li>
                      ))}
                    </ul>
                  </>
                )}
              </>
            )}
            {index === 1 && (
              <>
                <ol className="cine-entry-list cine-project-list">
                  {projects.map((item) => (
                    <li key={item.id} style={accentOf(item)}>
                      <h3>
                        {item.title}
                        {item.event && <span className="cine-project-event">Built @ {item.event}</span>}
                        {item.demo === "ascii" && (
                          <button type="button" className="cine-try" onClick={openAsciiMirror}>
                            Try it live on your camera →
                          </button>
                        )}
                      </h3>
                      <p className="cine-project-brief">{item.brief}</p>
                      {isFilled(item.summary) && <p><Rich text={item.summary} accent={item.accent} /></p>}
                      {item.image && (
                        <img src={item.image} alt="" loading="lazy" />
                      )}
                      {/* Clips play only while this chapter is open. */}
                      {item.video &&
                        reading &&
                        story.segment === 1 &&
                        (item.demo === "ascii" ? (
                          <AsciiPreview src={item.video} />
                        ) : (
                          <video
                            className="cine-project-video"
                            src={item.video}
                            poster={item.poster}
                            aria-label={item.mediaLabel}
                            muted
                            loop
                            playsInline
                            autoPlay
                            preload="metadata"
                          />
                        ))}
                      {item.technologies.filter(isFilled).length > 0 && (
                        <p className="cine-project-tech">
                          {item.technologies.filter(isFilled).join(" / ")}
                        </p>
                      )}
                      <div className="cine-project-links">
                        {item.repoUrl && (
                          <a
                            href={item.repoUrl}
                            target="_blank"
                            rel="noreferrer"
                          >
                            View source ↗
                          </a>
                        )}
                        {item.liveUrl && (
                          <a
                            href={item.liveUrl}
                            target="_blank"
                            rel="noreferrer"
                          >
                            Visit project ↗
                          </a>
                        )}
                      </div>
                    </li>
                  ))}
                </ol>
              </>
            )}
            {index === 2 && <FilmContacts />}
          </section>
        ))}
      </main>
      {story.phase === "aerial" && (
        <div className="cine-aerial-caption">
          <h2>Santes Creus</h2>
          <p>Drag to orbit. Scroll or pinch to zoom.</p>
          <button
            type="button"
            className="cine-text-button"
            onClick={() =>
              setStory((s) => ({ ...s, revision: s.revision + 1 }))
            }
          >
            Reset view ↺
          </button>
        </div>
      )}
      <footer className="cine-footer">
        {reading && (
          <button type="button" className="cine-continue" onClick={next}>
            <span>Click anywhere to continue</span>
            <span className="cine-continue-arrow" aria-hidden="true">
              →
            </span>
          </button>
        )}
        {(story.phase === "playing" || story.phase === "paused") && (
          <div className="cine-sequence-label" role="status">
            {story.segment === FINALE ? "The jump" : chapter.title}
            {story.phase === "paused" && " / Paused"}
          </div>
        )}
        <div className="cine-film-controls">
          {(story.phase === "playing" || story.phase === "paused") && (
            <>
              <button
                ref={pause}
                type="button"
                onClick={() =>
                  setStory((s) => ({
                    ...s,
                    phase: s.phase === "playing" ? "paused" : "playing",
                  }))
                }
              >
                {story.phase === "paused" ? "Resume" : "Pause"}
              </button>
              <button type="button" onClick={skip}>
                Skip scene ↗
              </button>
            </>
          )}
          {!failed && (
            <button type="button" onClick={replay}>
              {hasPlayed.current || story.phase === "playing" || story.phase === "paused" ? "Replay film ↺" : "Play film"}
            </button>
          )}
          {!failed && (
            <button
              type="button"
              className="cine-vision-switch"
              aria-pressed={vision}
              title="Eagle Vision (hold V)"
              onClick={() => setVisionLatched((value) => !value)}
            >
              <span aria-hidden="true" className="cine-vision-eye" />
              Eagle Vision
              <kbd aria-hidden="true">V</kbd>
            </button>
          )}
          <button
            ref={creditsTrigger}
            type="button"
            aria-expanded={credits}
            aria-controls="cine-credits"
            onClick={() => setCredits((value) => !value)}
          >
            Credits
          </button>
        </div>
      </footer>
      {credits && (
        <aside
          id="cine-credits"
          className="cine-credits"
          aria-label="Model credits"
        >
          <button
            ref={creditsClose}
            type="button"
            className="cine-credits-close"
            aria-label="Close credits"
            onClick={() => {
              setCredits(false)
              creditsTrigger.current?.focus({ preventScroll: true })
            }}
          >
            ×
          </button>
          <p className="cine-kicker">The film</p>
          <p>Inspired by Assassin’s Creed.</p>
          <p className="cine-kicker">The architecture</p>
          <p>
            <a
              href="https://sketchfab.com/3d-models/claustre-del-reial-monestir-de-santes-creus-66787ebf720f4687aa11a51d6e883de7"
              target="_blank"
              rel="noreferrer"
            >
              Claustre del Reial Monestir de Santes Creus ↗
            </a>
          </p>
          <p>
            Rubén González Candial / Giravolt.
            <br />
            Adapted for this portfolio.{" "}
            <a
              href="https://creativecommons.org/licenses/by/4.0/"
              target="_blank"
              rel="noreferrer"
            >
              CC BY 4.0
            </a>
            .
          </p>
          <p className="cine-kicker">The runner</p>
          <p>
            <a
              href="https://sketchfab.com/3d-models/assassins-creed-altair-blend-1c9466cd5283403dace6991565b4a2cc"
              target="_blank"
              rel="noreferrer"
            >
              Altaïr by Nexus321 ↗
            </a>
            <br />
            CC BY 4.0. Rigged and outlined for this film.
          </p>
          <p className="cine-kicker">The movement</p>
          <p>
            Running, vault and jump animations by Quaternius.
          </p>
          <a
            className="cine-text-button"
            href="/models/cloister/credits.html"
            target="_blank"
            rel="noreferrer"
          >
            All credits & modifications ↗
          </a>
        </aside>
      )}
    </div>
  )
}

function FilmContacts() {
  const [status, setStatus] = useState("")
  useEffect(() => {
    if (!status) return
    const timer = window.setTimeout(() => setStatus(""), 2000)
    return () => window.clearTimeout(timer)
  }, [status])

  async function copyEmail(address: string) {
    try {
      await window.navigator.clipboard.writeText(address)
      setStatus("Copied")
    } catch {
      setStatus("Copy failed")
    }
  }

  return (
    <ul className="cine-contact-list">
      {contacts.map(({ id, href, label }) => {
        const email = id === "email"
        const address = email ? href.slice("mailto:".length) : ""
        return (
          <li key={id} data-contact={id}>
            {email ? (
              <>
                <a href={href}>{address}</a>
                <button type="button" aria-label="Copy email address" title="Copy email address"
                  onClick={() => copyEmail(address)}>
                  <span role="status">{status}</span>
                  <svg width="18" height="18" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.4" aria-hidden="true">
                    {status === "Copied" ? <path d="m3 10 4 4L17 4" /> : (
                      <>
                        <rect x="7" y="7" width="10" height="11" rx="1.5" />
                        <path d="M4.5 13H4a1.5 1.5 0 0 1-1.5-1.5v-8A1.5 1.5 0 0 1 4 2h7a1.5 1.5 0 0 1 1.5 1.5V4" />
                      </>
                    )}
                  </svg>
                </button>
              </>
            ) : (
              <a href={href} target="_blank" rel="noreferrer">
                <ContactIcon id={id} />
                {label}
                {id === "resume" && <small>PDF</small>}
                <span aria-hidden="true">↗</span>
              </a>
            )}
          </li>
        )
      })}
    </ul>
  )
}
