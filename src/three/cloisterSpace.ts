import { MathUtils, Vector3 } from "three"

// The film ends in space. The courtyard has closed into a little planet with
// 李 at its pole; the lens looks down on it from just off that pole.
export const PLANET_RADIUS = 14
export const AERIAL_TARGET = new Vector3(.7, -PLANET_RADIUS, 7.9)
export const AERIAL_DIRECTION = new Vector3(0, .9, .436).normalize()
export const AERIAL_FOV = 38
/** Far enough to hold the planet and its towers, also on a tall phone. */
export const aerialDistance = (aspect: number) => Math.max(66, 56 / aspect)

// All measurements are in the drawing's world coordinates (metres, Y up).
// These same stone edges determine both the rendered scenery and the foot path.
export const stones = {
  parapet: { x: -14.21, z: -4.32, width: 1.98, depth: 5.28, height: 7.38 },
  bench: { x: 13.95, z: 8.35, width: 1.7, depth: 0.46, height: 0.87 },
  walk: { x: 4.55, z: 1.6, width: 11.1, depth: 1.34, height: 1 },
  landing: { x: -5.5, z: 1.6, width: 5.3, depth: 1.34, height: 1 },
}

type Key = readonly [second: number, x: number, y: number, z: number]
export type Track = readonly Key[]
// A monotonic cubic: a curve may turn a corner, but never overshoots a key
// into a column, down through a stone, or past a planted hand.
export function along(keys: Track, t: number, out: Vector3) {
  if (t <= keys[0][0]) return out.set(keys[0][1], keys[0][2], keys[0][3])
  const last = keys[keys.length - 1]
  if (t >= last[0]) return out.set(last[1], last[2], last[3])
  let i = 0
  while (i + 1 < keys.length - 1 && t > keys[i + 1][0]) i++
  const a = keys[i],
    b = keys[i + 1],
    dt = b[0] - a[0],
    u = (t - a[0]) / dt
  const slope = (j: number, d: 1 | 2 | 3) => {
    if (j === 0) return (keys[1][d] - keys[0][d]) / (keys[1][0] - keys[0][0])
    if (j === keys.length - 1)
      return (last[d] - keys[j - 1][d]) / (last[0] - keys[j - 1][0])
    const l = (keys[j][d] - keys[j - 1][d]) / (keys[j][0] - keys[j - 1][0])
    const r = (keys[j + 1][d] - keys[j][d]) / (keys[j + 1][0] - keys[j][0])
    return l * r <= 0 ? 0 : (2 * l * r) / (l + r)
  }
  const value = (d: 1 | 2 | 3) =>
    (1 - u) ** 2 * ((1 + 2 * u) * a[d] + u * dt * slope(i, d)) +
    u * u * ((3 - 2 * u) * b[d] + (u - 1) * dt * slope(i + 1, d))
  return out.set(value(1), value(2), value(3))
}
