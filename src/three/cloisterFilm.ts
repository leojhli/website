import { MathUtils, Vector3 } from "three"
import { AERIAL_DIRECTION, AERIAL_FOV, AERIAL_TARGET, aerialDistance, along, type Track } from "./cloisterSpace"
import { chapters, crane, createCourse, drop, end, positionAt, type FilmPose } from "./cloisterCourse"
import { CLOISTER_SEGMENT_DURATIONS as lengths } from "./cloisterTimeline"

export { CLOISTER_JUMP_WINDOW } from "./cloisterCourse"
export const CLOISTER_FINALE_DURATION = lengths[3]

// Reading stops are editorial choices, independent of the four motion
// clips. They can move without changing a stride, contact or cloth sample.
export const readingMarks = [0, 4.4, 7.2, 12.08, end] as const
// Screen seconds map to the choreography clock, shared by the character,
// camera, cloth, contacts and dust. Leave room to read the opening dive,
// accelerate down each straight and ease off for the vault and gap.
export const screenMarks = [0, 4.32, 6.70, 10.86, 17.9] as const
export const readingLengths = screenMarks.slice(1).map((at, i) => at - screenMarks[i])
const timing: Track = [
  [0, 0, 0, 0], [.62, drop.launch, 0, 0], [.97, .78, 0, 0],
  [1.46, 1.11, 0, 0], [1.71, 1.36, 0, 0], [2.15, drop.landing, 0, 0],
  [2.38, 2.06, 0, 0], [3.42, 3.34, 0, 0], [screenMarks[1], readingMarks[1], 0, 0],
  [4.81, 4.92, 0, 0], [5.86, 6.26, 0, 0], [6.42, 6.91, 0, 0],
  [screenMarks[2], readingMarks[2], 0, 0], [7.10, 7.64, 0, 0],
  [8.08, 8.88, 0, 0], [8.89, 9.75, 0, 0], [10, 11.18, 0, 0],
  [screenMarks[3], readingMarks[3], 0, 0], [11.65, 12.9, 0, 0],
  [12.18, crane, 0, 0], [screenMarks[4], end, 0, 0],
]
const timeSample = new Vector3()
export function playbackClock(seconds: number) {
  return along(timing, seconds, timeSample).x
}

const { smoothstep, lerp, clamp, degToRad } = MathUtils

/** What the world is made of at a moment of the film: the landing knocks the
 * drawing into stone, the run rolls the ground up over his head, and the last
 * climb opens it out, folds it the other way and leaves a planet at night.
 * `curl` is 1 with the world closed above him and -1 once it is a globe. */
export function worldAt(t: number) {
  const since = t - drop.landing
  const climb = clamp((t - crane) / (end - crane), 0, 1)
  return {
    curl: smoothstep(t, 4.5, 9.9) * (1 - smoothstep(t, 12.72, crane + .25)) - smoothstep(climb, .06, .72),
    space: smoothstep(climb, .16, .6),
    reveal: since <= 0 ? 0 : since > 2.4 ? Infinity : 3.5 * since + 9 * since ** 2.5,
    night: smoothstep(climb, .06, .62),
    glyph: smoothstep(climb, .55, .98),
  }
}
type Shot = {
  id: string
  // The dolly moves relative to a smoothed ground track. Height is absolute:
  // the runner can spring above the lens without dragging it up with him.
  dolly: Track
  // Seconds, vertical field of view, roll in degrees, height of the eye line.
  lens: Track
}
const shots: Shot[] = [
  {
    id: "west",
    dolly: [
      [0, 1.16, 1.24, -3.16], [.45, .58, 1.47, -2.58],
      [.78, .32, 2.38, -2.08], [1.17, .06, 3.69, -1.26], [1.36, -.43, 3.52, -.98],
    ],
    lens: [[0, 56, 1, .99], [.52, 61, -2, .98], [1.02, 52, -5, .85], [1.36, 62, 4, .79]],
  },
  {
    id: "arcade",
    dolly: [
      [1.36, 2.96, 2.52, 1.13], [1.82, 2.43, .42, -.48], [2.2, 1.36, 1.19, -1.93],
      [2.76, 1.22, 1.77, -2.08], [3.46, 1.26, 1.17, -2.64],
      [4.1, .27, .77, -2.86], [4.51, -.72, .53, -3.05],
    ],
    lens: [
      [1.36, 54, 3, .87], [1.84, 59, -.5, .76], [2.5, 64, -4, .95],
      [3.12, 51, -2, .92], [4.51, 45, 1, .92],
    ],
  },
  {
    id: "pursuit",
    dolly: [
      [4.51, -2.12, 1.26, -.76], [5.32, -2.02, 1.16, -.38],
      [5.94, -2.26, .70, -.53], [6.48, -1.32, 1.43, 1.65], [6.91, -1.53, 1.79, 2.35],
    ],
    lens: [[4.51, 57, -1, .91], [5.54, 65, 1.5, .9], [6.26, 59, -5.5, .71], [6.91, 53, -1, .99]],
  },
  {
    id: "rail",
    dolly: [
      [6.91, -2.72, .54, -1.67], [7.22, -2.62, .81, -.48], [7.64, -2.65, 1.05, .8],
      [8.08, -1.62, 1.73, 1.7], [8.46, -.73, 1.97, 2.13], [8.86, .62, 1.70, 2.29],
    ],
    lens: [[6.91, 51, -2, .93], [7.27, 46, 1, 1.16], [7.57, 52, 2.5, .82], [8.42, 61, -4, .91], [8.86, 49, -2, .92]],
  },
  {
    id: "step",
    dolly: [
      [8.86, -1.38, .61, 3.16], [9.32, -.46, 1.21, 2.52],
      [9.88, 1.51, 2.09, 1.92], [10.29, 2.13, 2.18, .69],
    ],
    lens: [[8.86, 50, .5, .91], [9.08, 49, -1.3, .94], [9.33, 46, -2.8, 1.36], [9.95, 54, 1.3, 1.86], [10.29, 57, 2.1, 1.92]],
  },
  {
    id: "crossing",
    dolly: [
      [10.29, 1.25, 1.21, 4.15], [10.94, .89, .63, 3.54],
      [11.34, .49, .32, 2.74], [11.99, -.7, .25, 2.25],
      [12.49, -2.24, .71, 2.21], [12.9, -3.34, 1.63, 2.01],
      [13.21, -3.1, 1.45, 1.53], [crane, -2.61, 1.78, 1.38],
    ],
    lens: [
      [10.29, 49, 1, 1.77], [11.08, 56, 2, 1.78], [11.67, 52, -.5, 2.21],
      [12.21, 48, -2.3, 2.38], [12.71, 50, -1, 2.07], [12.99, 48, 1.3, 1.7],
      [crane, 48, 0, 1.91],
    ],
  },
]

// A damped vertical kick is tied to contact, never to a render frame.
function impact(age: number) {
  if (age <= 0 || age >= .36) return 0
  return Math.sin(age * 32) * Math.exp(-11 * age) * (1 - smoothstep(age, .22, .36))
}

export function createFilm() {
  const body = createCourse()
  const position = new Vector3(), camera = new Vector3(), target = new Vector3()
  const pose: FilmPose = {
    position, camera, target, clock: 0, yaw: 0, action: "run", actionTime: 0,
    framing: 0, fov: 48, shotId: "", roll: 0, bank: 0, lean: 0,
    motionBlur: 0, aerialProgress: 0, flight: -1, air: 0,
  }
  const lens = new Vector3(), arm = new Vector3(), point = new Vector3()
  const finish = new Vector3(), centre = new Vector3()
  function track(t: number, out: Vector3) {
    // Symmetric look-ahead rounds the grip's path through the corners.
    // A small follow delay lets the runner pull ahead as he accelerates.
    out.set(0, 0, 0)
    for (let i = -3; i <= 3; i++) {
      const at = t + (.054 * i - .035) * smoothstep(t, 0, .26)
      out.addScaledVector(positionAt(at, point), (4 - Math.abs(i)) / 16)
    }
    out.y = 0
  }

  return (segment: number, seconds: number, aspect: number, durations: Record<string, number> = {}, continuous = false) => {
    const index = Number.isFinite(segment) ? clamp(Math.floor(segment), 0, 3) : 0
    const local = clamp(Number.isFinite(seconds) ? seconds : 0, 0, lengths[index])
    const t = chapters[index] + local
    const ratio = Number.isFinite(aspect) && aspect > 0 ? aspect : 1
    const wide = smoothstep(ratio, .56, 1.6)
    const narrow = 1 - wide
    const clearance = (1 + .37 * narrow) * Math.max(1, .475 / ratio)
    body(pose, t, durations)
    let cut = shots.length - 1
    while (cut && t < shots[cut].dolly[0][0]) cut--
    const shot = shots[cut]
    pose.shotId = shot.id
    const at = Math.min(t, crane)
    along(shot.dolly, at, arm)
    along(shot.lens, at, lens)
    track(at, camera)
    arm.x *= clearance
    arm.z *= clearance
    camera.add(arm)
    if (t < 1.36) camera.y += position.y
    pose.fov = lens.x + 7 * narrow
    pose.roll = degToRad(lens.y)
    // Track his chest, letting the floor and the horizon move independently.
    let height = t < drop.landing ? position.y : 0
    // Ease the lens to rest across touchdown. The body still hits the
    // ground on the beat, and the lens follows through for three frames.
    const settle = .05
    if (Math.abs(t - drop.landing) < settle) {
      const remaining = (drop.landing + settle - t) ** 2 / (4 * settle)
      height = positionAt(drop.landing - remaining, point).y
    }
    target.set(position.x, lens.z + height, position.z)
    const jolt = .125 * impact(t - drop.landing) + .04 * impact(t - 7.54) + .028 * impact(t - 9.31) + .095 * impact(t - 12.9)
    const live = 1 - smoothstep(t, 13.16, crane)
    camera.y += live * (.013 * Math.sin(t * 8.7) + .008 * Math.cos(t * 15)) - jolt
    camera.x += live * .022 * Math.sin(t * 5.5)
    target.y += live * .009 * Math.cos(t * 9) - jolt * .42
    pose.roll += live * .004 * Math.sin(4 * t) + jolt * .35

    // Follow the support foot through each bend. Translate lens and aim
    // together so the arches move past without shaking the horizon.
    if (pose.action === "run" && t < crane) {
      const chase = smoothstep(t, 2.12, 2.37) * (1 - smoothstep(t, 3.21, 3.65))
        + smoothstep(t, 4.67, 5.24) * (1 - smoothstep(t, 6.48, 6.83))
        + smoothstep(t, 7.7, 7.99) * (1 - smoothstep(t, 8.62, 8.9))
        + smoothstep(t, 9.82, 10.06) * (1 - smoothstep(t, 10.42, 10.85))
      const cycle = 2 * Math.PI * pose.actionTime / (durations.run || 2 / 3)
      const sway = .042 * chase * Math.sin(cycle)
      const lift = .025 * chase * Math.cos(2 * cycle + .61)
      point.set(sway * Math.cos(pose.yaw), lift, -sway * Math.sin(pose.yaw))
      camera.add(point)
      target.addScaledVector(point, .62)
      pose.roll += .009 * chase * Math.sin(cycle - .64)
    }

    // Consistent leftward travel. In chapter mode give the text its own
    // negative space, then return to the same moving composition.
    const nearestPause = Math.min(Math.abs(t - chapters[1]), Math.abs(t - chapters[2]), Math.abs(t - chapters[3]))
    const stage = continuous ? 0 : 1 - smoothstep(nearestPause, .04, .62)
    const lead = .068 + .056 * smoothstep(t, .2, 1.7) - .084 * smoothstep(t, 4.55, 5.26)
      + .06 * smoothstep(t, 6.35, 7) - .10 * smoothstep(t, 10.76, 12.77)
    pose.framing = wide * lerp(lead, .236, stage)
    // On tall phones, pull back along the optical axis and centre the
    // full reach as the arms open over the garden.
    if (cut === 0) {
      const spread = smoothstep(t, .39, .92) * (1 - smoothstep(t, 1.14, 1.60))
      const room = spread * (1 - smoothstep(ratio, .38, .66))
      camera.lerp(target, -.34 * room)
      pose.framing += .045 * room
    }
    pose.motionBlur = lerp(.46, 1, pose.air)
    pose.aerialProgress = 0
    if (t >= crane) {
      const u = clamp((t - crane) / (end - crane), 0, 1)
      const q = u * u * (3 - 2 * u)
      // Rise immediately above the landing, then arc out over the garden.
      // Matching the final orbit target and roll avoids a handover snap.
      finish.copy(AERIAL_DIRECTION).multiplyScalar(aerialDistance(ratio)).add(AERIAL_TARGET)
      centre.copy(camera)
      const arc = q * (1 - q)
      camera.lerpVectors(centre, finish, q)
      camera.x -= arc * 14
      camera.y += arc * 8
      target.lerp(AERIAL_TARGET, smoothstep(u, .14, .8))
      pose.fov = lerp(pose.fov, AERIAL_FOV, q)
      pose.aerialProgress = q
      pose.motionBlur = .69 * (1 - smoothstep(u, .12, .86))
      pose.air = .24 + .65 * Math.sin(q * Math.PI)
    }
    if (!continuous && local === lengths[index]) pose.motionBlur = 0
    return pose
  }
}

/**
 * With the stone world on, the lens falls back across the garden while he runs
 * the wall, wide enough to see the town hanging over his head. Returns how far
 * the shot has pulled back, 0 to 1.
 */
export function pullBack(pose: FilmPose, t: number, aspect: number) {
  const amount = smoothstep(t, 8.75, 9.5) * (1 - smoothstep(t, 10.75, 11.6))
  if (!amount) return 0
  const { camera, target, position } = pose
  const eased = amount * amount * (3 - 2 * amount)
  const tall = 1 - smoothstep(aspect, .56, 1.6)
  camera.lerp(overhead.set(position.x * (.75 + .25 * tall) - .8, .8, 6.5 + .6 * tall), eased)
  target.lerp(overhead.set(position.x * (.8 + .2 * tall) - .4, position.y + 4 - tall, position.z), eased)
  pose.fov = lerp(pose.fov, 86, eased)
  pose.roll *= 1 - eased
  pose.framing *= 1 - eased
  return eased
}
const overhead = new Vector3()

/** Compose the stops on the same film clock as the uninterrupted cut. */
export function createScreening() {
  const film = createFilm()
  const offset = new Vector3()
  const frames = [
    // offset from runner, lens target, field of view, roll, horizontal lead
    [1.19, .65, -2.22, .93, 51, 2.5, .225],
    [-2.75, 1.26, -.47, 1.035, 48, -2.4, .224],
    [-.88, .12, 2.21, .96, 50, 4.6, .218],
  ]
  return (t: number, width: number, height: number, durations: Record<string,number>, continuous: boolean) => {
    let index = 3
    while (index && t < chapters[index]) index--
    const aspect = width / height
    const pose = film(index, t - chapters[index], aspect, durations, true)
    let rise = 0
    if (!continuous) {
      for (let i = 0; i < frames.length; i++) {
        const time = t - readingMarks[i + 1]
        // Hold the tracking angle across the first cut on resume. The
        // rail, in contrast, gets a clean cut before we come to rest.
        const hold = i === 0 && time > 0 ? .11 : 0
        const ease = time > 0 ? .8 : i === 1 ? .29 : .86
        const weight = 1 - smoothstep(Math.abs(time), hold, ease)
        if (!weight) continue
        const [x,y,z,aim,fov,roll,lead] = frames[i]
        const portrait = width <= 800 && aspect < 1.22
        const compact = portrait && i === 2 ? 1 - smoothstep(height, 560, 780) : 0
        const clearance = portrait ? Math.max(1.48 + .52 * compact, .82 / aspect) : Math.max(1, 1.49 / aspect)
        // Swing around the runner at a controlled radius. A straight
        // line between the two camera positions cuts through the stride.
        offset.subVectors(pose.camera, pose.position)
        const angle = Math.atan2(offset.x, offset.z)
        const delta = Math.atan2(x, z) - angle
        const turn = angle + weight * Math.atan2(Math.sin(delta), Math.cos(delta))
        const radius = lerp(Math.hypot(offset.x, offset.z), Math.hypot(x, z) * clearance, weight)
        pose.camera.set(radius * Math.sin(turn), lerp(offset.y, y, weight), radius * Math.cos(turn))
        pose.camera.add(pose.position)
        pose.target.y = lerp(pose.target.y, pose.position.y + aim, weight)
        pose.fov = lerp(pose.fov, fov + (portrait ? 7 : 0), weight)
        pose.roll = lerp(pose.roll, degToRad(roll), weight)
        pose.framing = lerp(pose.framing, portrait ? 0 : lead, weight)
        rise = portrait ? (.08 - .046 * compact) * weight : 0
        pose.motionBlur *= 1 - weight
      }
    }
    return { pose, rise }
  }
}
