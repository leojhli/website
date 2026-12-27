import assert from "node:assert/strict"
import { after, before, test } from "node:test"
import { createServer } from "vite"
import { Box3, MeshBasicMaterial, PerspectiveCamera, PlaneGeometry, Vector3 } from "three"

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
  ["stone", "paving", "leaf", "shade", "tile"].map(name => [name, new MeshBasicMaterial()]))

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

test("the ground closes over the run, opens for the landing and ends as a planet", () => {
  const curl = t => film.worldAt(t).curl
  assert.equal(curl(4.4), 0, "the first chapter stands on flat ground")
  assert.equal(curl(10.5), 1)
  const end = film.playbackClock(film.screenMarks.at(-1))
  assert.equal(curl(end), -1)
  assert.equal(film.worldAt(end).space, 1)
  let last = curl(0)
  for (let t = 0; t <= end; t += 1 / 60) {
    assert.ok(Math.abs(curl(t) - last) < .06, `the ground snaps at ${t.toFixed(2)}`)
    last = curl(t)
  }
})

test("the pull-back is over before every chapter and keeps the runner in the picture", () => {
  for (const aspect of [16 / 9, 390 / 844]) {
    const sample = film.createFilm()
    for (const t of [4.4, 7.2, 12.08]) assert.equal(film.pullBack({}, t, aspect), 0)
    for (let t = 9.5; t < 10.75; t += .05) {
      const p = sample(lengths.reduce((n, d, i) => t >= lengths.slice(0, i + 1).reduce((a, b) => a + b, 0) ? i + 1 : n, 0),
        t - lengths.reduce((sum, d) => t >= sum + d ? sum + d : sum, 0), aspect, new Proxy({}, { get: () => 1.7 }), true)
      assert.ok(film.pullBack(p, t, aspect) > .99)
      const lens = new PerspectiveCamera(p.fov, aspect)
      lens.position.copy(p.camera)
      lens.lookAt(p.target)
      lens.updateMatrixWorld()
      const seen = p.position.clone().setY(p.position.y + .9).project(lens)
      assert.ok(Math.abs(seen.x) < .85 && Math.abs(seen.y) < .85, `${aspect} ${t.toFixed(2)}: ${seen.x.toFixed(2)}, ${seen.y.toFixed(2)}`)
    }
  }
})

test("the laps start where the film leaves him and stay on open paving", async () => {
  const { lapOfThePlanet } = await server.ssrLoadModule("/src/three/cloisterLaps.ts")
  const from = new Vector3(-6.6, 1, 1.6)
  assert.ok(lapOfThePlanet(0, from).position.distanceTo(from) < 1e-6)
  let last = from.clone()
  for (let t = 0; t < 30; t += 1 / 30) {
    const { position, yaw } = lapOfThePlanet(t, from)
    assert.ok(position.distanceTo(last) < .4, `he jumps at ${t.toFixed(2)}`)
    assert.ok(Number.isFinite(yaw))
    if (t > 1) for (const s of Object.values(space.stones))
      assert.ok(Math.abs(position.x - s.x) > s.width / 2 || Math.abs(position.z - s.z) > s.depth / 2 + .2, "he runs through a stone")
    last = position.clone()
  }
})

test("long edges are cut for the fold without changing the surface", () => {
  const plane = new PlaneGeometry(10, 6).rotateX(-Math.PI / 2).toNonIndexed()
  const cut = courtyard.supple(plane, 1.4)
  const p = cut.attributes.position, a = new Vector3(), b = new Vector3(), c = new Vector3()
  let area = 0
  for (let i = 0; i < p.count; i += 3) {
    a.fromBufferAttribute(p, i); b.fromBufferAttribute(p, i + 1); c.fromBufferAttribute(p, i + 2)
    assert.ok(Math.max(a.distanceTo(b), b.distanceTo(c), c.distanceTo(a)) <= 1.4)
    area += b.sub(a).cross(c.sub(a)).length() / 2
  }
  assert.ok(Math.abs(area - 60) < 1e-3)
})
