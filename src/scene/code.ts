import type { Code } from '../code'
import { settings } from '../settings'
import { createProgram, createVertices } from './gl'
import { hexToRGB } from './pigment'

// The QR code as a gold plaque built by particles. Grains spiral in from the burst and
// lock into rows of beads, the three corners first. The code itself is cut out of the
// gold, with the same blue depth as the letters of the title.
//
// It has to stay readable: dark modules on light gold, solid gold under the beads, and
// a navy backing that keeps the particles behind it out of the cut-outs.

const FLIGHT = 0.55 // part of the time a grain spends flying; the rest is spread by order
const DEPTH = 0.8 // depth of the blue sides, in modules
const REACH = 2.4 // drawn area beyond the plaque, in modules

const common = /* glsl */ `
  uniform vec4 uRect; // plaque position and size, in CSS px
  uniform vec2 uCanvas;
  uniform float uTime, uSeconds, uModules, uGlow, uSweep;
  vec4 place(vec2 p) { return vec4(p / uCanvas * vec2(2.0, -2.0) + vec2(-1.0, 1.0), 0.0, 1.0); }
  // When a module's grains land, from its place in the order
  float landing(float order) { return uTime / uSeconds - order * ${(1 - FLIGHT).toFixed(2)}; }
  // Light passing over the plaque, corner to corner
  float sweep(vec2 m) {
    float d = (m.x + m.y * 0.6) / (uModules * 1.6) - uSweep;
    return exp(-d * d * 90.0);
  }
`

const plaqueVertex = /* glsl */ `${common}
  layout(location = 0) in vec2 corner;
  out vec2 vModule;
  void main() {
    vModule = mix(vec2(-${REACH.toFixed(1)}), vec2(uModules + ${REACH.toFixed(1)}), corner);
    gl_Position = place(uRect.xy + vModule / uModules * uRect.zw);
  }
`

const plaqueFragment = /* glsl */ `${common}
  uniform sampler2D uCode; // r: light or dark, g: order
  uniform vec3 uGold, uLight;
  in vec2 vModule;
  out vec4 color;

  float inside(vec2 m) {
    vec2 q = abs(m - uModules * 0.5) - uModules * 0.5 + 1.6;
    return step(length(max(q, 0.0)) + min(max(q.x, q.y), 0.0), 1.6);
  }
  // How solid the gold is here: 0 in the cut-outs and before the grains land
  float gold(vec2 m) {
    if (inside(m) < 0.5) return 0.0;
    vec2 cell = texelFetch(uCode, ivec2(clamp(m, vec2(0.0), vec2(uModules - 1.0))), 0).rg;
    return cell.r * smoothstep(${(FLIGHT - 0.1).toFixed(2)}, ${(FLIGHT + 0.08).toFixed(2)}, landing(cell.g));
  }

  vec4 surface(vec2 m) {
    float backing = inside(m) * smoothstep(0.25, 0.8, uTime / uSeconds) * 0.95;
    vec4 result = vec4(0.02, 0.055, 0.12, 1.0) * backing;
    for (int i = 8; i >= 1; i--) {
      float step = float(i) / 8.0;
      float side = gold(m - step * ${DEPTH.toFixed(1)});
      vec3 blue = mix(vec3(0.15, 0.2, 0.44), vec3(0.04, 0.05, 0.14), step);
      result = mix(result, vec4(blue, 1.0), side);
    }
    float top = gold(m);
    float slope = (m.x + m.y) / (uModules * 2.0);
    vec3 metal = mix(uLight * 0.95, uGold, smoothstep(0.0, 1.0, slope));
    return mix(result, vec4(metal, 1.0), top);
  }

  void main() {
    // Four samples per pixel, for clean edges
    vec2 dx = dFdx(vModule) * 0.25, dy = dFdy(vModule) * 0.25;
    color = 0.25 * (surface(vModule + dx + dy * 0.5) + surface(vModule - dx - dy * 0.5) +
                    surface(vModule + dy - dx * 0.5) + surface(vModule - dy + dx * 0.5));
    float top = gold(vModule);
    color.rgb += uLight * top * sweep(vModule) * 0.35 * uGlow;
  }
`

const grainVertex = /* glsl */ `${common}
  layout(location = 0) in vec4 target; // position in modules, order, 0 = bead or 1 = loose grain
  layout(location = 1) in vec3 random;
  uniform vec2 uPointer;
  uniform float uPush, uRatio, uBeads;
  uniform vec3 uGold, uLight;
  out vec3 vColor;
  out float vAlpha, vCover;

  void main() {
    float unit = uRect.z / uModules; // CSS px per module
    float k = clamp((landing(target.z) - random.x * 0.08) / ${(FLIGHT - 0.1).toFixed(2)}, 0.0, 1.0);
    float landed = 1.0 - pow(1.0 - k, 3.0);
    float away = 1.0 - landed;

    // A vortex around the plaque that tightens as the grains come home
    vec2 centre = uRect.xy + uRect.zw * 0.5;
    vec2 home = uRect.xy + target.xy * unit;
    vec2 arm = home - centre;
    float turn = away * (2.2 + random.y * 1.8);
    float stretch = 1.0 + away * (0.8 + 2.6 * random.z);
    vec2 p = centre + mat2(cos(turn), sin(turn), -sin(turn), cos(turn)) * arm * stretch;
    p.y += away * away * uRect.w * (0.5 + 0.9 * random.y);
    p += vec2(sin(uTime * 3.0 + random.x * 40.0), cos(uTime * 2.6 + random.y * 40.0)) * away * 14.0;

    // Loose grains miss the plaque, circle it once and drift up into the curtain
    if (target.w > 0.5) {
      float t = max(uTime - uSeconds * (0.35 + 0.65 * target.z), 0.0);
      p.y -= t * t * 26.0 * (0.4 + random.z);
      p.x += sin(t * 2.0 + random.x * 30.0) * 12.0 * t;
      vAlpha = smoothstep(0.0, 0.5, k) * exp(-t * 1.4) * 0.8;
      vCover = 0.0;
      vColor = mix(uGold, uLight, random.y);
      gl_PointSize = max((1.2 + 1.4 * random.z * random.z) * uRatio, 1.0);
      gl_Position = place(p);
      return;
    }

    // A finger lifts the beads off the gold; the code underneath stays whole
    vec2 gap = p - uPointer;
    float force = uPush * exp(-dot(gap, gap) / 900.0) * landed;
    p += normalize(gap + 0.001) * force * unit * 1.6 * (0.4 + random.x);

    // Once home, a slow ripple keeps the surface alive
    float ripple = sin(length(target.xy - uModules * 0.5) * 0.55 - uTime * 1.6);
    float light = sweep(target.xy) * uGlow;
    float spark = pow(0.5 + 0.5 * sin(uTime * (0.7 + random.x) + random.y * 60.0), 40.0) * uGlow;
    float lock = exp(-max(landing(target.z) - ${FLIGHT.toFixed(2)}, 0.0) * 9.0) * step(1.0, k);

    float slope = (target.x + target.y) / (uModules * 2.0);
    vec3 metal = mix(uLight * 1.05 + 0.08, uGold * 1.12, slope) * (1.0 + 0.05 * ripple);
    vColor = mix(mix(uGold, uLight, random.z), metal, landed);
    vColor += uLight * (light * 0.55 + spark * 0.5 + lock * 0.5 * uGlow);

    vAlpha = smoothstep(0.0, 0.4, k) * mix(0.85, uBeads, landed);
    vCover = smoothstep(0.7, 1.0, k); // additive in flight, solid once home
    float size = mix(1.3 + 1.2 * random.z, unit * 0.5 * (0.93 + 0.05 * ripple), smoothstep(0.6, 1.0, k));
    gl_Position = place(p);
    gl_PointSize = max((size + force * 1.5) * uRatio, 1.0);
  }
`

const grainFragment = /* glsl */ `
  in vec3 vColor;
  in float vAlpha, vCover;
  out vec4 color;
  void main() {
    vec2 p = gl_PointCoord * 2.0 - 1.0;
    float r = length(p);
    // In flight a soft glow, at home a small polished bead lit from the top left
    float glow = smoothstep(1.0, 0.24, r);
    float bead = smoothstep(1.0, 0.8, r);
    float shade = 0.94 - 0.2 * dot(p, vec2(0.6, 0.8)) + 0.3 * smoothstep(0.5, 0.0, length(p + vec2(0.35, 0.4)));
    float alpha = mix(glow, bead, vCover) * vAlpha;
    color = vec4(vColor * mix(1.0, shade, vCover) * alpha, alpha * vCover);
  }
`

export type Plaque = ReturnType<typeof createPlaque>

export function createPlaque(gl: WebGL2RenderingContext, canvas: HTMLCanvasElement, code: Code, element: HTMLElement) {
  const { size } = code
  const middle = size / 2

  // Corners first, then outward from the middle, slightly uneven.
  const order = (x: number, y: number) => {
    if (code.isCorner(x, y)) return Math.random() * 0.12
    const distance = Math.hypot(x + 0.5 - middle, y + 0.5 - middle) / (middle * Math.SQRT2)
    return Math.min(1, 0.18 + distance * 0.74 + Math.random() * 0.08)
  }

  const cells = new Uint8Array(size * size * 2)
  const grains: number[] = []
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const when = order(x, y)
      const light = code.isLight(x, y)
      cells.set([light ? 255 : 0, Math.round(when * 255)], (y * size + x) * 2)
      // The rounded corners of the plaque have no gold, so no beads either.
      const edge = Math.hypot(Math.max(Math.abs(x + 0.5 - middle) - middle + 1.6, 0), Math.max(Math.abs(y + 0.5 - middle) - middle + 1.6, 0))
      if (light && edge < 1.5) {
        for (const [dx, dy] of [[0.25, 0.25], [0.75, 0.25], [0.25, 0.75], [0.75, 0.75]]) {
          grains.push(x + dx, y + dy, when, 0, Math.random(), Math.random(), Math.random())
        }
      }
      if (Math.random() < 0.9) {
        grains.push(x + Math.random(), y + Math.random(), when, 1, Math.random(), Math.random(), Math.random())
      }
    }
  }
  const count = grains.length / 7

  const map = gl.createTexture()
  gl.activeTexture(gl.TEXTURE7) // the intro artwork uses the first units
  gl.bindTexture(gl.TEXTURE_2D, map)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST)
  gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1)
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RG8, size, size, 0, gl.RG, gl.UNSIGNED_BYTE, cells)
  gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4)

  const plaque = createProgram(gl, plaqueVertex, plaqueFragment)
  plaque.sampler('uCode', 7)
  const beads = createProgram(gl, grainVertex, grainFragment)
  const quad = createVertices(gl, [2])
  quad.upload(new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]))
  const points = createVertices(gl, [4, 3])
  points.upload(new Float32Array(grains))

  let time = -Infinity
  let isFolded = false
  return {
    start(delay: number) {
      time = -delay
    },
    advance(delta: number) {
      if (!isFolded) time += delta
      else if (time > 0) time = Math.min(time, settings.code.seconds) - delta * settings.code.seconds * 1.6
    },
    // Runs the building backwards, back into dust. Then builds it again.
    fold(folded: boolean) {
      isFolded = folded
      if (!folded && time <= 0) time = -0.35
    },
    // pointer: position in halves of the canvas (-1 to 1) and force
    draw(pointer: { x: number; y: number }, push: number) {
      if (!(time > 0) || !element.isConnected) return
      const box = canvas.getBoundingClientRect()
      const { left, top, width, height } = element.getBoundingClientRect()
      if (!width) return
      const { colors, code: options } = settings
      const { seconds, glow, beads: beadLevel, shineEvery } = options
      const calm = Math.max(time - seconds - 0.3, 0)
      const shared = {
        uRect: [left - box.left, top - box.top, width, height],
        uCanvas: [box.width, box.height],
        uTime: time,
        uSeconds: seconds,
        uModules: size,
        uGlow: glow,
        // The first pass of light follows the last bead, then one every few seconds
        uSweep: calm > 0 ? ((calm % Math.max(shineEvery, 1.6)) / 1.5) * 1.6 - 0.3 : -1,
        uGold: hexToRGB(colors.gold),
        uLight: hexToRGB(colors.goldLight),
      }
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA)
      plaque.use(shared)
      quad.draw(4, gl.TRIANGLE_STRIP)
      beads.use({
        ...shared,
        uPointer: [((pointer.x + 1) / 2) * box.width, ((1 - pointer.y) / 2) * box.height],
        uPush: push,
        uRatio: canvas.width / box.width,
        uBeads: beadLevel,
      })
      points.draw(count)
    },
    dispose() {
      gl.deleteTexture(map)
      for (const item of [plaque, beads, quad, points]) item.dispose()
    },
  }
}
