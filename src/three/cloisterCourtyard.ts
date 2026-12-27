import * as THREE from "three"
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js"
import { monogramParts } from "../content/monogram"
import { stones } from "./cloisterSpace"

/**
 * The solid courtyard behind the ink. Every wall, bay and tree stands where
 * the drawing of Santes Creus puts it, so the stone fits under its own lines.
 * Metres, Y up, garden side of a wall facing +Z before it is turned.
 */
export type CourtyardMaterials = {
  stone: THREE.Material
  paving: THREE.Material
  leaf: THREE.Material
  shade: THREE.Material
  tile: THREE.Material
  /** Teaches an unlit material to follow the folding ground. */
  fold?: (material: THREE.Material) => void
}

export type Courtyard = {
  root: THREE.Group
  /** Light each stroke of 李, 0 to 1, in the order it is written. */
  setGlyph: (amount: number) => void
  /** Lamps in the windows of the town, 0 to 1. */
  setWindows: (amount: number) => void
  dispose: () => void
}

/** Centre and height of 李 on the courtyard floor. */
export const glyphPlace = { x: 0.7, z: 7.9, height: 9.4 }
const strokeOrder = ["upper-left", "upper-right", "dot", "left-leg", "right-leg", "lower-hook", "counter"]

const plain = (geometry: THREE.BufferGeometry) => {
  const g = geometry.index ? geometry.toNonIndexed() : geometry
  if (g !== geometry) geometry.dispose()
  for (const name of Object.keys(g.attributes))
    if (name !== "position" && name !== "normal") g.deleteAttribute(name)
  return g
}
const box = (w: number, h: number, d: number, x = 0, y = 0, z = 0) =>
  plain(new THREE.BoxGeometry(w, h, d).translate(x, y, z))
const post = (bottom: number, top: number, h: number, x: number, y: number, z: number) =>
  plain(new THREE.CylinderGeometry(top, bottom, h, 9, 1, true).translate(x, y + h / 2, z))
const turned = (profile: number[][], x: number, y: number, z: number) =>
  plain(new THREE.LatheGeometry(profile.map(([r, h]) => new THREE.Vector2(r, h)), 10).translate(x, y, z))
const diamond = (size: number, height: number, x: number, z: number) =>
  plain(new THREE.BoxGeometry(size, height, size).rotateY(Math.PI / 4).translate(x, height / 2, z))

/** A pointed arch from the left spring, over the apex, to the right spring. */
function arch(cx: number, spring: number, half: number, steps = 12) {
  const radius = 2 * half
  const points: THREE.Vector2[] = []
  for (let i = 0; i <= steps; i++) {
    const a = ((Math.PI / 3) * i) / steps
    points.push(new THREE.Vector2(cx + half - radius * Math.cos(a), spring + radius * Math.sin(a)))
  }
  for (let i = steps - 1; i >= 0; i--) {
    const a = ((Math.PI / 3) * i) / steps
    points.push(new THREE.Vector2(cx - half + radius * Math.cos(a), spring + radius * Math.sin(a)))
  }
  return points
}

/** The round lobes cut through the top of a window. */
function foil(cx: number, cy: number, r: number, lobes: number, turn: number) {
  const points: THREE.Vector2[] = []
  const half = Math.PI / 2 + (Math.PI / lobes) * 0.55
  for (let lobe = 0; lobe < lobes; lobe++) {
    const facing = turn + (lobe * 2 * Math.PI) / lobes
    for (let i = 0; i <= 8; i++) {
      const a = facing - half + (2 * half * i) / 8
      points.push(new THREE.Vector2(
        cx + 0.55 * r * Math.cos(facing) + 0.47 * r * Math.cos(a),
        cy + 0.55 * r * Math.sin(facing) + 0.47 * r * Math.sin(a),
      ))
    }
  }
  return new THREE.Path(points)
}

function slab(shape: THREE.Shape, depth: number, z: number, bevel = 0.03) {
  return plain(new THREE.ExtrudeGeometry(shape, {
    depth: depth - 2 * bevel, bevelEnabled: true, bevelSize: bevel,
    bevelThickness: bevel, bevelSegments: 1, bevelOffset: -bevel, curveSegments: 8,
  }).translate(0, 0, z - depth / 2 + bevel))
}

function moulding(cx: number, spring: number, half: number, width: number, depth: number, z: number, foot: number) {
  const point = (x: number, y: number) => new THREE.Vector2(x, y)
  return slab(new THREE.Shape([
    point(cx - half - width, foot), ...arch(cx, spring, half + width), point(cx + half + width, foot),
    point(cx + half, foot), ...arch(cx, spring, half).reverse(), point(cx - half, foot),
  ]), depth, z, 0.025)
}

/** One bay of the arcade: three lights under a pointed arch, and the pier on its left. */
export function arcadeBay(width: number, variant: number) {
  const point = (x: number, y: number) => new THREE.Vector2(x, y)
  const parts: THREE.BufferGeometry[] = []
  const opening = width / 2 - 0.42
  const spring = 3.72
  const wall = new THREE.Shape([
    point(-width / 2, 0.9), point(width / 2, 0.9), point(width / 2, 7), point(-width / 2, 7),
  ])
  wall.holes.push(new THREE.Path([point(-opening, 1), ...arch(0, spring, opening, 16), point(opening, 1)]))
  parts.push(
    slab(wall, 0.62, 0),
    moulding(0, spring, opening + 0.02, 0.13, 0.13, 0.33, 3.4),
    moulding(0, spring, opening - 0.13, 0.1, 0.44, 0, 3.3),
    moulding(0, spring, opening + 0.3, 0.07, 0.1, 0.34, 3.5),
  )

  // The tracery is a thin plate whose lower edge is the heads of the three lights.
  const light = opening / 3 - 0.055
  const centres = [(-2 * opening) / 3, 0, (2 * opening) / 3]
  const sill = 3.36
  const plate = [point(-opening - 0.05, sill)]
  for (const c of centres)
    plate.push(point(c - light, sill), ...arch(c, sill + 0.12, light, 8), point(c + light, sill))
  plate.push(point(opening + 0.05, sill), ...arch(0, spring, opening + 0.05, 16).reverse())
  const tracery = new THREE.Shape(plate)
  const scale = opening / 1.55
  const crown = sill + 0.12 + light * Math.sqrt(3)
  const lobes = variant % 2 ? 6 : 4
  tracery.holes.push(
    foil(0, crown + 0.82 * scale, 0.62 * scale, lobes, lobes === 4 ? Math.PI / 4 : 0),
    foil(-0.76 * scale, crown + 0.17 * scale, 0.33 * scale, 3, Math.PI / 2),
    foil(0.76 * scale, crown + 0.17 * scale, 0.33 * scale, 3, Math.PI / 2),
  )
  parts.push(slab(tracery, 0.2, 0, 0.035))
  for (const c of centres) parts.push(moulding(c, sill + 0.12, light - 0.01, 0.05, 0.27, 0, sill))

  // Paired colonettes with turned bases and capitals.
  for (const x of [-opening / 3, opening / 3, -opening + 0.08, opening - 0.08])
    for (const z of [-0.14, 0.14])
      parts.push(
        post(0.062, 0.058, 1.95, x, 1.2, z),
        turned([[0.058, 0], [0.075, 0.03], [0.07, 0.07], [0.085, 0.15], [0.13, 0.24], [0.15, 0.28], [0.15, 0.33], [0, 0.33]], x, 3.08, z),
        turned([[0.13, 0], [0.13, 0.06], [0.1, 0.1], [0.105, 0.14], [0.07, 0.2], [0.062, 0.23]], x, 1, z),
      )

  // Sill wall, footing, corbels and eaves.
  parts.push(
    box(width, 0.86, 0.7, 0, 0.43, 0), box(width, 0.12, 0.92, 0, 0.93, 0), box(width + 0.02, 0.5, 0.9, 0, -0.09, 0),
    box(width, 0.16, 0.86, 0, 6.92, 0.1), box(width, 0.14, 1.1, 0, 7.14, 0.2),
  )
  for (let i = 0; i < 6; i++) parts.push(box(0.17, 0.26, 0.3, width * ((i + 0.5) / 6 - 0.5), 6.72, 0.44))

  // The pier: a turned buttress behind five slender shafts.
  const left = -width / 2
  parts.push(box(0.7, 7.1, 0.78, left, 3.35, 0), diamond(0.62, 6.4, left, 0.52), diamond(0.9, 0.5, left, 0.55))
  for (const [x, z] of [[-0.4, 0.42], [0.4, 0.42], [0, 1.02], [-0.24, 0.8], [0.24, 0.8]])
    parts.push(
      post(0.085, 0.08, 6, left + x, 0.5, z),
      turned([[0.08, 0], [0.1, 0.04], [0.12, 0.16], [0.17, 0.28], [0.18, 0.36], [0, 0.36]], left + x, 3.05, z),
      turned([[0.16, 0], [0.16, 0.08], [0.1, 0.18], [0.085, 0.24]], left + x, 0.5, z),
    )
  const merged = mergeGeometries(parts)
  parts.forEach((part) => part.dispose())
  return merged
}

/** Cut every edge that runs further than `limit` along the ground, so long
 * walls and paving can follow a curve. Both sides of an edge cut it alike. */
export function supple(geometry: THREE.BufferGeometry, limit: number) {
  const { position, normal } = geometry.attributes
  const out: number[] = [], normals: number[] = []
  type Corner = number[]
  const corner = (i: number): Corner => [position.getX(i), position.getY(i), position.getZ(i),
    normal.getX(i), normal.getY(i), normal.getZ(i)]
  const work: Corner[][] = []
  for (let i = 0; i < position.count; i += 3) {
    work.push([corner(i), corner(i + 1), corner(i + 2)])
    while (work.length) {
      const [a, b, c] = work.pop()!
      const run = (p: Corner, q: Corner) => Math.hypot(p[0] - q[0], p[2] - q[2])
      const ab = run(a, b), bc = run(b, c), ca = run(c, a), longest = Math.max(ab, bc, ca)
      if (longest <= limit) {
        for (const p of [a, b, c]) {
          out.push(p[0], p[1], p[2])
          normals.push(p[3], p[4], p[5])
        }
        continue
      }
      const middle = (p: Corner, q: Corner) => p.map((value, k) => (value + q[k]) / 2)
      if (longest === ab) { const m = middle(a, b); work.push([a, m, c], [m, b, c]) }
      else if (longest === bc) { const m = middle(b, c); work.push([a, b, m], [a, m, c]) }
      else { const m = middle(c, a); work.push([a, b, m], [m, b, c]) }
    }
  }
  geometry.dispose()
  return new THREE.BufferGeometry()
    .setAttribute("position", new THREE.Float32BufferAttribute(out, 3))
    .setAttribute("normal", new THREE.Float32BufferAttribute(normals, 3))
}

/** Park-Miller: the same garden on every visit. */
function seeded(seed: number) {
  return () => {
    seed = (seed * 16807) % 2147483647
    return seed / 2147483647
  }
}

// Crown centre, radius and height, read off the drawing's own trees. The two that
// would stand between the lens and the runner are left out.
export const trees = [
  [-10.5, -6.6, 1.4, 3], [-10.7, -3.4, 1.25, 2.6], [-6.9, 0.2, 1.1, 2.7],
  [6.3, 11.7, 1.35, 3.1], [3.4, 0.3, 1.15, 2.9], [7.9, 0.3, 1.1, 2.8],
  [12.3, 0.3, 1.4, 2.8], [7.9, -6.5, 1.15, 2.8], [12.3, -6.6, 1.3, 2.8], [12.2, -3.4, 1.05, 2.6],
]
// Low hedges: centre x, z, width, depth. The middle stays open for 李.
const hedges = [
  [-8.4, -4, 0.5, 9], [-8.2, 4.3, 3, 0.6], [9.6, -3.5, 0.6, 8], [9.2, 6, 4.4, 0.6],
  [-8.2, 9.9, 3.4, 0.6], [9.2, 9.9, 4.4, 0.6],
]

export function buildCourtyard(materials: CourtyardMaterials, detail = 1): Courtyard {
  const root = new THREE.Group()
  root.name = "Santes Creus / lit stone"
  const owned: THREE.BufferGeometry[] = []
  const own = <T extends THREE.BufferGeometry>(geometry: T) => (owned.push(geometry), geometry)
  const instanced: THREE.InstancedMesh[] = []
  const add = (geometry: THREE.BufferGeometry, material: THREE.Material, parent: THREE.Object3D = root) => {
    const mesh = new THREE.Mesh(own(geometry), material)
    mesh.frustumCulled = false
    parent.add(mesh)
    return mesh
  }
  const instances = (geometry: THREE.BufferGeometry, material: THREE.Material, matrices: THREE.Matrix4[], parent: THREE.Object3D) => {
    const mesh = new THREE.InstancedMesh(geometry, material, matrices.length)
    matrices.forEach((matrix, i) => mesh.setMatrixAt(i, matrix))
    mesh.frustumCulled = false // The folding ground can carry it anywhere.
    instanced.push(mesh)
    parent.add(mesh)
  }

  // Every window in one mesh; its colour says how brightly each lamp burns.
  const panes: THREE.BufferGeometry[] = [], glow: number[] = []
  const flicker = seeded(31)
  function glaze(g: THREE.BufferGeometry) {
    const lit = flicker() < 0.72 ? 0.35 + 0.65 * flicker() : 0.02
    for (let i = 0; i < 6; i++) glow.push(lit, lit, lit)
    panes.push(g)
  }

  const bays = new Map<string, THREE.BufferGeometry>()
  function arcade(count: number, width: number, x: number, z: number, turn: number, roofed: boolean) {
    const wall = new THREE.Group()
    for (let variant = 0; variant < Math.min(2, count); variant++) {
      const key = `${width}/${variant}`
      if (!bays.has(key)) bays.set(key, own(supple(arcadeBay(width, variant), 1.4)))
      const places: THREE.Matrix4[] = []
      for (let i = variant; i < count; i += 2)
        places.push(new THREE.Matrix4().makeTranslation((i + 0.5) * width, 0, 0))
      instances(bays.get(key)!, materials.stone, places, wall)
    }
    if (roofed) {
      const roof = add(supple(box(count * width + 1, 0.16, 5, (count * width) / 2, 0, -2.2), 1.4), materials.tile, wall)
      roof.rotation.x = 0.12
      roof.position.y = 7.42
      // Skylights, lit once the town is.
      for (let i = 0; i < count * 2; i++) for (const back of [-1.5, -3.3]) {
        const g = new THREE.PlaneGeometry(0.55, 0.85).rotateX(-Math.PI / 2 + 0.12)
          .translate((i + 0.5) * (width / 2), 7.42 + 0.13 - back * 0.1205, back)
        glaze(plain(g.rotateY(turn).translate(x, 0, z)))
      }
    }
    wall.position.set(x, 0, z)
    wall.rotation.y = turn
    root.add(wall)
  }
  arcade(8, 3.95, 16.55, 15.55, Math.PI, true)
  arcade(8, 3.95, -14.95, -10.7, 0, true)
  arcade(7, 3.84, -14.75, 15.6, Math.PI / 2, true)
  arcade(7, 3.84, 16.35, -11.1, -Math.PI / 2, true)

  // The six-sided fountain house in the corner of the garden.
  const house = { x: -1.4, z: -5.1, radius: 4.4 }
  for (let i = 0; i < 6; i++) {
    const corner = (k: number) => {
      const a = Math.PI / 6 + (k * Math.PI) / 3
      return [house.x + house.radius * Math.cos(a), house.z - house.radius * Math.sin(a)]
    }
    const [ax, az] = corner(i), [bx, bz] = corner(i + 1)
    arcade(1, house.radius, bx, bz, Math.atan2(bz - az, ax - bx), false)
  }
  add(supple(plain(new THREE.ConeGeometry(5.3, 2.6, 6).rotateY(Math.PI / 3).translate(house.x, 8.4, house.z)), 1.4), materials.tile)

  add(supple(plain(new THREE.CircleGeometry(46, 48).rotateX(-Math.PI / 2)
    .translate(glyphPlace.x, 0, glyphPlace.z)), 1.4), materials.paving)
  for (const s of Object.values(stones)) {
    add(supple(box(s.width - 0.1, s.height, s.depth - 0.1, s.x, s.height / 2 - 0.06, s.z), 1.4), materials.stone)
    add(supple(box(s.width, 0.12, s.depth, s.x, s.height - 0.06, s.z), 1.4), materials.stone)
  }

  // Foliage: a dark core under a shell of small folded leaves.
  const random = seeded(7)
  const leaf = own(new THREE.BufferGeometry().setAttribute("position", new THREE.Float32BufferAttribute(
    [-0.06, 0, 0, 0, 0.026, 0.012, 0.065, 0, 0, -0.06, 0, 0, 0.065, 0, 0, 0, -0.026, 0.012], 3)))
  leaf.computeVertexNormals()
  const at = new THREE.Vector3(), size = new THREE.Vector3(), spin = new THREE.Quaternion(), angles = new THREE.Euler()
  const grow = 1 / Math.sqrt(detail)
  function shell(count: number, place: (out: THREE.Vector3) => void) {
    const leaves: THREE.Matrix4[] = []
    for (let i = 0; i < count * detail; i++) {
      place(at)
      spin.setFromEuler(angles.set(random() * 6.28, random() * 6.28, random() * 6.28))
      leaves.push(new THREE.Matrix4().compose(at, spin, size.setScalar(grow * (0.75 + 0.75 * random()))))
    }
    instances(leaf, materials.leaf, leaves, root)
  }
  for (const [x, z, radius, height] of trees) {
    add(plain(new THREE.IcosahedronGeometry(radius * 0.84, 2).scale(1, 0.75, 1).translate(x, height, z)), materials.shade)
    add(post(0.11, 0.07, height, x, 0, z), materials.shade)
    shell(6000, (out) => {
      out.set(random() * 2 - 1, random() * 2 - 1, random() * 2 - 1).normalize()
        .multiplyScalar(radius * (0.8 + 0.24 * random()))
      out.set(out.x + x, out.y * 0.78 + height, out.z + z)
    })
  }
  for (const [x, z, width, depth] of hedges) {
    add(supple(box(width * 0.96, 0.68, depth * 0.94, x, 0.34, z), 1.4), materials.shade)
    shell((1.5 * (width + depth) + width * depth) * 380, (out) => {
      out.set((random() - 0.5) * width, 0.75 * random(), (random() - 0.5) * depth)
      if (random() < 0.4) out.y = 0.7 + 0.07 * random()
      else if (random() < width / (width + depth)) out.z = ((random() < 0.5 ? -1 : 1) * depth) / 2
      else out.x = ((random() < 0.5 ? -1 : 1) * width) / 2
      out.x += x
      out.z += z
    })
  }

  // 李, laid in the paving as shallow channels with raised kerbs.
  const strokes = new Map<string, THREE.MeshBasicMaterial>()
  const [vx, vy, vw, vh] = [55, 31, 704, 1110]
  const scale = glyphPlace.height / vh
  const toFloor = (p: THREE.Vector2) => new THREE.Vector2(
    glyphPlace.x + (p.x - vx - vw / 2) * scale, glyphPlace.z + (p.y - vy - vh / 2) * scale)
  const kerbs: THREE.BufferGeometry[] = []
  for (const part of monogramParts) {
    const material = new THREE.MeshBasicMaterial({ color: 0x000000, side: THREE.DoubleSide, toneMapped: false })
    materials.fold?.(material)
    strokes.set(part.id, material)
    // The mark is straight-edged: an outline, then any holes.
    const [outline, ...holes] = part.d.split("Z").filter((loop) => loop.trim()).map((loop) => {
      const n = loop.match(/-?\d+(\.\d+)?/g)!.map(Number)
      return Array.from({ length: n.length / 2 }, (_, i) => toFloor(new THREE.Vector2(n[2 * i], n[2 * i + 1])))
    })
    const channel = new THREE.Shape(outline)
    channel.holes = holes.map((hole) => new THREE.Path(hole))
    add(supple(plain(new THREE.ShapeGeometry(channel).rotateX(Math.PI / 2).translate(0, 0.05, 0)), 0.7), material)
    for (const loop of [outline, ...holes])
      loop.forEach((a, i) => {
        const b = loop[(i + 1) % loop.length]
        const length = a.distanceTo(b)
        if (length < 0.01) return
        kerbs.push(box(length + 0.12, 0.3, 0.2)
          .rotateY(-Math.atan2(b.y - a.y, b.x - a.x))
          .translate((a.x + b.x) / 2, -0.02, (a.y + b.y) / 2))
      })
  }
  add(supple(mergeGeometries(kerbs), 0.7), materials.stone)
  kerbs.forEach((kerb) => kerb.dispose())

  // The town outside the walls: only its roofs show from the garden, until
  // the ground folds and it hangs overhead, then covers the planet.
  const walls: THREE.BufferGeometry[] = [], roofs: THREE.BufferGeometry[] = []
  function pane(x: number, y: number, z: number, turn: number, w: number, h: number) {
    glaze(plain(new THREE.PlaneGeometry(w, h).rotateY(turn).translate(x, y, z)))
  }
  function gable(w: number, h: number, d: number) {
    const shape = new THREE.Shape([new THREE.Vector2(-w / 2, 0), new THREE.Vector2(w / 2, 0), new THREE.Vector2(0, h)])
    return plain(new THREE.ExtrudeGeometry(shape, { depth: d, bevelEnabled: false }).translate(0, 0, -d / 2))
  }
  function home(x: number, z: number, w: number, h: number, d: number, turn: number) {
    const stand = (g: THREE.BufferGeometry) => g.rotateY(turn).translate(x, 0, z)
    walls.push(stand(box(w, h + 0.6, d, 0, h / 2 - 0.3, 0)))
    roofs.push(stand(gable(w + 0.5, w * 0.52, d + 0.4).translate(0, h, 0)))
    walls.push(stand(box(0.42, 1.5, 0.42, w * 0.24, h + w * 0.34, d * 0.22)))
    for (let floor = 0; floor + 1 < h / 1.6; floor++)
      for (const side of [0, 1, 2, 3]) {
        const across = side % 2 ? d : w, out = (side % 2 ? w : d) / 2 + 0.02
        const count = Math.max(1, Math.floor(across / 1.25))
        for (let i = 0; i < count; i++) {
          const u = ((i + 0.5) / count - 0.5) * across, a = turn + (side * Math.PI) / 2
          pane(x + u * Math.cos(a) + out * Math.sin(a), 1.25 + floor * 1.6, z - u * Math.sin(a) + out * Math.cos(a), a, 0.42, 0.72)
        }
      }
  }
  function belfry(x: number, z: number, w: number, h: number) {
    walls.push(box(w, h, w, x, h / 2, z), box(w + 0.5, 0.3, w + 0.5, x, h * 0.62, z), box(w + 0.6, 0.35, w + 0.6, x, h, z))
    roofs.push(plain(new THREE.ConeGeometry(w * 0.82, w * 1.5, 4).rotateY(Math.PI / 4).translate(x, h + w * 0.75 + 0.15, z)))
    for (let side = 0; side < 4; side++) for (const [y, tall] of [[h * 0.8, 1.9], [h * 0.4, 1]]) for (const u of [-0.22, 0.22]) {
      const a = (side * Math.PI) / 2
      pane(x + u * w * Math.cos(a) + (w / 2 + 0.02) * Math.sin(a), y, z - u * w * Math.sin(a) + (w / 2 + 0.02) * Math.cos(a), a, 0.6, tall)
    }
  }
  belfry(-9.5, -25, 3.4, 13.5)
  belfry(30, 3, 2.8, 11.5)
  belfry(-4, 31, 2.6, 10.5)
  const cypress = own(supple(plain(new THREE.ConeGeometry(0.62, 3.8, 7, 3).translate(0, 2, 0)), 1.4))
  const grove: THREE.Matrix4[] = []
  for (let gx = -8; gx <= 8; gx++) for (let gz = -8; gz <= 8; gz++) {
    const x = glyphPlace.x + gx * 5 + (random() - 0.5) * 1.5, z = glyphPlace.z + gz * 5 + (random() - 0.5) * 1.5
    const out = Math.hypot(x - glyphPlace.x, z - glyphPlace.z)
    const w = 2.5 + 1.1 * random(), h = 2.4 + 2.9 * random(), d = 2.8 + 1.4 * random()
    const turn = (random() < 0.5 ? 0 : Math.PI / 2) + (random() - 0.5) * 0.24, kind = random()
    const inside = x > -26 && x < 27.6 && z > -22 && z < 26.8
    const crowded = Math.hypot(x + 9.5, z + 25) < 4.2 || Math.hypot(x - 30, z - 3) < 4 || Math.hypot(x + 4, z - 31) < 4
    if (crowded || out > 41) continue
    if (inside) {
      // Between the cloister and the town, only cypresses.
      if (kind < 0.7 && (x < -20.5 || x > 22 || z < -16.6 || z > 21.2))
        grove.push(new THREE.Matrix4().makeScale(1, 0.7 + 0.5 * random(), 1).setPosition(x, 0, z))
      continue
    }
    if (kind < 0.8) home(x, z, w, h, d, turn)
    if (kind > 0.55) grove.push(new THREE.Matrix4().makeScale(1, 0.7 + 0.5 * random(), 1).setPosition(x + 2.4, 0, z + 2.3))
  }
  for (const [parts, material] of [[walls, materials.stone], [roofs, materials.tile]] as const) {
    add(supple(mergeGeometries(parts), 1.4), material)
    parts.forEach((part) => part.dispose())
  }
  instances(cypress, materials.shade, grove, root)
  const lamps = new THREE.MeshBasicMaterial({ color: 0x000000, vertexColors: true, toneMapped: false })
  materials.fold?.(lamps)
  add(mergeGeometries(panes).setAttribute("color", new THREE.Float32BufferAttribute(glow, 3)), lamps)
  panes.forEach((part) => part.dispose())
  const candle = new THREE.Color("#ff9a3c"), shut = new THREE.Color("#1a1512")

  const flame = new THREE.Color("#ffab4a")
  return {
    root,
    setGlyph(amount) {
      strokeOrder.forEach((id, i) => {
        const lit = THREE.MathUtils.smoothstep(amount * (strokeOrder.length + 0.6) - i, 0, 1.6)
        strokes.get(id)?.color.copy(flame).multiplyScalar(3.4 * lit)
      })
    },
    setWindows(amount) {
      lamps.color.copy(shut).lerp(candle, amount).multiplyScalar(0.4 + 2.4 * amount)
    },
    dispose() {
      lamps.dispose()
      root.removeFromParent()
      instanced.forEach((mesh) => mesh.dispose())
      owned.forEach((geometry) => geometry.dispose())
      strokes.forEach((material) => material.dispose())
      root.clear()
    },
  }
}
