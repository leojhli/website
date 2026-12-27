import { Vector3 } from "three"
import { glyphPlace } from "./cloisterCourtyard"

// An oval of open paving around 李, inside the walls and clear of the stones.
const across = 5.3, deep = 5.3, centre = { x: glyphPlace.x, z: glyphPlace.z + .3 }
const speed = 5.2
const position = new Vector3(), next = new Vector3()

const oval = (angle: number, out: Vector3) =>
  out.set(centre.x + across * Math.cos(angle), 0, centre.z + deep * Math.sin(angle))

/**
 * Where the runner is after `seconds` on the little planet. He hops down from
 * the stone where the film leaves him, joins the oval and never stops.
 */
export function lapOfThePlanet(seconds: number, from: Vector3) {
  const start = Math.atan2(from.z - centre.z, from.x - centre.x) - .5
  const at = (t: number, out: Vector3) => {
    const approach = .9
    oval(start - Math.max(0, t - approach) * speed / across, out)
    if (t < approach) {
      const u = Math.max(0, t / approach)
      out.lerpVectors(from, out, u)
      out.y = from.y * (1 - u * u) + .5 * u * (1 - u)
    }
    return out
  }
  at(seconds, position)
  at(seconds + .03, next)
  return { position, yaw: Math.atan2(next.x - position.x, next.z - position.z) }
}
