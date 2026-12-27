import assert from "node:assert/strict"
import { after, before, test } from "node:test"
import { createServer } from "vite"
import { Box3, MeshBasicMaterial, Vector3 } from "three"

let server, film, courtyard, space, drop, lengths
before(async () => {
  server = await createServer({ server: { middlewareMode: true }, logLevel: "silent" })
  film = await server.ssrLoadModule("/src/three/cloisterFilm.ts")
  courtyard = await server.ssrLoadModule("/src/three/cloisterCourtyard.ts")
  space = await server.ssrLoadModule("/src/three/cloisterSpace.ts")
  ;({ drop } = await server.ssrLoadModule("/src/three/cloisterCourse.ts"))
  ;({ CLOISTER_SEGMENT_DURATIONS: lengths } = await server.ssrLoadModule("/src/three/cloisterTimeline.ts"))
})
after(() => server?.close())

const materials = () => Object.fromEntries(
  ["stone", "paving", "leaf", "shade"].map(name => [name, new MeshBasicMaterial()]))

test("the world stays drawn until the landing, then turns to stone once and stays", () => {
  assert.equal(film.worldAt(0).reveal, 0)
  assert.equal(film.worldAt(drop.landing).reveal, 0)
  let last = 0
  for (let t = drop.landing; t < 18; t += 1 / 60) {
    const { reveal } = film.worldAt(t)
    assert.ok(reveal >= last, `the stone retreats at ${t}`)
    last = reveal
  }
  assert.equal(film.worldAt(4.4).reveal, Infinity, "the first chapter is read in finished stone")
})

test("night and 李 belong to the crane alone and finish with the film", () => {
  const end = film.screenMarks.at(-1)
  assert.ok(end < 18.5, "the picture ends before the music does")
  for (const t of [0, 5, 10, 13]) assert.deepEqual([film.worldAt(t).night, film.worldAt(t).glyph], [0, 0])
  assert.equal(film.worldAt(end).night, 1)
  assert.equal(film.worldAt(end).glyph, 1)
})

test("no tree comes between the lens and the runner", () => {
  const lens = new Vector3()
  for (const aspect of [16 / 9, 390 / 844]) {
    const sample = film.createFilm()
    for (const [segment, duration] of lengths.entries()) for (let t = 0; t <= duration; t += 1 / 30) {
      const p = sample(segment, t, aspect, new Proxy({}, { get: () => 1.7 }), true)
      for (const [x, z, radius, height] of courtyard.trees) for (let k = 0; k <= 1; k += .02) {
        lens.copy(p.camera).lerp(new Vector3(p.position.x, p.position.y + 1, p.position.z), k)
        const across = Math.hypot(lens.x - x, lens.z - z)
        assert.ok(Math.hypot(across, lens.y - height) > radius && (across > .3 || lens.y > height),
          `a tree at ${x}, ${z} hides him in shot ${segment} at ${t.toFixed(2)}`)
      }
    }
  }
})

test("the light detail keeps the same courtyard with less geometry", () => {
  const count = root => {
    let total = 0
    root.traverse(o => {
      if (o.isMesh) total += (o.geometry.index?.count ?? o.geometry.attributes.position.count) / 3 * (o.isInstancedMesh ? o.count : 1)
    })
    return total
  }
  const full = courtyard.buildCourtyard(materials(), 1), light = courtyard.buildCourtyard(materials(), .35)
  assert.ok(count(light.root) < count(full.root))
  full.root.traverse(o => {
    if (o.isMesh) for (const v of o.geometry.attributes.position.array) if (!Number.isFinite(v)) assert.fail("broken geometry")
  })
  for (const world of [full, light]) { world.setGlyph(.5); world.setGlyph(1); world.dispose() }
})

test("李 lies inside the closing frame on wide and tall screens", () => {
  const { x, z, height } = courtyard.glyphPlace
  for (const aspect of [21 / 9, 16 / 9, 390 / 844]) {
    const half = space.aerialDistance(aspect) * Math.tan(space.AERIAL_FOV * Math.PI / 360)
    const frame = new Box3(
      new Vector3(space.AERIAL_TARGET.x - half * aspect, -1, space.AERIAL_TARGET.z - half),
      new Vector3(space.AERIAL_TARGET.x + half * aspect, 1, space.AERIAL_TARGET.z + half))
    assert.ok(frame.containsBox(new Box3(
      new Vector3(x - height * .4, 0, z - height / 2), new Vector3(x + height * .4, 0, z + height / 2))), `aspect ${aspect}`)
  }
})
