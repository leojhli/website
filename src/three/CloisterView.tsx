import { useEffect, useLayoutEffect, useRef } from "react"
import * as THREE from "three"
import { OrbitControls } from "three/addons/controls/OrbitControls.js"
import type { CloisterSceneProps } from "../components/CinematicPortfolio"
import { CLOISTER_BYTES, loadCloisterEnvironment } from "./cloisterEnvironment"
import { loadCloisterRunner, RUNNER_BYTES } from "./cloisterRunner"
import { loadCloth, CLOTH_BYTES } from "./cloisterCloth"
import { buildCloisterStones } from "./cloisterStones"
import { createCloisterInk } from "./cloisterInk"
import { createCloisterDaylight, type DaylightDetail } from "./cloisterDaylight"
import { createScreening, playbackClock, readingLengths, screenMarks, pullBack, worldAt } from "./cloisterFilm"
import { chapters, contacts, diveProgress, end, type Contact } from "./cloisterCourse"
import { createCloisterChalk } from "./cloisterChalk"
import { AERIAL_TARGET, aerialDistance } from "./cloisterSpace"
import { lapOfThePlanet } from "./cloisterLaps"
import { CloisterTimeline, easedStep } from "./cloisterTimeline"

/** One renderer throughout the film. Reading poses are still images on the GPU:
 * redraw only on playback, resize, pointer motion or an orbit gesture. */
export default function CloisterView(props: CloisterSceneProps) {
  const host = useRef<HTMLDivElement>(null)
  const latest = useRef(props)
  const sync = useRef<(() => void) | null>(null)
  useLayoutEffect(() => {
    latest.current = props
    sync.current?.()
  }, [props])

  useEffect(() => {
    const element = host.current
    if (!element) return
    const abort = new AbortController()
    let disposed = false
    let clean = () => {}
    // StrictMode mounts twice in development; don't allocate the discarded GPU
    // context or start two large downloads.
    queueMicrotask(() => {
      if (disposed) return
      try {
        const canvas = document.createElement("canvas")
        canvas.style.cssText =
          "width:100%;height:100%;display:block;outline-offset:-3px"
        const renderer = new THREE.WebGLRenderer({
          canvas,
          antialias: true,
          alpha: false,
          powerPreference: "high-performance",
        })
        clean = () => renderer.dispose()
        element.append(canvas)
        const scene = new THREE.Scene()
        scene.background = new THREE.Color(0x000000)
        const fog = new THREE.Fog(0x000000, 9, 83)
        scene.fog = fog
        const camera = new THREE.PerspectiveCamera(44, 1, 0.07, 340)
        const controls = new OrbitControls(camera, canvas)
        controls.enabled = controls.enablePan = controls.enableDamping = false
        controls.rotateSpeed = 0.72
        controls.zoomSpeed = 0.8
        controls.minDistance = 25
        controls.minPolarAngle = 0.1
        controls.maxPolarAngle = Math.PI * 0.485
        const actor = new THREE.Group()
        scene.add(actor)
        const stones = buildCloisterStones(scene)
        const ink = createCloisterInk(renderer)
        // The stone world, if this GPU can draw it. Without it the whole film
        // plays as the ink drawing.
        let daylight: ReturnType<typeof createCloisterDaylight> | undefined
        const drawing = new THREE.WebGLRenderTarget(1, 1, {
          type: THREE.HalfFloatType, depthBuffer: false,
        })
        let setting: Awaited<ReturnType<typeof loadCloisterEnvironment>> | undefined
        let runner: Awaited<ReturnType<typeof loadCloisterRunner>> | undefined
        const timeline = new CloisterTimeline(readingLengths)
        const sampleShot = createScreening()
        const gaze = new THREE.Vector2(), pointer = new THREE.Vector2()
        const motion = window.matchMedia("(prefers-reduced-motion: reduce)")
        let ready = false,
          frame = 0,
          previous = 0,
          width = 1,
          height = 1,
          orbit = false
        const bufferSize = new THREE.Vector2()
        // Seconds spent on the planet, for the runner's laps and the rings.
        let drift = 0, laps = 0
        let stateKey = "",
          orbitRevision = -1,
          wasHidden = document.hidden
        let events: Contact[] = []
        let chalk: ReturnType<typeof createCloisterChalk> | undefined
        // Eagle Vision eases in and out; the pulse starts each time it opens.
        let vision = 0,
          visionAt = -1e9,
          visionOn = false
        let previousShot = "",
          resetBlur = true
        // Real seconds since playback last started, for the eased start.
        let sincePlay = 0
        // Adaptive resolution: a slow GPU renders fewer pixels rather than
        // dropping frames. Frame times are averaged while the film plays; the
        // scale steps down when frames run long and creeps back up when there
        // is headroom, never above the last scale that proved too slow.
        let quality = 1,
          ceiling = 1,
          frameAverage = 1 / 60,
          frameCount = 0,
          lastChange = 0
        const tune = (now: number, dt: number) => {
          if (!(dt > 0) || dt > 0.25) return
          frameAverage += (dt - frameAverage) * 0.08
          frameCount++
          if (frameCount < 20 || now - lastChange < 1500) return
          let next = quality
          if (frameAverage > 1 / 42 && quality > 0.5) {
            ceiling = quality
            next = Math.max(0.5, quality * 0.82)
          } else if (frameAverage < 1 / 57 && quality < ceiling - 0.01 && now - lastChange > 4000)
            next = Math.min(ceiling - 0.01, quality * 1.08)
          if (next === quality) return
          quality = next
          lastChange = now
          frameCount = 0
          frameAverage = 1 / 60
          applyPixelRatio()
        }
        const draw = (now: number) => {
          frame = 0
          if (
            !ready ||
            disposed ||
            abort.signal.aborted ||
            document.hidden ||
            !runner
          )
            return
          const { phase, segment } = latest.current
          const dt = previous ? Math.max(0,(now - previous) / 1000) : 0
          // A click that opens an audio device can arrive with an old RAF
          // timestamp. Start at the first painted frame, not the input event.
          previous = !previous && phase === "playing" ? Math.max(now, performance.now()) : now
          if (phase === "playing") {
            tune(now, dt)
            sincePlay += dt
          }
          const duration = readingLengths[segment]
          const before = playbackClock(screenMarks[segment] + timeline.time)
          const seek = import.meta.env.DEV
            ? (window as { __cloisterSeek?: [number, number] }).__cloisterSeek
            : undefined
          const done = seek ? null : timeline.advance(easedStep(dt, timeline.time, duration, sincePlay))
          const clock = seek ? chapters[seek[0]] + seek[1] : playbackClock(screenMarks[segment] + timeline.time)
          const { pose: p, rise } = sampleShot(clock, width, height, runner.actionDurations, false)
          if (daylight && !orbit) pullBack(p, clock, width / height)
          if (phase !== "reading" || motion.matches) pointer.set(0,0)
          gaze.lerp(pointer, 1 - Math.exp(-13 * Math.min(dt || 1 / 60, .04)))
          if (gaze.distanceToSquared(pointer) < 1e-6) gaze.copy(pointer)
          if (!orbit) {
            actor.position.copy(p.position)
            actor.rotation.y = p.yaw
            runner.sample(p.action, p.actionTime, p.blend, p)
            const rawPose = import.meta.env.DEV
              ? (window as { __cloisterPose?: [string, number] }).__cloisterPose
              : undefined
            if (rawPose) runner.sample(rawPose[0], rawPose[1])
            const say = latest.current.onSound
            if (say && phase === "playing" && !seek) {
              for (const event of events) {
                // The original vault cue has a 200ms fabric lead-in.
                const cue = event.time - (event.sound.kind === "vault" ? .2 : 0)
                if (cue > before && cue <= clock) say(event.sound)
              }
              say({ kind: "air", level: p.air, screenTime: screenMarks[segment] + timeline.time,
                dive: diveProgress(clock), bank: p.bank })
            }
            camera.position.copy(p.camera)
            if (gaze.lengthSq()) {
              // Move the lens around the fixed pose, keeping the focus point
              // still. The drawing behind the runner moves in real perspective.
              const angle = gaze.x * .078
              const x = camera.position.x - p.target.x, z = camera.position.z - p.target.z
              camera.position.x = p.target.x + x * Math.cos(angle) + z * Math.sin(angle)
              camera.position.z = p.target.z + z * Math.cos(angle) - x * Math.sin(angle)
              camera.position.y += .105 * gaze.y
            }
            camera.fov = p.fov
            if (p.framing || rise)
              camera.setViewOffset(
                width,
                height,
                -p.framing * width,
                rise * height,
                width,
                height,
              )
            else camera.clearViewOffset()
            camera.lookAt(p.target)
            camera.rotateZ(p.roll)
            camera.updateProjectionMatrix()
          }
          // The film is over, but he keeps running: round and round 李.
          const alive = orbit && !!daylight && !motion.matches
          if (alive) {
            tune(now, dt)
            const lap = lapOfThePlanet(laps, p.position)
            actor.position.copy(lap.position)
            actor.rotation.y = lap.yaw
            const stride = runner.actionDurations.run || 2 / 3
            runner.sample("run", laps % stride, undefined, { bank: 0, lean: 0, clock: 5.2 + (laps % stride) })
            // A little larger than life, so he can be followed from orbit.
            const grown = THREE.MathUtils.smoothstep(laps, 0, 1.2) * (1 - vision)
            actor.scale.set(1 + .6 * grown, 1 + 1.4 * grown, 1 + .6 * grown)
            laps += Math.min(dt, .1)
          } else actor.scale.setScalar(1)
          if (alive || phase === "playing") drift += Math.min(dt, .1)
          // Keep the ink at its full brightness when viewing the entire drawing.
          const pullback = orbit ? 1 : p.aerialProgress
          fog.near = 9 + 170 * pullback
          fog.far = 83 + 170 * pullback
          setting?.setFocus(camera.position.distanceTo(p.target), pullback)
          chalk?.sample(clock, pullback, canvas.height)
          stones.setDistanceFade(pullback)
          const wantVision = !!latest.current.vision
          if (wantVision && !visionOn) visionAt = now
          visionOn = wantVision
          const step = Math.min(dt || 1 / 60, 0.05)
          vision += ((wantVision ? 1 : 0) - vision) * Math.min(1, step * (wantVision ? 7 : 5))
          if (Math.abs(vision - (wantVision ? 1 : 0)) < 0.002) vision = wantVision ? 1 : 0
          const pulse = (now - visionAt) / 1000
          stones.setVision(vision)
          runner.setVision(vision)
          const world = worldAt(orbit ? end : clock)
          const solid = !!daylight && world.reveal === Infinity
          const mixing = !!daylight && world.reveal > 0
          // Behind the entry curtain, draw both worlds once so every shader
          // is compiled before the film starts.
          const warming = phase === "loading" && !!daylight
          const drawInk = !solid || vision > 0
          if (mixing || warming) {
            renderer.getDrawingBufferSize(bufferSize)
            if (drawInk && (drawing.width !== bufferSize.x || drawing.height !== bufferSize.y))
              drawing.setSize(bufferSize.x, bufferSize.y)
          }
          if (drawInk) renderer.setRenderTarget(mixing || warming ? drawing : null)
          if (drawInk) ink.render(scene, camera, pullback, {
            vision,
            pulse,
            // Keep the exact same antialiasing at the transition to still ink.
            // The depth texture can still be freed while reading.
            matchExposure: true,
            // Compile and allocate the shutter behind the entry curtain.
            motionBlur: phase === "loading" || (phase === "playing" && done === null) ? p.motionBlur : 0,
            deltaSeconds: dt,
            reset: resetBlur || previousShot !== p.shotId,
          })
          renderer.setRenderTarget(null)
          if (daylight && (mixing || warming)) {
            daylight.render(camera, {
              ...world,
              vision,
              drift,
              clock,
              motionBlur: phase === "playing" && done === null ? p.motionBlur : 0,
              deltaSeconds: dt,
              reset: resetBlur || previousShot !== p.shotId,
            }, drawInk ? drawing.texture : null)
          }
          previousShot = p.shotId
          resetBlur = false
          if (done !== null) {
            latest.current.onComplete(done)
          } else if (phase === "playing" || alive) invalidate()
          // Keep drawing while the sense fades or its pulse is still moving.
          else if (!gaze.equals(pointer) || (vision > 0 && vision < 1) || (wantVision && pulse < 1.2)) invalidate()
        }
        const paint = (now: number) => {
          try {
            draw(now)
          } catch {
            fail()
          }
        }
        const invalidate = () => {
          if (
            !frame &&
            !disposed &&
            ready &&
            !abort.signal.aborted &&
            !document.hidden
          )
            frame = requestAnimationFrame(paint)
        }
        const setAerial = () => {
          const { pose: p } = sampleShot(end, width, height, runner?.actionDurations ?? {}, true)
          camera.position.copy(p.camera)
          camera.clearViewOffset()
          camera.fov = p.fov
          camera.updateProjectionMatrix()
          controls.target.copy(AERIAL_TARGET)
          camera.lookAt(controls.target)
          controls.maxDistance = p.camera.distanceTo(p.target) * 1.6
          controls.update()
          actor.position.copy(p.position)
          actor.rotation.y = p.yaw
          runner?.sample(p.action, p.actionTime, p.blend, { bank: 0, lean: 0, clock: end })
        }
        const configure = () => {
          const { phase, segment, revision } = latest.current
          const id = [phase, segment, revision].join("/")
          if (id === stateKey) {
            // Eagle Vision changes the image without changing the shot.
            if (!!latest.current.vision !== visionOn) invalidate()
            return
          }
          const leavingChapter = stateKey.startsWith("reading/") && phase === "playing"
          stateKey = id
          if (phase !== "reading") pointer.set(0,0)
          if (!leavingChapter) gaze.set(0,0)
          previous = 0
          sincePlay = 0
          resetBlur = true
          timeline.configure(phase, segment, revision)
          const nextOrbit = phase === "aerial"
          if (nextOrbit && (!orbit || orbitRevision !== revision)) {
            setAerial()
            laps = 0
            orbitRevision = revision
          }
          orbit = controls.enabled = nextOrbit
          if (orbit) {
            canvas.tabIndex = 0
            canvas.removeAttribute("aria-hidden")
            canvas.setAttribute("role", "group")
            canvas.setAttribute(
              "aria-label",
              "Aerial view of Santes Creus. Drag or use arrow keys to orbit. Scroll, pinch, or use plus and minus to zoom.",
            )
            canvas.style.cursor = "grab"
          } else {
            canvas.tabIndex = -1
            canvas.setAttribute("aria-hidden", "true")
            canvas.removeAttribute("role")
            canvas.removeAttribute("aria-label")
            canvas.style.cursor = ""
          }
          invalidate()
        }
        const applyPixelRatio = () => {
          const base = Math.min(window.devicePixelRatio || 1, width < 800 ? 1.4 : 1.6)
          renderer.setPixelRatio(Math.max(0.5, base * quality))
          renderer.setSize(width, height, false)
          resetBlur = true
        }
        const resize = () => {
          if (disposed) return
          resetBlur = true
          width = Math.max(1, element.clientWidth)
          height = Math.max(1, element.clientHeight)
          applyPixelRatio()
          camera.aspect = width / height
          camera.updateProjectionMatrix()
          if (orbit)
            controls.maxDistance = aerialDistance(camera.aspect) * 1.6
          invalidate()
        }
        const keydown = (e: KeyboardEvent) => {
          if (!orbit) return
          switch (e.key) {
            case "ArrowLeft":
              controls.rotateLeft(0.1)
              break
            case "ArrowRight":
              controls.rotateLeft(-0.1)
              break
            case "ArrowUp":
              controls.rotateUp(0.085)
              break
            case "ArrowDown":
              controls.rotateUp(-0.085)
              break
            case "+":
            case "=":
              controls.dollyIn(1 / 1.12)
              break
            case "-":
              controls.dollyOut(1 / 1.12)
              break
            default:
              return
          }
          e.preventDefault()
          controls.update()
          invalidate()
        }
        const move = (event: PointerEvent) => {
          if (!ready || latest.current.phase !== "reading" || width <= 800 ||
              event.pointerType !== "mouse" || motion.matches) return
          pointer.set(2 * event.clientX / width - 1, 1 - 2 * event.clientY / height)
          invalidate()
        }
        // Time a finished stone frame behind the entry curtain and keep the most
        // detailed world this GPU can move. A slow one plays the film in ink.
        const chooseWorld = async () => {
          const forced = import.meta.env.DEV
            ? (window as { __cloisterWorld?: DaylightDetail | "ink" }).__cloisterWorld
            : undefined
          canvas.dataset.world = "ink"
          if (!runner || forced === "ink" || !renderer.extensions.has("EXT_color_buffer_float")) return
          const small = width < 800 || window.matchMedia("(pointer: coarse)").matches
          const { pose: p } = sampleShot(chapters[1], width, height, runner.actionDurations, true)
          actor.position.copy(p.position)
          actor.rotation.y = p.yaw
          runner.sample(p.action, p.actionTime, p.blend, p)
          camera.position.copy(p.camera)
          camera.clearViewOffset()
          camera.fov = p.fov
          camera.lookAt(p.target)
          camera.updateProjectionMatrix()
          const pixel = new Uint8Array(4), gl = renderer.getContext()
          const levels: DaylightDetail[] = forced ? [forced] : small ? ["light"] : ["full", "light"]
          for (const detail of levels) {
            const candidate = createCloisterDaylight(renderer, actor, runner, detail)
            let broken = false
            renderer.debug.onShaderError = (context, program, vertex, fragment) => {
              broken = true
              if (import.meta.env.DEV)
                console.error(context.getShaderInfoLog(vertex) || context.getShaderInfoLog(fragment) || context.getProgramInfoLog(program))
            }
            try {
              await renderer.compileAsync(candidate.scene, camera)
              if (disposed || abort.signal.aborted) return candidate.dispose()
              const paintOnce = () => {
                candidate.render(camera, { reveal: Infinity, curl: 1, space: 0, drift: 0, night: 0, glyph: 0, vision: 0, clock: 0,
                  motionBlur: 0, deltaSeconds: 0, reset: true }, null)
                // Reading a pixel back waits for the GPU to finish.
                gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel)
              }
              paintOnce()
              let started = performance.now()
              paintOnce()
              // Far too slow for either world: don't keep the visitor waiting.
              if (!forced && performance.now() - started > 160) {
                candidate.dispose()
                return
              }
              started = performance.now()
              for (let i = 0; i < 3; i++) paintOnce()
              const cost = (performance.now() - started) / 3
              if (!broken && (forced || cost < (detail === "full" ? 26 : 45))) {
                daylight = candidate
                // A globe can be turned all the way round; the flat drawing cannot.
                controls.maxPolarAngle = Math.PI - 0.1
                canvas.dataset.world = detail
                // Start near the resolution that will hold a steady frame rate.
                if (!forced && cost > 13) {
                  quality = Math.max(0.5, Math.sqrt(13 / cost))
                  applyPixelRatio()
                }
                return
              }
            } catch {
              // Fall through to a lighter world, and finally to ink.
            } finally {
              renderer.debug.onShaderError = null
            }
            candidate.dispose()
          }
        }
        const visibility = () => {
          if (document.hidden) {
            cancelAnimationFrame(frame)
            frame = 0
          } else if (wasHidden) {
            previous = 0
            resetBlur = true
            invalidate()
          }
          wasHidden = document.hidden
        }
        const fail = () => {
          if (disposed || abort.signal.aborted) return
          abort.abort()
          cancelAnimationFrame(frame)
          latest.current.onFailure("The film could not be displayed.")
        }
        const lost = (event: Event) => {
          event.preventDefault()
          fail()
        }
        controls.addEventListener("change", invalidate)
        canvas.addEventListener("keydown", keydown)
        canvas.addEventListener("webglcontextlost", lost)
        document.addEventListener("visibilitychange", visibility)
        window.addEventListener("pointermove", move)
        const observe = new ResizeObserver(resize)
        observe.observe(element)
        resize()
        sync.current = configure
        configure()
        // Development aid: window.__cloisterSeek = [segment, seconds], then call this.
        if (import.meta.env.DEV)
          Object.assign(window, {
            __cloisterDraw: invalidate,
            __cloisterQuality: () => ({ quality, ceiling, frameAverage }),
          })
        clean = () => {
          ready = false
          sync.current = null
          cancelAnimationFrame(frame)
          observe.disconnect()
          document.removeEventListener("visibilitychange", visibility)
          window.removeEventListener("pointermove", move)
          canvas.removeEventListener("keydown", keydown)
          canvas.removeEventListener("webglcontextlost", lost)
          controls.removeEventListener("change", invalidate)
          controls.dispose()
          timeline.dispose()
          runner?.dispose()
          setting?.dispose()
          chalk?.dispose()
          stones.dispose()
          ink.dispose()
          daylight?.dispose()
          drawing.dispose()
          renderer.dispose()
          renderer.forceContextLoss()
          canvas.remove()
        }
        const loaded = [0, 0, 0]
        const report = (index: number) => (fraction: number) => {
          loaded[index] = fraction
          if (!disposed)
            latest.current.onProgress?.(
              .04 + .84 * (loaded[0] * CLOISTER_BYTES + loaded[1] * RUNNER_BYTES + loaded[2] * CLOTH_BYTES) /
                (CLOISTER_BYTES + RUNNER_BYTES + CLOTH_BYTES),
            )
        }
        // Keep playing on the original skin if the optional cloth cache is unavailable.
        const cloth = loadCloth(abort.signal, report(2)).catch(() => undefined)
        Promise.all([
          loadCloisterEnvironment(scene, abort.signal, report(0)).then((value) => {
            if (disposed || abort.signal.aborted) value.dispose()
            else setting = value
          }),
          loadCloisterRunner(actor, abort.signal, report(1), cloth).then((value) => {
            if (disposed || abort.signal.aborted) value.dispose()
            else runner = value
          }),
        ])
          .then(async () => {
            if (disposed || abort.signal.aborted) return
            if (runner) {
              events = contacts(runner.footfalls, runner.actionDurations.run)
              chalk = createCloisterChalk(scene, events, runner.root)
            }
            latest.current.onProgress?.(.91)
            await renderer.compileAsync(scene, camera)
            if (disposed || abort.signal.aborted) return
            await chooseWorld()
            if (disposed || abort.signal.aborted) return
            latest.current.onProgress?.(.97)
            ready = true
            stateKey = ""
            orbitRevision = -1
            configure()
            // Paint before advertising readiness. The first interactive
            // frame can reuse the textures and compiled material variants.
            if (latest.current.phase === "loading" && !document.hidden) {
              cancelAnimationFrame(frame)
              draw(performance.now())
            }
            latest.current.onReady()
          })
          .catch(fail)
      } catch {
        clean()
        clean = () => {}
        if (!disposed) latest.current.onFailure("3D graphics are unavailable.")
      }
    })
    return () => {
      disposed = true
      abort.abort()
      clean()
    }
  }, [])

  return <div ref={host} className="cloister-stage" />
}
