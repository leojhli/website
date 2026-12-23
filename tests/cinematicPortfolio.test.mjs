import assert from "node:assert/strict"
import { after, before, test } from "node:test"
import { createServer } from "vite"
import { JSDOM } from "jsdom"
import React, { act } from "react"
import { createRoot } from "react-dom/client"

let server, App, scene
const virtualScene = "\0test:cloister-scene"

before(async () => {
  server = await createServer({
    server: { middlewareMode: true },
    logLevel: "silent",
    plugins: [
      {
        name: "controlled-cloister-for-ui-tests",
        enforce: "pre",
        resolveId(id) {
          if (id.endsWith("/CloisterView")) return virtualScene
        },
        load(id) {
          if (id !== virtualScene) return
          return `import React, { useEffect } from 'react';
          let props, mounts = 0, unmounts = 0;
          export const state = () => ({props, mounts, unmounts});
          export default function TestScene(next) {
            props = next;
            useEffect(() => {mounts++; return () => {unmounts++;}}, []);
            return React.createElement('div', {'data-controlled-scene': true});
          }`
        },
      },
    ],
  })
  scene = await server.ssrLoadModule(virtualScene)
  App = (await server.ssrLoadModule("/src/App.tsx")).default
})
after(async () => server?.close())

// The scene is controlled explicitly: these tests cover DOM navigation and media,

// not WebGL appearance, choreography or frame rate.
// The film lives at /film; Quickview is the home page.
async function mount({ path = "/film", hash = "", reduced = false } = {}) {
  const dom = new JSDOM('<!doctype html><div id="root"></div>', {
    url: `http://localhost${path}${hash}`,
    pretendToBeVisual: true,
  })
  const w = dom.window
  for (const name of [
    "window",
    "document",
    "HTMLElement",
    "Element",
    "Node",
    "Image",
    "Event",
    "MouseEvent",
    "KeyboardEvent",
    "localStorage",
    "history",
    "location",
  ])
    globalThis[name] = name === "window" ? w : w[name]
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  globalThis.getComputedStyle = w.getComputedStyle.bind(w)
  globalThis.addEventListener = w.addEventListener.bind(w)
  globalThis.removeEventListener = w.removeEventListener.bind(w)
  const motionPreference = new w.EventTarget()
  motionPreference.matches = reduced
  w.matchMedia = () => motionPreference
  w.scrollTo = () => {}
  w.scrollBy = () => {}
  w.HTMLElement.prototype.scrollTo = function ({ top = 0 }) {
    this.scrollTop = top
  }
  w.HTMLDialogElement.prototype.showModal = function () {
    this.setAttribute("open", "")
  }
  w.HTMLDialogElement.prototype.close = function () {
    this.removeAttribute("open")
    this.dispatchEvent(new w.Event("close"))
  }
  const audios = []
  globalThis.Audio = class extends w.EventTarget {
    paused = true
    currentTime = 0
    duration = 200
    src = ""
    volume = 0.8
    constructor() {
      super()
      audios.push(this)
    }
    async play() {
      this.paused = false
      this.dispatchEvent(new w.Event("playing"))
    }
    pause() {
      this.paused = true
      this.dispatchEvent(new w.Event("pause"))
    }
  }
  const root = createRoot(w.document.getElementById("root"))
  await act(async () => {
    root.render(React.createElement(App))
  })
  // Each mode is code-split; wait for the chosen one to arrive.
  for (let i = 0; i < 200 && !w.document.querySelector(".cine-portfolio, .rs-page"); i++)
    await act(async () => new Promise((resolve) => setTimeout(resolve, 10)))
  const click = async (selector) => {
    const node =
      typeof selector === "string"
        ? w.document.querySelector(selector)
        : selector
    assert.ok(node, `Expected control: ${selector}`)
    await act(async () =>
      node.dispatchEvent(
        new w.MouseEvent("click", { bubbles: true, cancelable: true }),
      ),
    )
  }
  return {
    w,
    click,
    audios,
    async changeReducedMotion(enabled) {
      motionPreference.matches = enabled
      await act(async () =>
        motionPreference.dispatchEvent(new w.Event("change")),
      )
    },
    props: () => scene.state().props,
    phase: () => w.document.querySelector(".cine-portfolio").dataset.phase,
    async cleanup() {
      await act(async () => root.unmount())
      dom.window.close()
    },
  }
}

test("late scene readiness preserves direct chapter navigation and keeps portfolio text usable", async () => {
  const f = await mount()
  try {
    assert.equal(f.phase(), "loading")
    const mark = f.w.document.querySelector(".cine-loading-mark .surname-mark-write")
    assert.ok(mark, "the loading screen writes the 李 monogram")
    assert.equal(mark.querySelectorAll("mask").length, 7, "one stroke per piece of the logo")
    assert.equal(f.audios.length, 0, "arriving creates no audio instance")
    await f.click('.cine-chapters a[href="#projects"]')
    assert.equal(f.phase(), "reading")
    assert.equal(f.props().segment, 1)
    assert.equal(f.w.location.hash, "#projects")
    assert.equal(f.w.document.activeElement.id, "cine-projects-heading")
    const clip = f.w.document.querySelector("#projects video.cine-project-video")
    assert.equal(clip.getAttribute("src"), "/projects/betago.mp4")
    assert.ok(clip.muted && clip.loop)
    assert.ok(f.w.document.querySelector("#projects .cine-ascii canvas"))
    assert.match(
      f.w.document.getElementById("projects").textContent,
      /BetaGo[\s\S]*Video to ASCII[\s\S]*Did You Even Listen/,
    )
    assert.equal(
      f.w.document.querySelector("#projects .cine-project-links a").href,
      "https://github.com/leojhli/BetaGo",
    )
    assert.doesNotMatch(
      f.w.document.getElementById("projects").textContent,
      /\[Project title\]/,
    )
    await act(async () => f.props().onReady())
    assert.equal(
      f.phase(),
      "reading",
      "loading cannot restart a visitor who chose a chapter",
    )
    assert.equal(f.props().segment, 1)
    await f.click(".cine-continue")
    assert.equal(f.phase(), "playing")
    assert.equal(f.props().segment, 2)
    assert.equal(f.w.document.activeElement.textContent, "Pause")
    await act(async () => f.props().onComplete(1))
    assert.equal(
      f.phase(),
      "playing",
      "late completion from another shot is ignored",
    )
    await act(async () => f.props().onComplete(2))
    assert.equal(f.phase(), "reading")
    assert.equal(f.w.document.activeElement.id, "cine-contact-heading")
    assert.match(f.w.document.querySelector(".cine-continue").textContent, /Click anywhere to continue/)
    assert.equal(f.w.document.querySelector(".cine-reading #beyond"), null, "no swimming story chapter")
    let copied
    Object.defineProperty(f.w.navigator, "clipboard", {
      value: { writeText: async address => { copied = address } },
    })
    await f.click('.cine-contact-list button')
    assert.equal(copied, "l734li@uwaterloo.ca")
    assert.equal(f.phase(), "reading")
    assert.equal(f.w.document.querySelector(".cine-contact-list [role=status]").textContent, "Copied")
    const selection = f.w.getSelection()
    selection.selectAllChildren(f.w.document.querySelector("#cine-contact-heading"))
    await f.click("#cine-contact-heading")
    assert.equal(f.phase(), "reading", "selecting text does not skip the chapter")
    selection.removeAllRanges()
    await f.click("#cine-contact-heading")
    assert.equal(f.phase(), "playing", "clicking a heading continues the film")
    assert.equal(f.props().segment, 3)
  } finally {
    await f.cleanup()
  }
})

test("pause, replay and aerial controls preserve one scene and reject stale completions", async () => {
  const f = await mount()
  try {
    assert.equal(f.w.document.querySelector(".cine-enter"), null, "no entry before the scene loads")
    await act(async () => f.props().onProgress(0.4))
    assert.equal(f.w.document.querySelector(".cine-progress").getAttribute("aria-valuenow"), "40")
    await act(async () => f.props().onReady())
    assert.equal(f.phase(), "loading", "the film waits for the visitor")
    assert.equal(f.w.document.querySelector(".cine-gate").dataset.open, "false")
    await f.click(".cine-enter")
    assert.equal(f.phase(), "playing")
    assert.equal(f.w.document.querySelector(".cine-gate").dataset.open, "true")
    const soundSwitch = f.w.document.querySelector(".cine-sound")
    assert.equal(soundSwitch.getAttribute("aria-pressed"), "true")
    await f.click(soundSwitch)
    assert.equal(soundSwitch.getAttribute("aria-pressed"), "false")
    assert.equal(f.w.localStorage.getItem("pf.sound"), "off")
    await f.click(soundSwitch)
    assert.ok([...f.w.document.querySelectorAll(".cine-film-controls button")].some(b => b.textContent.includes("Replay film")))
    const start = f.props()
    const sceneElement = f.w.document.querySelector("[data-controlled-scene]")
    const mounts = scene.state().mounts
    await f.click('.cine-film-controls button[aria-controls="cine-credits"]')
    assert.match(f.w.document.getElementById("cine-credits").textContent, /Inspired by Assassin’s Creed/)
    assert.match(
      f.w.document.activeElement.getAttribute("aria-label"),
      /Close credits/,
    )
    await act(async () =>
      f.w.dispatchEvent(new f.w.KeyboardEvent("keydown", { key: "Escape" })),
    )
    assert.equal(f.w.document.getElementById("cine-credits"), null)
    assert.equal(
      f.w.document.activeElement.getAttribute("aria-controls"),
      "cine-credits",
    )
    assert.equal(f.props().onReady, start.onReady)
    assert.equal(f.props().onComplete, start.onComplete)
    assert.equal(f.props().revision, start.revision)
    assert.equal(scene.state().mounts, mounts)
    assert.equal(
      f.w.document.querySelector("[data-controlled-scene]"),
      sceneElement,
    )
    await f.click(
      [...f.w.document.querySelectorAll(".cine-film-controls button")].find(
        (b) => b.textContent === "Pause",
      ),
    )
    assert.equal(f.phase(), "paused")
    await act(async () => f.props().onComplete(0))
    assert.equal(
      f.phase(),
      "paused",
      "a completion cannot dismiss an explicit pause",
    )
    await f.click(
      [...f.w.document.querySelectorAll(".cine-film-controls button")].find(
        (b) => b.textContent === "Resume",
      ),
    )
    await act(async () => f.props().onComplete(0))
    assert.equal(f.phase(), "reading")
    await f.click(
      [...f.w.document.querySelectorAll(".cine-film-controls button")].find(
        (b) => b.textContent.includes("Replay film"),
      ),
    )
    assert.equal(f.phase(), "playing")
    assert.ok(f.props().revision > start.revision)
    await act(async () => start.onComplete(0))
    assert.equal(
      f.phase(),
      "playing",
      "a previous run cannot complete a replay",
    )
    await f.click('.cine-chapters a[href="#contact"]')
    await f.click(".cine-continue")
    assert.equal(f.props().segment, 3)
    await f.click(
      [...f.w.document.querySelectorAll(".cine-film-controls button")].find(
        (b) => b.textContent.includes("Skip scene"),
      ),
    )
    assert.equal(
      f.phase(),
      "aerial",
      "skipping the pullback still reaches the aerial view",
    )
    const revision = f.props().revision
    await f.click(".cine-aerial-caption button")
    assert.equal(f.props().revision, revision + 1)
    assert.equal(f.phase(), "aerial")
    assert.equal(scene.state().mounts, mounts)
  } finally {
    await f.cleanup()
  }
})

test("the removed About chapter is gone, and failed graphics keep all content navigable", async () => {
  const f = await mount({ hash: "#projects" })
  try {
    assert.equal(f.phase(), "reading")
    assert.equal(f.props().segment, 1)
    assert.equal(f.w.document.getElementById("about"), null)
    assert.deepEqual(
      [...f.w.document.querySelectorAll(".cine-chapters a")].map((a) => a.textContent),
      ["Experience", "Projects", "Contact"],
    )
    await f.click('.cine-chapters a[href="#experience"]')
    const experience = f.w.document.getElementById("experience").textContent
    assert.match(experience, /Undergraduate Researcher[\s\S]*UW Reality Labs/)
    assert.doesNotMatch(f.w.document.querySelector(".cine-reading").textContent, /\[[A-Z]/)
    await act(async () => f.props().onFailure("asset unavailable"))
    assert.equal(f.phase(), "fallback")
    assert.equal(
      f.w.document.querySelector("[data-controlled-scene]"),
      null,
      "a failed renderer is released",
    )
    assert.match(f.w.document.querySelector(".cine-still").alt, /cloister/)
    await f.click('.cine-chapters a[href="#contact"]')
    assert.equal(f.phase(), "fallback")
    assert.match(f.w.document.querySelector(".cine-continue").textContent, /Click anywhere to continue/)
    assert.deepEqual(
      [...f.w.document.querySelectorAll(".cine-contact-list a")].map(
        (a) => a.getAttribute("href"),
      ),
      [
        "mailto:l734li@uwaterloo.ca",
        "/Leo_Li_Resume.pdf?v=2026-12-06",
        "https://www.linkedin.com/in/leojhli/",
        "https://github.com/leojhli",
        "https://x.com/leojhli",
        "https://www.instagram.com/leojhli/",
      ],
    )
    await f.click(".cine-continue")
    assert.equal(f.w.document.activeElement.id, "cine-experience-heading")
    assert.equal(f.phase(), "fallback")
    assert.equal(f.audios.length, 0)
  } finally {
    await f.cleanup()
  }
})

test("entering from the loading screen plays the hero; later preference changes still skip motion", async () => {
  const f = await mount({ reduced: true })
  try {
    assert.equal(f.phase(), "loading")
    assert.match(f.w.document.querySelector(".cine-introduction h1").textContent, /Leo Li/)
    await act(async () => f.props().onReady())
    await f.click(".cine-enter")
    assert.equal(f.phase(), "playing", "one click on the loading screen starts the film")
    await f.changeReducedMotion(false)
    await f.changeReducedMotion(true)
    assert.equal(f.phase(), "reading")
    assert.equal(f.props().segment, 0)
    assert.equal(f.w.document.activeElement.id, "cine-experience-heading")
    for (const [index, id] of [
      "experience",
      "projects",
      "contact",
    ].entries()) {
      assert.equal(f.props().segment, index)
      assert.equal(f.phase(), "reading")
      await f.click(".cine-continue")
    }
    assert.equal(f.phase(), "aerial")
    assert.equal(f.props().segment, 3)
    await f.click(
      [...f.w.document.querySelectorAll(".cine-film-controls button")].find(
        (b) => b.textContent.includes("Replay film"),
      ),
    )
    assert.equal(f.phase(), "playing")
    await act(async () => f.props().onComplete(0))
    await f.click(".cine-continue")
    assert.equal(
      f.phase(),
      "playing",
      "choosing the film also opts into later scenes",
    )
    assert.equal(f.props().segment, 1)
    await f.changeReducedMotion(false)
    await f.changeReducedMotion(true)
    assert.equal(
      f.phase(),
      "reading",
      "the current system choice overrides the earlier opt-in",
    )
    await f.click(".cine-continue")
    assert.equal(f.phase(), "reading")
    assert.equal(f.props().segment, 2)
    assert.equal(f.w.location.hash, "#contact")
  } finally {
    await f.cleanup()
  }
})

test("experience is one line per role with a logo, and Quickview lists everything without the film", async () => {
  const f = await mount({ hash: "#experience" })
  try {
    const roles = [...f.w.document.querySelectorAll("#experience .cine-roles > li")]
    assert.deepEqual(
      roles.map((li) => li.querySelector("h3").textContent.replace(/\s+/g, " ").trim()),
      [
        "Undergraduate Researcher @ University of Waterloo",
        "Software Engineer @ WATcloud (WATonomous)",
        "Software Engineer @ UW Reality Labs",
      ],
    )
    for (const li of roles) {
      assert.ok(li.querySelector("img.cine-role-logo").getAttribute("src").startsWith("/logos/"))
      assert.equal(li.querySelectorAll("p").length, 2, "dates and one summary line only")
    }
    const link = f.w.document.querySelector(".cine-mode-link")
    assert.equal(link.getAttribute("href"), "/")
    assert.equal(link.textContent.trim(), "Exit film")
    // Switching modes covers the page with the curtain, then swaps in place.
    await f.click(link)
    assert.equal(f.w.document.querySelector(".mode-curtain").dataset.state, "in")
    assert.ok(f.w.document.querySelector(".cine-portfolio"), "the film stays until it is covered")
    for (let i = 0; i < 300 && f.w.document.querySelector(".mode-curtain").dataset.state !== "idle"; i++)
      await act(async () => new Promise((resolve) => setTimeout(resolve, 10)))
    assert.equal(f.w.location.pathname, "/")
    assert.ok(f.w.document.querySelector(".rs-page"))
    assert.equal(f.w.document.querySelector(".cine-portfolio"), null)
    await f.click('.rs-index-film a[href="/film"]')
    for (let i = 0; i < 300 && !f.w.document.querySelector(".cine-portfolio"); i++)
      await act(async () => new Promise((resolve) => setTimeout(resolve, 10)))
    assert.equal(f.w.location.pathname, "/film")
    assert.ok(f.w.document.querySelector(".cine-portfolio"))
    for (let i = 0; i < 300 && f.w.document.querySelector(".mode-curtain").dataset.state !== "idle"; i++)
      await act(async () => new Promise((resolve) => setTimeout(resolve, 10)))
  } finally {
    await f.cleanup()
  }
  const r = await mount({ path: "/" })
  try {
    const page = r.w.document.querySelector(".rs-page")
    assert.ok(page, "Quickview is the home page")
    assert.equal(r.w.document.querySelector(".cine-portfolio"), null)
    assert.equal(r.w.document.querySelector("[data-controlled-scene]"), null, "no 3D scene in Quickview")
    // The home page has everything at a glance, and the detail lives a click away.
    const visit = (path) =>
      act(async () => page.querySelector(`.rs-pages a[href="${path}"]`).dispatchEvent(new r.w.MouseEvent("click", { bubbles: true, cancelable: true })))
    for (const text of [/Computer Engineering/, /UW Reality Labs/, /WATcloud/, /BetaGo/, /Scriba/, /YC Hackathon/])
      assert.match(page.textContent, text)
    assert.equal(page.querySelectorAll("#rs-experience, #rs-projects").length, 2)
    assert.equal(page.querySelectorAll(".rs-home li").length, 8, "a line for every role and project")
    assert.doesNotMatch(page.textContent, /372 gesture recordings/)
    assert.equal(page.querySelectorAll(".rs-links a svg.contact-icon").length, 5, "contact links are on the home page")
    const program = page.querySelector("a.rs-hl-link")
    assert.equal(program.getAttribute("href"), "https://uwaterloo.ca/future-students/programs/computer-engineering")
    await visit("/experience")
    assert.equal(r.w.location.pathname, "/experience")
    assert.match(r.w.document.title, /^Experience/)
    assert.equal(page.querySelector('.rs-pages [aria-current="page"]').textContent, "Experience")
    for (const text of [/Fast Multipole Attention/, /372 gesture recordings/, /Slurm/])
      assert.match(page.textContent, text)
    // The Skills section is gone.
    assert.equal(r.w.document.getElementById("rs-skills"), null)
    assert.doesNotMatch(page.textContent, /PyTorch/)
    // Every section folds from its heading. Non-Technical lives inside
    // Experience, starts closed, and disappears when Experience closes.
    const toggle = (id) => page.querySelector(`#${id} > button.rs-fold`)
    for (const id of ["rs-experience", "rs-education", "rs-contact"])
      assert.equal(toggle(id).getAttribute("aria-expanded"), "true", `${id} starts open`)
    const experience = page.querySelector("#rs-experience-body")
    assert.ok(experience.contains(toggle("rs-other-work")), "Non-Technical sits inside Experience")
    assert.equal(toggle("rs-other-work").getAttribute("aria-expanded"), "false")
    assert.ok(page.querySelector("#rs-other-work-body").hasAttribute("inert"))
    await act(async () => toggle("rs-other-work").click())
    assert.equal(toggle("rs-other-work").getAttribute("aria-expanded"), "true")
    assert.ok(!page.querySelector("#rs-other-work-body").hasAttribute("inert"))
    await act(async () => toggle("rs-experience").click())
    assert.equal(toggle("rs-experience").getAttribute("aria-expanded"), "false")
    assert.ok(experience.hasAttribute("inert"), "closing Experience hides Non-Technical too")
    await act(async () => toggle("rs-experience").click())
    assert.ok(!experience.hasAttribute("inert"))
    assert.equal(page.querySelectorAll('#rs-experience-body .rs-entries > li > .rs-entry-fold').length, 3)
    const labMarks = [...page.querySelectorAll("mark.rs-hl")].map((m) => m.textContent)
    assert.ok([...page.querySelectorAll(".rs-term")].some((t) => t.textContent === "Basalt VI-SLAM"))
    await visit("/projects")
    assert.equal(r.w.location.pathname, "/projects")
    for (const text of [/312 ms to 115 ms/, /Groq Whisper/]) assert.match(page.textContent, text)
    // Each experience and project folds on its own from its heading row.
    const betagoBody = page.querySelector("#rs-project-betago-body")
    const betagoToggle = page.querySelector('[aria-controls="rs-project-betago-body"]')
    assert.equal(betagoToggle.getAttribute("aria-expanded"), "true")
    await act(async () => betagoToggle.click())
    assert.ok(betagoBody.hasAttribute("inert"))
    assert.ok(!page.querySelector("#rs-project-video-to-ascii-body")?.hasAttribute("inert"), "other projects stay open")
    await act(async () => betagoBody.closest("li").querySelector(".rs-entry-head").click())
    assert.ok(!betagoBody.hasAttribute("inert"), "clicking the heading row reopens it")
    // Key numbers are highlighted with their meaning, not just the digits.
    const marks = [...labMarks, ...[...page.querySelectorAll("mark.rs-hl")].map((m) => m.textContent)]
    for (const expected of ["372 gesture recordings", "22 JSON files", "7 shared Slurm compute and login nodes", "95%", "(2.70×)", "500 columns", "30 FPS"])
      assert.ok(marks.includes(expected), `highlights "${expected}" (got ${marks.join(", ")})`)
    assert.ok(!marks.some((m) => /^9×?$/.test(m)), "9×9 is part of a name, not a metric")
    // Hovering a link shows a preview of where it goes; leaving hides it.
    const hover = async (node, type) =>
      act(async () => node.dispatchEvent(new r.w.MouseEvent(type, { bubbles: type !== "mouseenter" && type !== "mouseleave", clientX: 300 })))
    await act(async () => { r.w.history.back(); await new Promise((resolve) => setTimeout(resolve, 50)) })
    assert.equal(r.w.location.pathname, "/experience", "Back returns to the page before")
    assert.equal(page.querySelectorAll(".rs-index").length, 1, "the last page's side index is gone")
    assert.equal(page.querySelectorAll(".rs-main").length, 1)
    const labs = [...page.querySelectorAll("a.rs-org")].find((a) => a.textContent.includes("UW Reality Labs"))
    assert.equal(labs.getAttribute("href"), "https://uwrealitylabs.com/")
    assert.equal(page.querySelector(".pv-card"), null)
    await hover(labs, "mouseover")
    assert.equal(page.querySelector('.pv-card[data-kind="logo"] img').getAttribute("src"), "/logos/uw-reality-labs-lg.webp")
    await hover(labs, "mouseout")
    assert.equal(page.querySelector(".pv-card"), null)
    await visit("/")
    const lead = page.querySelector("a.rs-hl-link")
    await hover(lead, "mouseover")
    assert.equal(page.querySelector('.pv-card[data-kind="image"] img').getAttribute("src"), "/previews/uw-computer-engineering.webp")
    await hover(lead, "mouseout")
    await visit("/projects")
    const betago = [...page.querySelectorAll(".rs-entry-head h3 a")].find((a) => a.textContent.includes("BetaGo"))
    await hover(betago, "mouseover")
    assert.equal(page.querySelector('.pv-card[data-kind="video"] video').getAttribute("src"), "/projects/betago.mp4")
    await hover(betago, "mouseout")
    assert.ok(page.querySelector('a[href="/Leo_Li_Resume.pdf?v=2026-12-06"]'))
    // Ctrl+K opens the command menu; Escape closes it.
    const key = (init) => act(async () => r.w.dispatchEvent(new r.w.KeyboardEvent("keydown", { bubbles: true, ...init })))
    await key({ key: "k", ctrlKey: true })
    const menu = r.w.document.querySelector('.cmdk [role="dialog"]')
    assert.ok(menu, "the command menu opens")
    const search = menu.querySelector('input[role="combobox"]')
    const options = () => [...menu.querySelectorAll('[role="option"]')].map((o) => o.querySelector("span").textContent)
    assert.ok(options().includes("Try the ASCII mirror"))
    assert.ok(options().includes("Experience"))
    assert.ok(options().includes("BetaGo"), "projects are listed")
    await act(async () => search.dispatchEvent(new r.w.KeyboardEvent("keydown", { key: "Escape", bubbles: true })))
    assert.equal(r.w.document.querySelector(".cmdk"), null)
    // The Video to ASCII entry opens the camera mirror, which waits for a click before asking for the camera.
    await act(async () => page.querySelector("button.rs-try").click())
    for (let i = 0; i < 100 && !r.w.document.querySelector(".mirror"); i++)
      await act(async () => new Promise((resolve) => setTimeout(resolve, 10)))
    const mirror = r.w.document.querySelector('.mirror [role="dialog"]')
    assert.ok(mirror, "the mirror opens")
    assert.match(mirror.textContent, /stays on your device/)
    await act(async () => mirror.querySelector(".mirror-close").click())
    assert.equal(r.w.document.querySelector(".mirror"), null)
    assert.equal(page.querySelectorAll(".rs-links a svg.contact-icon").length, 5, "every contact link has its logo")
    assert.equal(page.querySelector('.rs-top a[href="/film"]'), null)
    assert.equal(page.querySelector(".rs-film"), null, "the old reel button is gone")
    const film = page.querySelector('.rs-index .rs-index-film a[href="/film"]')
    assert.equal(film.textContent.trim(), "Make it cool")
    assert.equal(page.querySelector(".rs-index-film video").getAttribute("src"), "/film/film-peek.mp4")
    assert.equal(page.querySelectorAll(".rs-top .cmdk-hint kbd.cmdk-cap").length, 2, "the shortcut shows as two keycaps")
    const themeButton = page.querySelector(".rs-top button.rs-theme")
    assert.ok(themeButton, "the top bar has a light/dark toggle")
    const before = themeButton.getAttribute("data-dark")
    await act(async () => themeButton.click())
    assert.notEqual(themeButton.getAttribute("data-dark"), before, "the toggle flips the theme")
    assert.equal(r.w.document.documentElement.getAttribute("data-rs-theme"), before === "true" ? "light" : "dark")
    assert.equal(r.w.localStorage.getItem("pf.theme"), before === "true" ? "light" : "dark", "the choice is remembered")
    assert.match(page.querySelector(".rs-top a.rs-pdf").getAttribute("href"), /Leo_Li_Resume\.pdf/)
  } finally {
    await r.cleanup()
  }
  // The old Quickview address still opens it, under the home page's address.
  const old = await mount({ path: "/quickview" })
  try {
    assert.ok(old.w.document.querySelector(".rs-page"))
    assert.equal(old.w.location.pathname, "/")
  } finally {
    await old.cleanup()
  }
})

test("Experience and Projects open at their own addresses", async () => {
  for (const [path, heading] of [["/experience", "Experience"], ["/projects/", "Projects"]]) {
    const r = await mount({ path })
    try {
      assert.equal(r.w.document.querySelector(".rs-main h1").textContent, heading)
      assert.equal(r.w.document.querySelector(".nf-page"), null)
    } finally {
      await r.cleanup()
    }
  }
})

test("an address the site does not have shows the 404 page, with ways out", async () => {
  const r = await mount({ path: "/no/such-page" })
  try {
    const page = r.w.document.querySelector(".nf-page")
    assert.ok(page, "the 404 page is shown")
    assert.equal(r.w.document.querySelector(".cine-portfolio"), null)
    assert.equal(r.w.location.pathname, "/no/such-page", "the address is left as it was typed")
    assert.equal(r.w.document.title, "Not found — Leo Li")
    assert.match(page.querySelector(".nf-code").textContent, /404 · \/no\/such-page/)
    assert.ok(page.querySelector("h1").textContent.length > 0)
    assert.ok(page.querySelector('.rs-brand[href="/"]'))
    assert.ok(page.querySelector('.nf-ways a[href="/"]'), "a way home")
    assert.ok(page.querySelector('.nf-ways a[href="/film"]'), "a way to the film")
    assert.match(page.querySelector(".nf-field").getAttribute("aria-label"), /404/)
    // The way home leads to Quickview.
    await act(async () => page.querySelector('.nf-ways a[href="/"]').dispatchEvent(new r.w.MouseEvent("click", { bubbles: true, cancelable: true })))
    for (let i = 0; i < 40 && !r.w.document.querySelector(".rs-page:not(.nf-page)"); i++)
      await act(async () => new Promise((resolve) => setTimeout(resolve, 50)))
    assert.ok(r.w.document.querySelector(".rs-page:not(.nf-page)"), "Quickview opens")
    assert.equal(r.w.location.pathname, "/")
  } finally {
    await r.cleanup()
  }
})

test("logo replay before assets arrive still starts the introduction", async () => {
  const f = await mount({ reduced: true })
  try {
    await f.click(".cine-brand")
    assert.equal(f.phase(), "loading")
    await act(async () => f.props().onReady())
    assert.equal(f.phase(), "playing")
  } finally {
    await f.cleanup()
  }
})
