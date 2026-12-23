import { useEffect, useMemo, useRef, useState } from "react"
import { getContent } from "../content/data"
import { COMMAND_MENU_EVENT, commandShortcut, openAsciiMirror } from "../state/commands"
import { PAGES, type Page } from "../state/pages"
import "../commands.css"

type Mode = "film" | Page | "lost"
type Command = {
  id: string
  group: "Go to" | "Do" | "Open"
  label: string
  hint?: string
  keywords?: string
  /** Return a short note to show instead of closing straight away. */
  run: () => void | string | Promise<string | void>
  /** A note to show the instant it runs, before the result is known. */
  optimistic?: string
}

const c = getContent()
const filled = (value?: string) => !!value?.trim() && !value.trim().startsWith("[")
const external = (url: string) => () => void window.open(url, "_blank", "noopener,noreferrer")
const press = (selector: string) => () => (document.querySelector(selector) as HTMLElement | null)?.click()

/** Characters of the query found in order; earlier and tighter matches score higher. */
const score = (query: string, text: string) => {
  if (!query) return 1
  const haystack = text.toLowerCase()
  const direct = haystack.indexOf(query)
  if (direct >= 0) return 100 - direct
  let at = -1,
    gaps = 0
  for (const ch of query) {
    const next = haystack.indexOf(ch, at + 1)
    if (next < 0) return 0
    gaps += next - at - 1
    at = next
  }
  return Math.max(1, 50 - gaps)
}

/**
 * Ctrl/⌘K anywhere on the site: type to jump to a chapter or section, open a
 * project or profile, toggle the film's sound and Eagle Vision, or start the
 * camera ASCII mirror.
 */
export default function CommandMenu({
  mode,
  go,
  prefetch,
}: {
  mode: Mode
  go: (mode: Mode) => void
  prefetch?: (mode: Mode) => unknown
}) {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState("")
  const [active, setActive] = useState(0)
  const [note, setNote] = useState("")
  const input = useRef<HTMLInputElement>(null)
  const list = useRef<HTMLUListElement>(null)
  const returnFocus = useRef<HTMLElement | null>(null)

  const commands = useMemo<Command[]>(() => {
    const email = c.contacts.find((item) => item.id === "email")?.href?.replace(/^mailto:/, "")
    const go_: Command[] =
      mode === "film"
        ? [
            { id: "c-experience", group: "Go to", label: "Experience", hint: "Chapter", run: () => void (window.location.hash = "experience") },
            { id: "c-projects", group: "Go to", label: "Projects", hint: "Chapter", run: () => void (window.location.hash = "projects") },
            { id: "c-contact", group: "Go to", label: "Contact", hint: "Chapter", run: () => void (window.location.hash = "contact") },
            { id: "quick", group: "Go to", label: "Home", hint: "Leave the film", keywords: "quickview resume summary exit", run: () => go("quick") },
          ]
        : mode === "lost"
        ? [
            { id: "quick", group: "Go to", label: "Home", hint: "Quickview", keywords: "quickview resume summary back", run: () => go("quick") },
            { id: "film", group: "Go to", label: "Watch the film", hint: "The cinematic cloister", keywords: "3d animation movie", run: () => go("film") },
          ]
        : [
            ...PAGES.filter((item) => item.page !== mode).map(
              (item): Command => ({
                id: item.page,
                group: "Go to",
                label: item.label,
                hint: "Page",
                keywords: item.page === "experience" ? "work education school" : item.page === "quick" ? "contact start" : undefined,
                run: () => go(item.page),
              }),
            ),
            { id: "film", group: "Go to", label: "Watch the film", hint: "The cinematic cloister", keywords: "3d animation movie", run: () => go("film") },
          ]
    const do_: Command[] = [
      {
        id: "mirror",
        group: "Do",
        label: "Try the ASCII mirror",
        hint: "Your camera, as text",
        keywords: "webcam video to ascii",
        run: () => void openAsciiMirror(),
      },
      ...(mode === "film"
        ? ([
            { id: "replay", group: "Do", label: "Replay the film", run: press(".cine-brand") },
            { id: "sound", group: "Do", label: "Toggle sound", keywords: "music mute audio", run: press(".cine-sound") },
            { id: "vision", group: "Do", label: "Toggle Eagle Vision", hint: "or hold V", run: press(".cine-vision-switch") },
          ] satisfies Command[])
        : []),
      ...(email
        ? [
            {
              id: "copy-email",
              group: "Do" as const,
              label: "Copy email address",
              hint: email,
              optimistic: `Copied ${email}`,
              run: async () => {
                try {
                  await navigator.clipboard.writeText(email)
                  return `Copied ${email}`
                } catch {
                  return email
                }
              },
            },
          ]
        : []),
    ]
    const open_: Command[] = [
      ...c.contacts
        .filter((item) => item.href && item.id !== "email")
        .map((item): Command => ({
          id: `contact-${item.id}`,
          group: "Open",
          label: item.id === "resume" ? "Résumé (PDF)" : item.label,
          keywords: "contact profile social",
          run: external(item.href!),
        })),
      ...c.projects
        .filter((item) => filled(item.title) && item.repoUrl)
        .map((item): Command => ({
          id: `project-${item.id}`,
          group: "Open",
          label: item.title,
          hint: "Source on GitHub",
          keywords: `project ${item.technologies.join(" ")}`,
          run: external(item.repoUrl!),
        })),
      ...c.experience
        .filter((item) => item.url)
        .map((item): Command => ({
          id: `org-${item.id}`,
          group: "Open",
          label: item.organization,
          hint: item.role,
          keywords: "experience work",
          run: external(item.url!),
        })),
    ]
    return [...go_, ...do_, ...open_]
  }, [mode, go])

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase()
    return commands
      .map((command, order) => ({
        command,
        order,
        score: Math.max(score(q, command.label), score(q, `${command.hint ?? ""} ${command.keywords ?? ""}`) * 0.6),
      }))
      .filter((item) => item.score > 0)
      .sort((a, b) => (q ? b.score - a.score : 0) || a.order - b.order)
      .map((item) => item.command)
  }, [commands, query])

  useEffect(() => {
    const show = () => {
      returnFocus.current = document.activeElement as HTMLElement | null
      setQuery("")
      setActive(0)
      setNote("")
      setOpen(true)
    }
    const key = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && !event.altKey && event.key.toLowerCase() === "k") {
        event.preventDefault()
        setOpen((value) => {
          if (!value) {
            returnFocus.current = document.activeElement as HTMLElement | null
            setQuery("")
            setActive(0)
            setNote("")
          }
          return !value
        })
      }
    }
    window.addEventListener("keydown", key)
    window.addEventListener(COMMAND_MENU_EVENT, show)
    return () => {
      window.removeEventListener("keydown", key)
      window.removeEventListener(COMMAND_MENU_EVENT, show)
    }
  }, [])

  useEffect(() => {
    if (open) input.current?.focus()
    else returnFocus.current?.focus?.()
  }, [open])

  useEffect(() => {
    list.current?.querySelector(`[data-index="${active}"]`)?.scrollIntoView?.({ block: "nearest" })
  }, [active])

  // Fetch the other mode as soon as its command is highlighted, so Enter
  // switches without a wait.
  const highlighted = open ? shown[active]?.id : undefined
  useEffect(() => {
    if (highlighted === "film" || highlighted === "quick") prefetch?.(highlighted)
  }, [highlighted, prefetch])

  if (!open) return null

  const run = async (command: Command | undefined) => {
    if (!command) return
    // Show the expected outcome straight away; the real result replaces it.
    if (command.optimistic) setNote(command.optimistic)
    const result = await command.run()
    if (typeof result === "string") {
      setNote(result)
      window.setTimeout(() => setOpen(false), 900)
    } else {
      // Leave focus where the command put it.
      returnFocus.current = null
      setOpen(false)
    }
  }

  const onKey = (event: React.KeyboardEvent) => {
    if (event.key === "Escape") {
      event.preventDefault()
      event.stopPropagation()
      setOpen(false)
    } else if (event.key === "ArrowDown") {
      event.preventDefault()
      setActive((value) => (shown.length ? (value + 1) % shown.length : 0))
    } else if (event.key === "ArrowUp") {
      event.preventDefault()
      setActive((value) => (shown.length ? (value - 1 + shown.length) % shown.length : 0))
    } else if (event.key === "Enter") {
      event.preventDefault()
      void run(shown[active])
    }
  }

  let lastGroup = ""
  return (
    <div className="cmdk" onMouseDown={(event) => event.target === event.currentTarget && setOpen(false)}>
      <div className="cmdk-panel" role="dialog" aria-modal="true" aria-label="Command menu" onKeyDown={onKey}>
        <div className="cmdk-search">
          <span aria-hidden="true">›</span>
          <input
            ref={input}
            role="combobox"
            aria-expanded="true"
            aria-controls="cmdk-list"
            aria-activedescendant={shown[active] ? `cmdk-${shown[active].id}` : undefined}
            aria-autocomplete="list"
            placeholder="Jump to, open or do…"
            value={query}
            onChange={(event) => {
              setQuery(event.target.value)
              setActive(0)
            }}
          />
          <kbd>Esc</kbd>
        </div>
        {note ? (
          <p className="cmdk-note" role="status">
            {note}
          </p>
        ) : (
          <ul ref={list} id="cmdk-list" role="listbox" aria-label="Commands">
            {shown.length === 0 && <li className="cmdk-empty">Nothing matches “{query}”</li>}
            {shown.map((command, index) => {
              // Results are ranked by match while searching, so groups would repeat.
              const heading = !query.trim() && command.group !== lastGroup ? command.group : ""
              lastGroup = command.group
              return (
                <li key={command.id} role="presentation">
                  {heading && (
                    <span className="cmdk-group" aria-hidden="true">
                      {heading}
                    </span>
                  )}
                  <div
                    id={`cmdk-${command.id}`}
                    role="option"
                    aria-selected={index === active}
                    data-index={index}
                    className="cmdk-item"
                    onMouseMove={() => index !== active && setActive(index)}
                    onClick={() => void run(command)}
                  >
                    <span>{command.label}</span>
                    {command.hint && <small>{command.hint}</small>}
                  </div>
                </li>
              )
            })}
          </ul>
        )}
        <footer className="cmdk-foot" aria-hidden="true">
          <span>
            <kbd>↑</kbd>
            <kbd>↓</kbd> move
          </span>
          <span>
            <kbd>↵</kbd> choose
          </span>
          <span>
            <kbd>{commandShortcut()}</kbd> toggle
          </span>
        </footer>
      </div>
    </div>
  )
}
