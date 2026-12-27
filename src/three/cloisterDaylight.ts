import * as THREE from "three"
import { FullScreenQuad } from "three/addons/postprocessing/Pass.js"
import { buildCourtyard } from "./cloisterCourtyard"

/** "full" adds contact shading, finer sunbeams and more leaves; "light" is for phones and small GPUs. */
export type DaylightDetail = "full" | "light"

export type DaylightFrame = {
  /** Metres the stone has spread from the landing; Infinity once the world is solid. */
  reveal: number
  /** 0 at golden hour, 1 at night. */
  night: number
  /** How much of 李 is lit, 0 to 1. */
  glyph: number
  /** Eagle Vision, 0 to 1: the ink shows through the stone. */
  vision: number
  /** Film seconds, for drifting haze. */
  clock: number
  motionBlur: number
  deltaSeconds: number
  reset: boolean
}

type Runner = { setDaylight: (materials: ((part: number) => THREE.Material) | null) => void }

const SUN = new THREE.Vector3(-0.38, 0.5, 0.86).normalize()
const landing = new THREE.Vector3(-12.56, 0, 8.95)

/** Tiling value noise. One fetch replaces eight hashes, and mipmaps calm it at a distance. */
function noiseVolume() {
  const size = 32
  const data = new Uint8Array(size ** 3)
  let seed = 90127
  for (let i = 0; i < data.length; i++) {
    seed = (seed * 16807) % 2147483647
    data[i] = seed & 255
  }
  const texture = new THREE.Data3DTexture(data, size, size, size)
  texture.format = THREE.RedFormat
  texture.wrapS = texture.wrapT = texture.wrapR = THREE.RepeatWrapping
  texture.minFilter = THREE.LinearMipmapLinearFilter
  texture.magFilter = THREE.LinearFilter
  texture.generateMipmaps = true
  texture.needsUpdate = true
  return texture
}

const noiseChunk = `
  uniform highp sampler3D noiseMap;
  float grain(vec3 p) { return texture(noiseMap, p / 32.0).r; }
  float cloudy(vec3 p) { return grain(p) * 0.56 + grain(p * 2.1) * 0.28 + grain(p * 4.3) * 0.16; }
`

/** Depth seen from the sun. Hardware compares four texels per fetch. */
function sunDepth(size: number) {
  const depthTexture = new THREE.DepthTexture(size, size, THREE.UnsignedIntType)
  depthTexture.compareFunction = THREE.LessEqualCompare
  depthTexture.minFilter = depthTexture.magFilter = THREE.LinearFilter
  // Only the depth is read, so keep the colour beside it as small as it can be.
  return new THREE.WebGLRenderTarget(size, size, { depthTexture, format: THREE.RedFormat, generateMipmaps: false })
}

export function createCloisterDaylight(
  renderer: THREE.WebGLRenderer,
  actor: THREE.Object3D,
  runner: Runner,
  detail: DaylightDetail,
) {
  const full = detail === "full"
  const scene = new THREE.Scene()
  const noise = noiseVolume()

  // The courtyard never moves, so its shadows are drawn once. The runner has
  // a small sharp map of his own that travels with him.
  const wide = new THREE.OrthographicCamera(-27, 27, 24, -24, 1, 95)
  wide.position.copy(SUN).multiplyScalar(45)
  wide.lookAt(0, 0, 0)
  const near = new THREE.OrthographicCamera(-1.7, 1.7, 1.7, -1.7, 1, 60)
  wide.updateMatrixWorld()
  const wideMap = sunDepth(full ? 4096 : 2048)
  const nearMap = sunDepth(512)
  const shared = {
    noiseMap: { value: noise },
    wideMap: { value: wideMap.depthTexture },
    nearMap: { value: nearMap.depthTexture },
    wideMatrix: { value: new THREE.Matrix4().multiplyMatrices(wide.projectionMatrix, wide.matrixWorldInverse) },
    nearMatrix: { value: new THREE.Matrix4() },
    wideTexel: { value: 1 / wideMap.width },
    lamp: { value: 0 },
    bounce: { value: 1 },
  }

  const surface = `
    varying vec3 worldPoint;
    uniform highp sampler2DShadow wideMap;
    uniform highp sampler2DShadow nearMap;
    uniform mat4 wideMatrix;
    uniform mat4 nearMatrix;
    uniform float wideTexel;
    uniform float lamp;
    uniform float bounce;
    float sunlight(vec3 normalWorld) {
      vec3 p = worldPoint + normalWorld * 0.035;
      vec3 q = (wideMatrix * vec4(p, 1.0)).xyz * 0.5 + 0.5;
      float lit = 1.0;
      if (all(lessThan(abs(q - 0.5), vec3(0.5)))) {
        lit = 0.0;
        float turn = 6.283 * fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
        for (int i = 0; i < 5; ++i) {
          float a = turn + float(i) * 2.4;
          lit += texture(wideMap, vec3(q.xy + vec2(cos(a), sin(a)) * sqrt((float(i) + 0.5) / 5.0) * 1.9 * wideTexel, q.z - 0.0009));
        }
        lit *= 0.2;
      }
      vec3 r = (nearMatrix * vec4(p, 1.0)).xyz * 0.5 + 0.5;
      if (all(lessThan(abs(r - 0.5), vec3(0.499)))) {
        float body = 0.0;
        for (int i = 0; i < 4; ++i)
          body += texture(nearMap, vec3(r.xy + (vec2(i & 1, i >> 1) - 0.5) * 0.0022, r.z - 0.0007));
        lit *= body * 0.25;
      }
      return lit;
    }
    // The burning channels of 李, gathered into four pools of light.
    vec3 lamplight(vec3 normalWorld) {
      vec3 total = vec3(0.0);
      if (lamp <= 0.0) return total;
      const vec4 xs = vec4(-0.9, 1.6, -0.3, 1.1);
      const vec4 zs = vec4(5.6, 6.0, 9.2, 10.6);
      for (int i = 0; i < 4; ++i) {
        vec3 to = vec3(xs[i], 0.95, zs[i]) - worldPoint;
        float d2 = dot(to, to);
        float reach = max(0.0, 1.0 - d2 * d2 / 65536.0);
        total += max(0.0, dot(normalWorld, to / sqrt(d2)) * 0.85 + 0.15) * reach * reach / (0.9 + d2);
      }
      return total * vec3(1.0, 0.44, 0.13) * lamp;
    }
  `
  const materials: THREE.Material[] = []
  type Look = { color: string; roughness?: number; metalness?: number; kind: "wall" | "floor" | "leaf" | "cloth"; sides?: THREE.Side; figure?: boolean }
  function material({ color, roughness = 0.92, metalness = 0, kind, sides = THREE.FrontSide, figure }: Look) {
    const m = new THREE.MeshStandardMaterial({ color, roughness, metalness, side: sides })
    const relief = kind === "wall" || kind === "floor"
    m.toneMapped = false
    m.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, shared)
      shader.vertexShader = "varying vec3 worldPoint;\n" + shader.vertexShader.replace("#include <project_vertex>", `
        #include <project_vertex>
        vec4 placed = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          placed = instanceMatrix * placed;
        #endif
        worldPoint = (modelMatrix * placed).xyz;`)
      const height = kind === "floor" ? `
        vec2 slab = p.xz / vec2(1.45, 0.95);
        float row = floor(slab.y);
        slab.x += fract(sin(row * 91.7) * 437.5) * 0.9;
        vec2 cell = fract(slab);
        vec2 rim = min(cell, 1.0 - cell) * vec2(1.45, 0.95);
        float tone = fract(sin(dot(floor(slab), vec2(12.99, 78.23))) * 437.5);
        return f * 0.7 + 0.5 * smoothstep(0.0, 0.03, min(rim.x, rim.y)) + 0.2 * tone;` : `
        float course = p.y / 0.42;
        float along = (p.x + p.z) / 0.85 + mod(floor(course), 2.0) * 0.5;
        vec2 rim = vec2(min(fract(along), 1.0 - fract(along)) * 0.85, min(fract(course), 1.0 - fract(course)) * 0.42);
        return f + 0.33 * smoothstep(0.0, 0.018, min(rim.x, rim.y));`
      let fragment = noiseChunk + surface + (relief ? `
        float carved(vec3 p) {
          float f = cloudy(p * 3.0) * 0.6 + (grain(p * 13.0) * 0.6 + grain(p * 27.0) * 0.4) * 0.28;
          ${height}
        }
      ` : "") + shader.fragmentShader
      if (relief) {
        fragment = fragment.replace("#include <color_fragment>", `
          #include <color_fragment>
          float relief = carved(worldPoint);
          diffuseColor.rgb *= 0.52 + 0.62 * relief;
          diffuseColor.rgb *= mix(vec3(1.0), vec3(0.80, 0.86, 0.78), smoothstep(0.5, 0.72, cloudy(worldPoint * 0.7)));`)
          .replace("#include <normal_fragment_maps>", `
          #include <normal_fragment_maps>
          float detailFade = 1.0 - smoothstep(9.0, 30.0, length(vViewPosition));
          if (detailFade > 0.0) {
            const float e = 0.014;
            vec3 slope = vec3(carved(worldPoint + vec3(e, 0.0, 0.0)), carved(worldPoint + vec3(0.0, e, 0.0)),
              carved(worldPoint + vec3(0.0, 0.0, e))) - relief;
            slope *= detailFade * 0.018 / e;
            vec3 up = inverseTransformDirection(normal, viewMatrix);
            slope -= up * dot(slope, up);
            normal = normalize((viewMatrix * vec4(normalize(up - slope), 0.0)).xyz);
          }`)
        if (kind === "floor")
          fragment = fragment.replace("#include <roughnessmap_fragment>", `
            #include <roughnessmap_fragment>
            roughnessFactor = mix(0.4, 0.95, smoothstep(0.35, 0.7, cloudy(worldPoint * 0.9 + 4.0)));`)
      }
      fragment = fragment.replace("#include <lights_fragment_begin>",
        THREE.ShaderChunk.lights_fragment_begin.replace(
          "getDirectionalLightInfo( directionalLight, directLight );",
          `getDirectionalLightInfo( directionalLight, directLight );
          vec3 facing = inverseTransformDirection(geometryNormal, viewMatrix);
          directLight.color *= sunlight(facing);`))
        .replace("#include <opaque_fragment>", `
          outgoingLight += diffuseColor.rgb * lamplight(inverseTransformDirection(normal, viewMatrix));
          ${figure ? `// A little bounce and a rim keep him readable against the shaded arcade.
          float turned = 1.0 - abs(dot(normal, normalize(vViewPosition)));
          outgoingLight += (diffuseColor.rgb * vec3(0.035, 0.034, 0.038) + vec3(0.12, 0.092, 0.062) * pow(turned, 4.0)) * bounce;` : ""}
          ${kind === "leaf" ? `// Foliage brushing the lens thins out instead of blacking out the shot.
          if (length(vViewPosition) < 0.45 + 0.9 * fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))))) discard;` : ""}
          #include <opaque_fragment>
          gl_FragColor.a = ${figure ? "0.0" : "1.0"};`)
      shader.fragmentShader = fragment
    }
    m.customProgramCacheKey = () => `cloister-day/${kind}/${figure ? 1 : 0}`
    materials.push(m)
    return m
  }

  const courtyard = buildCourtyard({
    stone: material({ color: "#b9ab93", kind: "wall" }),
    paving: material({ color: "#8f8676", kind: "floor" }),
    leaf: material({ color: "#33422a", roughness: 0.85, kind: "leaf", sides: THREE.DoubleSide }),
    shade: material({ color: "#12170d", roughness: 1, kind: "leaf" }),
  }, full ? 1 : 0.3)
  scene.add(courtyard.root)

  const cloth = (color: string, roughness = 0.9, metalness = 0) =>
    material({ color, roughness, metalness, kind: "cloth", sides: THREE.DoubleSide, figure: true })
  const linen = cloth("#d2c9b8"), pale = cloth("#c8beac"), leather = cloth("#46301f", 0.6)
  const steel = cloth("#b4b7bd", 0.34, 0.85), dark = cloth("#241a15"), sash = cloth("#6d1f1a")
  // By the order of the parts in the model: eyes, shirt, trousers, robe, torso,
  // hands, scabbard, hilt, hood, hands, fingers, short blade, lining, boots.
  const outfit = [dark, linen, pale, linen, sash, leather, leather, steel, linen, leather, leather, steel, dark, leather]
  const dressed = (part: number) => outfit[part] ?? linen

  const sun = new THREE.DirectionalLight()
  sun.position.copy(SUN)
  const ambient = new THREE.HemisphereLight("#6f86b8", "#3b2c22", 0.55)
  scene.add(sun, sun.target, ambient)

  const flat = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, colorWrite: false })
  let shadowsDrawn = false
  function depthFrom(target: THREE.WebGLRenderTarget, camera: THREE.Camera, visible: THREE.Object3D) {
    const hidden = scene.children.filter((child) => child !== visible && child.visible)
    hidden.forEach((child) => { child.visible = false })
    scene.overrideMaterial = flat
    renderer.setRenderTarget(target)
    renderer.clear()
    renderer.render(scene, camera)
    scene.overrideMaterial = null
    hidden.forEach((child) => { child.visible = true })
  }

  const half = { type: THREE.HalfFloatType, depthBuffer: false }
  const world = new THREE.WebGLRenderTarget(1, 1, {
    type: THREE.HalfFloatType, samples: Math.min(renderer.capabilities.maxSamples, full ? 4 : 2),
    depthTexture: new THREE.DepthTexture(1, 1, THREE.UnsignedIntType),
  })
  const haze = new THREE.WebGLRenderTarget(1, 1, half)
  const mixed = new THREE.WebGLRenderTarget(1, 1, half)
  const glowA = new THREE.WebGLRenderTarget(1, 1, half)
  const glowB = new THREE.WebGLRenderTarget(1, 1, half)
  const targets = [world, haze, mixed, glowA, glowB, wideMap, nearMap]

  const passes: THREE.ShaderMaterial[] = []
  function pass(name: string, uniforms: Record<string, THREE.IUniform>, fragmentShader: string) {
    const m = new THREE.ShaderMaterial({
      name: `Cloister daylight / ${name}`, uniforms, depthTest: false, depthWrite: false, toneMapped: false,
      vertexShader: "varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }",
      fragmentShader: "varying vec2 vUv;\n" + noiseChunk + fragmentShader,
    })
    passes.push(m)
    return m
  }
  const unproject = { value: new THREE.Matrix4() }
  const lastView = { value: new THREE.Matrix4() }
  const eye = { value: new THREE.Vector3() }
  const texel = { value: new THREE.Vector2() }
  const skyHigh = { value: new THREE.Color() }, skyLow = { value: new THREE.Color() }
  const scatter = { value: new THREE.Color() }, veil = { value: new THREE.Color() }
  const reveal = { value: 0 }, clock = { value: 0 }, shutter = { value: 0 }, vision = { value: 0 }
  const light = { value: SUN }

  // Sunbeams: march from the eye, asking the sun's depth map what is in shade.
  const beams = pass("beams", {
    noiseMap: shared.noiseMap, depthMap: { value: world.depthTexture }, wideMap: shared.wideMap,
    wideMatrix: shared.wideMatrix, unproject, eye, light, clock,
  }, `
    uniform highp sampler2D depthMap;
    uniform highp sampler2DShadow wideMap;
    uniform mat4 wideMatrix, unproject;
    uniform vec3 eye, light;
    uniform float clock;
    const int STEPS = ${full ? 32 : 14};
    void main() {
      vec4 far = unproject * vec4(vec3(vUv, texture2D(depthMap, vUv).r) * 2.0 - 1.0, 1.0);
      vec3 ray = far.xyz / far.w - eye;
      float reach = min(length(ray), 46.0);
      ray = normalize(ray);
      float jitter = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
      float stride = reach / float(STEPS);
      float glow = 0.0, clear = 1.0;
      for (int i = 0; i < STEPS; ++i) {
        vec3 p = eye + ray * (float(i) + jitter) * stride;
        vec3 q = (wideMatrix * vec4(p, 1.0)).xyz * 0.5 + 0.5;
        float lit = texture(wideMap, vec3(q.xy, q.z - 0.0012));
        float thick = 0.017 * (0.35 + 1.1 * grain(p * 0.9 + vec3(clock * 0.12, -clock * 0.05, 0.0))) * exp(-max(p.y, 0.0) * 0.12);
        glow += lit * clear * thick * stride;
        clear *= exp(-thick * stride * 0.7);
      }
      float ahead = 0.5 + 0.5 * dot(ray, light);
      gl_FragColor = vec4(glow * (0.35 + 1.5 * pow(ahead, 5.0)), clear, 0.0, 1.0);
    }`)

  const compose = pass("compose", {
    noiseMap: shared.noiseMap, picture: { value: world.texture }, depthMap: { value: world.depthTexture },
    hazeMap: { value: haze.texture }, unproject, lastView, eye, light, texel, hazeTexel: { value: new THREE.Vector2() },
    skyHigh, skyLow, scatter, veil, reveal, shutter, origin: { value: landing },
    clip: { value: new THREE.Vector2(0.07, 340) },
  }, `
    uniform sampler2D picture, hazeMap;
    uniform highp sampler2D depthMap;
    uniform mat4 unproject, lastView;
    uniform vec3 eye, light, skyHigh, skyLow, scatter, veil, origin;
    uniform vec2 texel, hazeTexel, clip;
    uniform float reveal, shutter;
    float metres(float z) { return min(80.0, clip.x * clip.y / (clip.y - z * (clip.y - clip.x))); }
    vec3 place(vec2 uv) {
      vec4 p = unproject * vec4(vec3(uv, texture2D(depthMap, uv).r) * 2.0 - 1.0, 1.0);
      return p.xyz / p.w;
    }
    void main() {
      vec4 centre = texture2D(picture, vUv);
      vec3 color = centre.rgb;
      float z = texture2D(depthMap, vUv).r;
      vec3 p = place(vUv);
      float away = metres(z);
      if (z > 0.99999) {
        vec3 ray = normalize(p - eye);
        float toward = max(0.0, dot(ray, light));
        float rise = max(ray.y, 0.0);
        color = mix(skyHigh * (0.85 - 0.5 * rise), skyLow, pow(toward, 3.0) * 0.75 + 0.3 * exp(-rise * 7.0));
        float cloud = smoothstep(0.42, 0.8, cloudy(vec3(ray.xz / max(rise + 0.12, 0.05) * 1.3, 1.0)));
        color = mix(color, skyLow * (0.5 + toward), cloud * 0.4 * step(0.0, ray.y));
      } else {
        // The lens moves; the runner travels with it and stays sharp.
        if (shutter > 0.0 && centre.a > 0.98) {
          vec4 before = lastView * vec4(p, 1.0);
          vec2 streak = (vUv - (before.xy / before.w * 0.5 + 0.5)) * shutter;
          float size = length(streak / texel);
          streak *= min(1.0, 16.0 / max(size, 0.001));
          if (size > 0.5) {
            float weight = 1.0;
            for (int i = 1; i <= 3; ++i) {
              vec4 a = texture2D(picture, vUv + streak * float(i) / 3.0);
              vec4 b = texture2D(picture, vUv - streak * float(i) / 3.0);
              color += a.rgb * a.a + b.rgb * b.a;
              weight += a.a + b.a;
            }
            color /= weight;
          }
        }
        ${full ? `
        // Contact shading, from depth alone.
        vec3 n = normalize(cross(dFdx(p), dFdy(p)));
        if (dot(n, eye - p) < 0.0) n = -n;
        float turn = 6.283 * fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.0671, 0.00584))));
        float closed = 0.0;
        for (int i = 0; i < 9; ++i) {
          float a = turn + float(i) * 2.4;
          vec2 uv = vUv + vec2(cos(a) * texel.x / texel.y, sin(a)) * 0.75 / away * sqrt((float(i) + 0.5) / 9.0);
          vec3 to = place(uv) - p;
          float d = length(to);
          closed += max(0.0, dot(n, to) / (d + 0.001) - 0.08) * smoothstep(1.4, 0.1, d);
        }
        color *= 1.0 - 0.85 * min(1.0, closed / 9.0 * 2.3);` : ""}
      }
      // Soften the marched haze without letting it cross an edge.
      vec2 air = vec2(0.0);
      float weight = 0.0;
      for (int x = -1; x <= 1; ++x) for (int y = -1; y <= 1; ++y) {
        vec2 uv = vUv + vec2(x, y) * hazeTexel * 1.3;
        float w = exp(-abs(metres(texture2D(depthMap, uv).r) - away) * 0.6) + 0.0001;
        air += texture2D(hazeMap, uv).rg * w;
        weight += w;
      }
      air /= weight;
      color = color * air.y + air.x * scatter + (1.0 - air.y) * veil;

      // The landing turns ink to stone in a ragged, burning ring.
      float solid = 1.0;
      if (reveal < 90.0) {
        float d = distance(p, origin) + cloudy(p * 0.8) * 3.0 + grain(p * 4.0) * 0.8 - 1.9;
        solid = 1.0 - smoothstep(reveal - 0.25, reveal + 0.25, d);
        // There is no distance to a sky, so it breaks through in patches.
        if (z > 0.99999) solid = smoothstep(0.0, 0.3, smoothstep(5.0, 60.0, reveal) * 1.35 - cloudy(normalize(p - eye) * 5.0));
        float ember = exp(-pow((d - reveal) * 2.2, 2.0)) * step(z, 0.99999);
        color = color * solid + ember * vec3(1.0, 0.55, 0.2) * (0.12 + color * 1.6);
      }
      gl_FragColor = vec4(color, solid);
    }`)
  const bright = pass("bright", { noiseMap: shared.noiseMap, picture: { value: mixed.texture } }, `
    uniform sampler2D picture;
    void main() { gl_FragColor = vec4(min(vec3(12.0), max(vec3(0.0), texture2D(picture, vUv).rgb - 0.75)) * 0.8, 1.0); }`)
  const spread = pass("spread", { noiseMap: shared.noiseMap, picture: { value: null }, step: { value: new THREE.Vector2() } }, `
    uniform sampler2D picture;
    uniform vec2 step;
    void main() {
      vec3 sum = vec3(0.0);
      float weight = 0.0;
      for (int i = -6; i <= 6; ++i) {
        float w = exp(-float(i * i) / 15.0);
        sum += texture2D(picture, vUv + step * float(i)).rgb * w;
        weight += w;
      }
      gl_FragColor = vec4(sum / weight, 1.0);
    }`)
  const grade = pass("grade", {
    noiseMap: shared.noiseMap, picture: { value: mixed.texture }, glow: { value: glowA.texture },
    ink: { value: null }, texel, clock, vision, inked: { value: 0 },
  }, `
    uniform sampler2D picture, glow, ink;
    uniform vec2 texel;
    uniform float clock, vision, inked;
    vec3 squeeze(vec3 c) { return c / (1.0 + max(c.r, max(c.g, c.b))); }
    vec3 tap(vec2 uv) { return squeeze(texture2D(picture, uv).rgb); }
    vec3 film(vec3 x) { return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0); }
    void main() {
      const vec3 eyeWeights = vec3(0.3, 0.59, 0.11);
      vec4 centre = texture2D(picture, vUv);
      vec3 m = squeeze(centre.rgb);
      float a = dot(tap(vUv + texel * vec2(-1.0, -1.0)), eyeWeights), b = dot(tap(vUv + texel * vec2(1.0, -1.0)), eyeWeights);
      float c = dot(tap(vUv + texel * vec2(-1.0, 1.0)), eyeWeights), d = dot(tap(vUv + texel), eyeWeights);
      float low = min(dot(m, eyeWeights), min(min(a, b), min(c, d))), high = max(dot(m, eyeWeights), max(max(a, b), max(c, d)));
      if (high - low > 0.04) {
        vec2 edge = vec2(c + d - a - b, a + c - b - d);
        edge = clamp(edge / (min(abs(edge.x), abs(edge.y)) + 0.004), -6.0, 6.0) * texel;
        vec3 inner = 0.5 * (tap(vUv - edge / 6.0) + tap(vUv + edge / 6.0));
        vec3 outer = 0.5 * inner + 0.25 * (tap(vUv - edge * 0.5) + tap(vUv + edge * 0.5));
        float value = dot(outer, eyeWeights);
        m = value < low || value > high ? inner : outer;
      }
      vec3 color = m / (1.0 - min(0.99, max(m.r, max(m.g, m.b)))) + texture2D(glow, vUv).rgb * 0.5;
      vec2 corner = vUv - 0.5;
      color *= 1.0 - 0.75 * dot(corner, corner);
      color = film(mix(vec3(dot(color, eyeWeights)), color, 0.74) * 0.82);
      if (inked > 0.0) {
        vec3 drawing = texture2D(ink, vUv).rgb;
        color = mix(drawing + color * (1.0 - centre.a), color, centre.a);
        color = mix(color, drawing, vision);
      }
      gl_FragColor = vec4(color, 1.0);
      #include <colorspace_fragment>
      gl_FragColor.rgb += (fract(sin(dot(gl_FragCoord.xy + clock * 61.0, vec2(12.9898, 78.233))) * 43758.5) - 0.5) * 0.02 * centre.a;
    }`)

  const quad = new FullScreenQuad()
  const draw = (m: THREE.ShaderMaterial, target: THREE.WebGLRenderTarget | null) => {
    quad.material = m
    renderer.setRenderTarget(target)
    quad.render(renderer)
  }
  const size = new THREE.Vector2()
  function resize() {
    renderer.getDrawingBufferSize(size)
    const { x, y } = size
    if (world.width === x && world.height === y) return
    world.setSize(x, y)
    mixed.setSize(x, y)
    const step = full ? 2 : 3
    haze.setSize(Math.ceil(x / step), Math.ceil(y / step))
    glowA.setSize(Math.ceil(x / 4), Math.ceil(y / 4))
    glowB.setSize(glowA.width, glowA.height)
    texel.value.set(1 / x, 1 / y)
    compose.uniforms.hazeTexel.value.set(1 / haze.width, 1 / haze.height)
  }

  const view = new THREE.Matrix4(), focus = new THREE.Vector3()
  const day = new THREE.Color(), dusk = new THREE.Color()
  const blend = (out: THREE.Color, from: string, to: string, t: number) => out.copy(day.set(from)).lerp(dusk.set(to), t)
  let known = false, disposed = false

  return {
    detail,
    scene,
    /** Draws to the current canvas. `ink` is the finished drawing, needed until the world is solid. */
    render(camera: THREE.PerspectiveCamera, frame: DaylightFrame, ink: THREE.Texture | null) {
      if (disposed) return
      resize()
      const { night } = frame
      sun.intensity = THREE.MathUtils.lerp(6.5, 1.3, night)
      blend(sun.color, "#ffd3a0", "#7f9fe0", night)
      ambient.intensity = THREE.MathUtils.lerp(0.85, 0.42, night)
      blend(skyHigh.value, "#2b3d5e", "#0a1022", night)
      blend(skyLow.value, "#ffb070", "#141d38", night)
      scatter.value.setRGB(3.1 * (1 - night) + 0.25 * night, 2.23 * (1 - night) + 0.35 * night, 1.3 * (1 - night) + 0.7 * night)
      veil.value.setRGB(0.05, 0.07, 0.12).multiplyScalar(1 - 0.6 * night)
      courtyard.setGlyph(frame.glyph)
      shared.lamp.value = 11 * frame.glyph
      shared.bounce.value = 1 - 0.75 * night

      const parent = actor.parent
      runner.setDaylight(dressed)
      scene.add(actor)
      try {
        if (!shadowsDrawn) {
          depthFrom(wideMap, wide, courtyard.root)
          shadowsDrawn = true
        }
        focus.copy(actor.position).setY(actor.position.y + 0.9)
        near.position.copy(SUN).multiplyScalar(30).add(focus)
        near.lookAt(focus)
        near.updateMatrixWorld()
        shared.nearMatrix.value.multiplyMatrices(near.projectionMatrix, near.matrixWorldInverse)
        depthFrom(nearMap, near, actor)
        renderer.setRenderTarget(world)
        renderer.clear()
        renderer.render(scene, camera)
      } finally {
        parent?.add(actor)
        runner.setDaylight(null)
        renderer.setRenderTarget(null)
      }

      view.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)
      unproject.value.copy(view).invert()
      eye.value.copy(camera.position)
      clock.value = frame.clock
      reveal.value = Math.min(frame.reveal, 100)
      vision.value = frame.vision
      const dt = frame.deltaSeconds
      shutter.value = known && !frame.reset && dt > 0 && dt < 0.1 ? frame.motionBlur / (96 * dt) : 0
      grade.uniforms.ink.value = ink
      grade.uniforms.inked.value = ink ? 1 : 0
      draw(beams, haze)
      draw(compose, mixed)
      draw(bright, glowA)
      spread.uniforms.picture.value = glowA.texture
      spread.uniforms.step.value.set(1.8 / glowA.width, 0)
      draw(spread, glowB)
      spread.uniforms.picture.value = glowB.texture
      spread.uniforms.step.value.set(0, 1.8 / glowA.height)
      draw(spread, glowA)
      draw(grade, null)
      lastView.value.copy(view)
      known = true
    },
    dispose() {
      if (disposed) return
      disposed = true
      courtyard.dispose()
      for (const target of targets) {
        target.depthTexture?.dispose()
        target.dispose()
      }
      materials.forEach((m) => m.dispose())
      passes.forEach((m) => m.dispose())
      flat.dispose()
      noise.dispose()
      quad.dispose()
      sun.dispose()
      ambient.dispose()
      scene.clear()
    },
  }
}
