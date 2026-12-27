import * as THREE from "three"
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js"
import { applyCloisterSilhouette } from "./cloisterSilhouette"
import { createLeapClip } from "./cloisterLeap"
import { createFlightPose } from "./cloisterFlight"
import { along, stones, type Track } from "./cloisterSpace"
import { exitFoot, scabbard, stepFoot, vaultFoot } from "./cloisterControls"
import { smoothMotion } from "./cloisterMotion"
import { attachCloth, type ClothMotion } from "./cloisterCloth"
import { readBytes } from "./fetchProgress"

export const RUNNER_BYTES = 1_712_440

export type RunnerBlend = {
  action: string
  time: number
  weight: number
}

export type RunnerMotion = { bank: number; lean: number; flight?: number; clock?: number }

const looping = new Set(["run", "jog", "idle", "jump"])

/** A seekable pose on a skinned character. The caller owns travel and heading. */
export async function loadCloisterRunner(
  parent: THREE.Group,
  signal?: AbortSignal,
  onProgress?: (fraction: number) => void,
  clothMotion?: Promise<ClothMotion | undefined>,
) {
  const response = await fetch("/models/cloister/altair.glb", { signal })
  if (!response.ok) throw new Error("The runner could not be loaded.")
  const bytes = await readBytes(response, RUNNER_BYTES, onProgress)
  signal?.throwIfAborted()

  const { scene, animations } = await new GLTFLoader().parseAsync(bytes, "")
  animations.push(createLeapClip(scene, animations))
  const root = new THREE.Group()
  root.name = "Altaïr"
  scene.name = "Rig"
  // The authored mesh faces +Z. Stage headings use -Z. Normalizing the
  // child keeps the public root free for world-space choreography.
  scene.rotation.y = Math.PI
  const standing = new THREE.Box3().setFromObject(scene, true)
  const scale = 1.8 / (standing.max.y - standing.min.y)
  scene.scale.setScalar(scale)
  scene.position.y = -standing.min.y * scale
  // Pivot around the hips instead of the soles during the dive.
  const turn = new THREE.Group()
  const pivot = .89
  const rotation = new THREE.Vector3()
  root.add(turn)
  turn.add(scene)

  const geometries = new Set<THREE.BufferGeometry>()
  const materials = new Set<THREE.Material>()
  const skeletons = new Set<THREE.Skeleton>()
  scene.traverse((object) => {
    const mesh = object as THREE.SkinnedMesh
    if (!mesh.isMesh) return
    // The static bind-pose bounds do not contain the vault's extending arms.
    mesh.frustumCulled = false
    geometries.add(mesh.geometry)
    if (mesh.isSkinnedMesh) skeletons.add(mesh.skeleton)
    for (const material of Array.isArray(mesh.material)
      ? mesh.material
      : [mesh.material]) {
      material.toneMapped = false
      materials.add(material)
    }
  })
  const curves = await clothMotion
  const cloth = curves && attachCloth(scene, curves)
  const belt = beltSwing(scene)
  skeletons.add(belt.skeleton)
  const silhouette = applyCloisterSilhouette(scene)

  const mixer = new THREE.AnimationMixer(scene)
  const actions = new Map<string, THREE.AnimationAction>()
  for (const clip of animations) {
    smoothMotion(clip)
    const action = mixer.clipAction(clip)
    action.setLoop(THREE.LoopOnce, 1)
    action.clampWhenFinished = true
    action.play()
    action.paused = true
    action.enabled = false
    actions.set(clip.name, action)
  }
  const clips = [...actions.keys()]
  const actionDurations: Record<string, number> = Object.fromEntries(
    animations.map((clip) => [clip.name, clip.duration]),
  )
  let disposed = false
  // Clip seconds at which each boot is lowest in the run cycle. Footstep
  // sounds are timed from these, so they follow the stride at any speed.
  const footfalls: number[] = []
  const run = actions.get("run")
  const feet = ["ball_l", "ball_r"].map((name) => scene.getObjectByName(name))
  if (run && feet.every(Boolean)) {
    const lowest = feet.map(() => ({ y: Infinity, time: 0 }))
    const point = new THREE.Vector3()
    const length = run.getClip().duration
    run.enabled = true
    run.setEffectiveWeight(1)
    for (let i = 0; i < 48; i++) {
      run.time = (i / 48) * length
      mixer.update(0)
      scene.updateMatrixWorld(true)
      feet.forEach((foot, index) => {
        const y = foot!.getWorldPosition(point).y
        if (y < lowest[index].y) lowest[index] = { y, time: run.time }
      })
    }
    run.enabled = false
    footfalls.push(...lowest.map((entry) => entry.time))
  }
  const flight = createFlightPose(scene)
  const plant = railPlant(scene)
  const baseY = scene.position.y
  const neck = scene.getObjectByName("neck_01")
  const neckPose = new THREE.Quaternion()
  const up = new THREE.Vector3(0, 1, 0)
  const torso = scene.getObjectByName("spine_01")
  const unbankedTorso = torso?.quaternion.clone()
  const frameRotation = new THREE.Quaternion()
  const parentRotation = new THREE.Quaternion()
  const bodyTilt = new THREE.Quaternion()
  const leanRotation = new THREE.Quaternion()
  const forwardAxis = new THREE.Vector3(0, 0, 1)
  const lateralAxis = new THREE.Vector3(1, 0, 0)
  let torsoAdjusted = false
  function configure(name: string, time: number, weight: number) {
    const action = actions.get(name)
    if (!action || weight <= 0) return
    const duration = action.getClip().duration
    const t = Math.max(0, Number.isFinite(time) ? time : 0)
    action.enabled = true
    action.time = looping.has(name) ? t % duration : Math.min(t, duration)
    action.setEffectiveWeight(weight)
  }
  function sample(name: string, time: number, blend?: RunnerBlend, motion?: RunnerMotion) {
    if (disposed) return
    // Some source clips leave this spine joint at its bind pose. Restore the
    // previous unmodified sample before mixing so repeated seeks cannot bank
    // farther on each call, including when moving between tracked/untracked clips.
    if (torsoAdjusted && torso && unbankedTorso) {
      torso.quaternion.copy(unbankedTorso)
      neck?.quaternion.copy(neckPose)
    }
    cloth?.sample(motion?.clock ?? 0)
    torsoAdjusted = false
    flight.restore()
    plant.restore()
    const clock = motion?.clock ?? 0
    scene.position.y = baseY + soleLift(clock)
    if (clock > .68 && clock < 1.81) {
      along(somersault, clock, rotation)
      turn.rotation.set(-rotation.x, 0, rotation.y, "ZXY")
      turn.position.set(0, -pivot, 0).applyQuaternion(turn.quaternion)
      turn.position.y += pivot
    } else {
      turn.rotation.set(0, 0, 0)
      turn.position.set(0, 0, 0)
    }
    for (const a of actions.values()) a.enabled = false
    const primary = actions.has(name) ? name : "idle"
    const mix =
      blend && actions.has(blend.action) && blend.action !== primary
        ? THREE.MathUtils.clamp(blend.weight, 0, 1)
        : 0
    configure(primary, time, 1 - mix)
    if (blend && mix > 0) configure(blend.action, blend.time, mix)
    mixer.update(0)
    flight.apply(motion?.flight ?? -1)
    plant.apply(motion?.clock ?? 0)
    belt.sample(motion?.clock ?? 0)
    if (torso && unbankedTorso && motion && (primary === "run" || primary === "jog")) {
      const bank = Number.isFinite(motion.bank) ? THREE.MathUtils.clamp(motion.bank, -.12, .12) : 0
      const lean = Number.isFinite(motion.lean) ? THREE.MathUtils.clamp(motion.lean, -.045, .045) : 0
      if (bank || lean) {
        unbankedTorso.copy(torso.quaternion)
        // Keep the lower body planted. Bend through the spine and lead
        // the turn with the eyes, counter-rolling the head to stay level.
        scene.getWorldQuaternion(frameRotation)
        torso.parent!.getWorldQuaternion(parentRotation)
        bodyTilt.setFromAxisAngle(forwardAxis, bank * 1.72)
        leanRotation.setFromAxisAngle(lateralAxis, lean)
        bodyTilt.multiply(leanRotation)
        bodyTilt.premultiply(frameRotation).multiply(frameRotation.invert())
        bodyTilt.multiply(parentRotation).premultiply(parentRotation.invert())
        torso.quaternion.premultiply(bodyTilt).normalize()
        if (neck) {
          neckPose.copy(neck.quaternion)
          neck.parent!.getWorldQuaternion(parentRotation)
          scene.getWorldQuaternion(frameRotation)
          bodyTilt.setFromAxisAngle(up, -bank * 2.1)
          bodyTilt.multiply(leanRotation.setFromAxisAngle(forwardAxis, -bank * 1.3))
          bodyTilt.premultiply(frameRotation).multiply(frameRotation.invert())
          bodyTilt.multiply(parentRotation).premultiply(parentRotation.invert())
          neck.quaternion.premultiply(bodyTilt).normalize()
        }
        torsoAdjusted = true
      }
    }
  }
  function dispose() {
    if (disposed) return
    disposed = true
    root.removeFromParent()
    mixer.stopAllAction()
    mixer.uncacheRoot(scene)
    silhouette.dispose()
    cloth?.dispose()
    for (const skeleton of skeletons) skeleton.dispose()
    for (const geometry of geometries) geometry.dispose()
    for (const material of materials) material.dispose()
    root.clear()
  }
  if (signal?.aborted) {
    dispose()
    signal.throwIfAborted()
  }
  sample("run", 0)
  parent.add(root)
  return { root, clips, actionDurations, footfalls, sample, setVision: silhouette.setVision, setDaylight: silhouette.setDaylight, dispose }
}

// Pitch and bank in radians. Rotation gathers speed when the limbs
// draw in, then brakes as the legs reach for the ground.
const somersault: Track = [
  [.68, 0, 0, 0], [.99, .046, -.145, 0], [1.17, .35, -.20, 0],
  [1.28, 1.15, -.11, 0], [1.43, 3.50, .045, 0], [1.59, 5.56, .082, 0],
  [1.71, 6.23, .01, 0], [1.81, 2 * Math.PI, 0, 0],
]

// Offsets in metres for the sole of the boot during cross-fades between
// different support feet. Keep the route (and hence the lens) independent.
function soleLift(t: number) {
  const { smoothstep } = THREE.MathUtils
  const lift = (start: number, peak: number, end: number) =>
    smoothstep(t, start, peak) * (1 - smoothstep(t, peak, end))
  return .009 * lift(.44, .5, .545)
    - .026 * smoothstep(t, 1.77, 1.82) * (1 - smoothstep(t, 1.905, 1.96))
    + .023 * lift(1.936, 1.984, 2.05)
    + .016 * lift(2.05, 2.095, 2.13)
    - .038 * lift(6.864, 6.935, 7.04)
    - .032 * lift(8.99, 9.044, 9.16)
    + .035 * lift(7.51, 7.566, 7.617)
    + .054 * lift(11.025, 11.15, 11.20)
    + .031 * lift(12.966, 13.035, 13.10)
    + .048 * lift(13.60, 13.865, 14.138)
}

// Preserve the bend plane and end orientation while solving either a
// shoulder/elbow/wrist chain or a hip/knee/ankle chain. Reset corrections
// before the next mixer update so scrubbing is independent of frame order.
function limb(scene: THREE.Object3D, names: [string, string, string]) {
  const chain = names.map(name => scene.getObjectByName(name)!)
  const [base, middle, tip] = chain
  const saved = chain.map(b => b.quaternion.clone())
  const start = new THREE.Vector3(), bend = new THREE.Vector3(), end = new THREE.Vector3()
  const axis = new THREE.Vector3(), from = new THREE.Vector3(), to = new THREE.Vector3()
  const frame = new THREE.Quaternion(), delta = new THREE.Quaternion(), palm = new THREE.Quaternion()
  let active = false

  function aim(bone: THREE.Object3D, child: THREE.Object3D, origin: THREE.Vector3, target: THREE.Vector3) {
    child.getWorldPosition(from).sub(origin).normalize()
    to.subVectors(target, origin).normalize()
    bone.parent!.getWorldQuaternion(frame)
    delta.setFromUnitVectors(from, to).multiply(frame).premultiply(frame.invert())
    bone.quaternion.premultiply(delta)
  }

  return {
    restore() {
      if (active) chain.forEach((b, i) => b.quaternion.copy(saved[i]))
      active = false
    },
    pin(target: THREE.Vector3, load: number) {
      active = true
      chain.forEach((b, i) => saved[i].copy(b.quaternion))
      base.getWorldPosition(start)
      middle.getWorldPosition(bend)
      tip.getWorldPosition(end)
      tip.getWorldQuaternion(palm)
      const upper = start.distanceTo(bend), lower = bend.distanceTo(end)
      end.lerp(target, load)
      axis.subVectors(end, start)
      const distance = Math.min(axis.length(), upper + lower - .001)
      axis.normalize()
      end.copy(start).addScaledVector(axis, distance)
      const reach = (upper * upper - lower * lower + distance * distance) / (2 * distance)
      bend.sub(start).addScaledVector(axis, -bend.dot(axis)).normalize()
      bend.multiplyScalar(Math.sqrt(Math.max(0, upper * upper - reach * reach)))
        .addScaledVector(axis, reach).add(start)
      aim(base, middle, start, bend)
      aim(middle, tip, bend, end)
      tip.parent!.getWorldQuaternion(frame)
      tip.quaternion.copy(frame.invert().multiply(palm))
    },
  }
}

// The vault clip curls the fingers under the wrist. Orient the heel of
// the hand against the stone during support, releasing into the exit pose.
function railPlant(scene: THREE.Object3D) {
  const hand = scene.getObjectByName("hand_r")
  const left = limb(scene, ["upperarm_l", "lowerarm_l", "hand_l"])
  const right = limb(scene, ["upperarm_r", "lowerarm_r", "hand_r"])
  const leg = limb(scene, ["thigh_l", "calf_l", "foot_l"])
  const toe = scene.getObjectByName("ball_l")!
  const ankle = scene.getObjectByName("foot_l")!
  const contact = new THREE.Vector3()
  const offset = new THREE.Vector3()
  const { walk, bench } = stones
  const ledge = new THREE.Vector3(walk.x + walk.width / 2 - .14, walk.height + .038, walk.z + .31)
  const rail = new THREE.Vector3(bench.x + .36, bench.height + .04, bench.z)
  const wrist = scene.getObjectByName("hand_l")!
  const arm = scene.getObjectByName("lowerarm_l")
  const armPose = new THREE.Quaternion()
  const lift = new THREE.Quaternion()
  const axis = new THREE.Vector3(0, 0, 1)
  let reaching = false
  const original = new THREE.Quaternion()
  const local = new THREE.Quaternion()
  // This rig's +X is the back of the right hand, +Y points down the fingers.
  const flat = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(
    new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, 0, -1), new THREE.Vector3(-1, 0, 0),
  ))
  flat.premultiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0,1,0), .7))
  flat.multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0,0,1), -.076))
  let adjusted = false
  return {
    restore() {
      leg.restore()
      left.restore()
      if (adjusted && hand) hand.quaternion.copy(original)
      right.restore()
      adjusted = false
      if (reaching && arm) arm.quaternion.copy(armPose)
      reaching = false
    },
    apply(t: number) {
      if (arm?.parent && t > 9.21 && t < 9.54) {
        const { smoothstep } = THREE.MathUtils
        const reach = smoothstep(t, 9.21, 9.35) * (1 - smoothstep(t, 9.38, 9.54))
        armPose.copy(arm.quaternion)
        arm.parent.getWorldQuaternion(local)
        lift.setFromAxisAngle(axis, -.65 * reach).multiply(local).premultiply(local.invert())
        arm.quaternion.premultiply(lift)
        reaching = true
      }
      const { smoothstep } = THREE.MathUtils
      const foot = t < 8 ? vaultFoot : t < 9.5 ? stepFoot : exitFoot
      if (t > foot[0][0] && t < foot[foot.length - 1][0]) {
        along(foot, t, contact)
        const weight = contact.z
        const axis = foot === vaultFoot ? "z" : "x"
        toe.getWorldPosition(offset)
        offset[axis] = contact.x - offset[axis]
        offset.y = contact.y - offset.y
        offset[axis === "z" ? "x" : "z"] = 0
        leg.pin(ankle.getWorldPosition(contact).add(offset), weight)
      }
      if (t > 9.17 && t < 9.397) {
        left.pin(ledge, smoothstep(t, 9.17, 9.274) * (1 - smoothstep(t, 9.312, 9.397)))
      } else if (t > 9.397 && t < 9.81) {
        // Sweep the glove around the belt on recovery, following the elbow.
        const clear = smoothstep(t, 9.397, 9.55) * (1 - smoothstep(t, 9.61, 9.81))
        wrist.getWorldPosition(contact)
        contact.z += .146 * clear
        left.pin(contact, 1)
      } else if (t > 7.065 && t < 7.32) {
        right.pin(rail, smoothstep(t, 7.065, 7.144) * (1 - smoothstep(t, 7.216, 7.32)))
      }
      if (!hand?.parent || t <= 6.99 || t >= 7.43) return
      const grip = smoothstep(t, 6.99, 7.104) * (1 - smoothstep(t, 7.273, 7.43))
      original.copy(hand.quaternion)
      hand.parent.getWorldQuaternion(local).invert().multiply(flat)
      hand.quaternion.slerp(local, grip)
      adjusted = true
    },
  }
}

// Both rigid belt pieces were weighted only to the pelvis. Add one hinge at
// the waist so they can trail through the deep landing compressions.
// Preserve their shared skin indices, bind pose and outline geometry.
function beltSwing(scene: THREE.Object3D) {
  const pieces = [6, 7].map(i => scene.getObjectByName("Altair_Nexus321_" + i) as THREE.SkinnedMesh)
  const { bones, boneInverses } = pieces[0].skeleton
  const index = bones.findIndex(bone => bone.name === "pelvis")
  const mount = new THREE.Bone()
  const hinge = new THREE.Bone()
  mount.matrixAutoUpdate = false
  const pivot = new THREE.Matrix4().makeTranslation(.256, .994, -.036)
  mount.matrix.multiplyMatrices(boneInverses[index], pivot)
  mount.add(hinge)
  bones[index].add(mount)
  const skeleton = new THREE.Skeleton(bones.slice(), boneInverses.slice())
  skeleton.bones[index] = hinge
  skeleton.boneInverses[index] = pivot.invert()
  for (const piece of pieces) piece.skeleton = skeleton
  const tip = new THREE.Vector3(.044, -.762, -.204).normalize()
  const target = new THREE.Vector3()
  const rig = new THREE.Quaternion()
  const aim = new THREE.Quaternion()
  const frame = new THREE.Quaternion()
  const { smoothstep } = THREE.MathUtils
  return {
    skeleton,
    sample(t: number) {
      const first = smoothstep(t, 7.27, 7.51) * (1 - smoothstep(t, 7.51, 7.73))
      const second = smoothstep(t, 12.51, 12.93) * (1 - smoothstep(t, 12.93, 13.21))
      const landing = smoothstep(t, 1.51, 1.855) * (1 - smoothstep(t, 1.9, 2.16))
      hinge.rotation.set(.68 * landing + .54 * first + .48 * second, 0, 0)
      hinge.position.setScalar(0)
      if (t > 6.47 && t < 10.13) {
        // Swing over the rear panel on the loaded hip, keeping the end
        // clear of the foot and rail as the whole pelvis rolls sideways.
        const weight = smoothstep(t, 6.47, 6.72) * (1 - smoothstep(t, 9.88, 10.13))
        // This fixed bind transform still inherits a changing parent pose.
        mount.matrixWorldNeedsUpdate = true
        mount.getWorldQuaternion(frame)
        scene.getWorldQuaternion(rig)
        frame.invert().multiply(rig)
        along(scabbard, t, target).normalize().applyQuaternion(frame)
        hinge.quaternion.slerp(aim.setFromUnitVectors(tip, target), weight)
        hinge.position.set(.056, .018, 0).applyQuaternion(frame).multiplyScalar(weight)
      }
    },
  }
}
