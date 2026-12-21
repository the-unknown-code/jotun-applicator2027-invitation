import lettersUrl from '../assets/title-letters.webp'
import orderUrl from '../assets/penguin-order.webp'
import strokes from '../assets/penguin-path.json'
import { settings } from '../settings'
import { createProgram, createVertices } from './gl'
import { hexToRGB } from './pigment'

// The entrance of the key visual, drawn into the same canvas as the pigment:
// - the penguin is drawn in pen strokes, each followed by a swarm of particles
// - the title assembles letter by letter out of rising particles
// When it ends, the sharp page images take over in the same place.
//
// Three files made from the artwork guide it. Remake them if the artwork changes:
// - penguin-path.json: the pen strokes, as points in penguin-stroke.webp pixels
// - penguin-order.webp: when each pixel of the penguin is drawn, black to white
// - title-letters.webp: which of the 14 letters each pixel of the title belongs to

const LETTERS = 14
const PATH_POINTS = 64
const HAND_OVER = 0.6 // seconds for the page images to fade in over the canvas

const common = /* glsl */ `
  uniform vec4 uRect; // artwork position and size, in CSS px
  uniform vec2 uCanvas; // canvas size, in CSS px
  uniform float uTime, uFade;
  vec4 place(vec2 p) { return vec4(p / uCanvas * vec2(2.0, -2.0) + vec2(-1.0, 1.0), 0.0, 1.0); }
  float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float noise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x),
               mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
  }
`

const imageVertex = /* glsl */ `${common}
  layout(location = 0) in vec2 corner;
  out vec2 vUv;
  void main() {
    vUv = corner;
    gl_Position = place(uRect.xy + corner * uRect.zw);
  }
`

const penguinFragment = /* glsl */ `${common}
  uniform sampler2D uImage, uOrder;
  uniform float uSeconds, uGlow;
  uniform vec3 uLight;
  in vec2 vUv;
  out vec4 color;
  void main() {
    vec4 ink = texture(uImage, vUv, -0.5);
    float age = uTime - texture(uOrder, vUv).r * uSeconds; // seconds since the pen passed
    float drawn = smoothstep(0.0, 0.05, age);
    float hot = exp(-max(age, 0.0) * 4.0) * uGlow;
    color = ink * drawn;
    color.rgb += (uLight * 0.7 + 0.1) * ink.a * drawn * hot;
    color *= uFade;
  }
`

const titleFragment = /* glsl */ `${common}
  uniform sampler2D uImage, uLetters;
  uniform float uDelay, uStagger, uSeconds, uGlow;
  uniform vec3 uLight;
  in vec2 vUv;
  out vec4 color;
  void main() {
    vec4 ink = texture(uImage, vUv, -0.5);
    float letter = floor(texture(uLetters, vUv).r * 255.0 / 16.0);
    float q = (uTime - uDelay - letter * uStagger) / uSeconds;
    // The metal sets in patches while the last grains land
    float p = clamp((q - 0.5) / 0.5, 0.0, 1.0);
    float grain = noise(vUv * vec2(120.0, 57.0)) * 0.7 + noise(vUv * vec2(420.0, 200.0)) * 0.3;
    float solid = smoothstep(grain * 0.7, grain * 0.7 + 0.3, p);
    // A glint runs up each letter as it sets
    float sweep = 1.0 - vUv.y + vUv.x * 0.25;
    float row = fract(sweep * 2.0);
    float glint = exp(-pow((row - (q - 0.72) * 3.2) * 4.0, 2.0)) * step(0.6, q);
    float gold = smoothstep(0.05, 0.35, ink.r - ink.b);
    color = ink * solid;
    color.rgb += uLight * ink.a * solid * gold * ((1.0 - p) * 0.35 + glint * 0.4) * uGlow;
    color *= uFade;
  }
`

const penguinVertex = /* glsl */ `${common}
  layout(location = 0) in vec4 stroke; // row in uPath, start, end, 0 = swarm or 1 = spark
  layout(location = 1) in vec3 random;
  uniform sampler2D uPath;
  uniform float uSeconds, uRatio, uSize;
  uniform vec3 uGold, uLight;
  out vec3 vColor;
  out float vAlpha;

  vec2 path(float u) {
    float x = clamp(u, 0.0, 1.0) * ${PATH_POINTS - 1}.0;
    int i = int(min(x, ${PATH_POINTS - 2}.0));
    int row = int(stroke.x);
    return mix(texelFetch(uPath, ivec2(i, row), 0).xy, texelFetch(uPath, ivec2(i + 1, row), 0).xy, x - float(i));
  }

  void main() {
    float unit = uRect.z / 660.0; // artwork px to CSS px
    float begin = stroke.y * uSeconds;
    float span = (stroke.z - stroke.y) * uSeconds;
    vec2 p;
    float size;

    if (stroke.w < 0.5) {
      // Swarm: spirals along the line behind the pen, wider and looser with distance
      float lag = pow(random.x, 1.4) * 1.3; // seconds behind the pen
      float t = uTime - begin - lag;
      float u = t / span;
      vec2 tangent = path(u + 0.01) - path(u - 0.01);
      tangent /= length(tangent) + 0.0001;
      float turn = t * (7.0 + random.y * 5.0) + random.y * 40.0;
      float width = 12.0 * random.z + 100.0 * pow(lag, 0.8) * (0.15 + random.z * random.z);
      p = path(u) + vec2(-tangent.y, tangent.x) * sin(turn) * width + tangent * (random.z - 0.35) * 46.0;
      p.y -= lag * lag * 40.0;
      // Past the end of the stroke it lets go and rises into the pigment
      float free = max(t - span, 0.0);
      p += vec2(sin(turn * 0.6) * 30.0, -70.0 - 90.0 * random.y) * free;
      vAlpha = smoothstep(0.0, 0.08, t) * (1.0 - smoothstep(0.2, 1.3, free)) * mix(0.32, 0.6, smoothstep(0.0, 0.25, lag)) * exp(-lag * 1.6);
      vAlpha *= 0.65 + 0.35 * cos(turn);
      size = mix(1.5, 1.1, min(lag, 1.0)) + 0.5 * cos(turn) + 1.6 * step(0.96, random.z);
      vColor = mix(uLight + 0.12, uGold, smoothstep(0.0, 0.45, lag));
    } else {
      // Sparks: thrown off where the pen passes, then carried upward
      float age = uTime - begin - random.x * span;
      float life = 0.8 + 2.0 * random.z * random.z;
      float angle = random.y * 6.2832;
      float speed = 20.0 + 150.0 * fract(random.y * 17.0) * random.z;
      p = path(random.x) + vec2(cos(angle), sin(angle)) * speed * (1.0 - exp(-2.2 * age));
      p += vec2(sin(age * 2.5 + angle) * 16.0, -34.0 * age) * age;
      vAlpha = 0.85 * step(0.0, age) * pow(max(1.0 - age / life, 0.0), 1.6);
      size = mix(1.1, 2.4, fract(random.y * 31.0));
      vColor = mix(uLight + 0.2, uGold, clamp(age / life * 1.6, 0.0, 1.0));
    }

    vAlpha *= uFade;
    gl_Position = vAlpha > 0.0 ? place(uRect.xy + p * unit) : vec4(2.0, 2.0, 2.0, 1.0);
    gl_PointSize = max(size * uSize * uRatio * (0.55 + unit * 0.65), 1.0);
  }
`

const titleVertex = /* glsl */ `${common}
  layout(location = 0) in vec3 target; // position in the title, letter
  layout(location = 1) in vec3 ink;
  layout(location = 2) in vec3 random;
  uniform float uDelay, uStagger, uSeconds, uRatio, uSize;
  uniform vec3 uGold, uLight;
  out vec3 vColor;
  out float vAlpha;

  void main() {
    float q = (uTime - uDelay - target.z * uStagger) / uSeconds;
    float k = clamp((q - random.x * 0.32) / (0.45 + 0.2 * random.y), 0.0, 1.0);
    float landed = 1.0 - pow(1.0 - k, 3.0);
    float loose = 1.0 - landed;

    // Drawn up out of the pigment below, swirling in as it closes on the letter
    vec2 end = uRect.xy + target.xy * uRect.zw;
    vec2 from = vec2((random.y - 0.5) * 0.9, 0.15 + 0.95 * random.z * random.z) * uRect.z;
    float turn = random.x * 6.2832 + k * 5.0;
    vec2 swirl = vec2(cos(turn), sin(turn)) * uRect.z * 0.1 * loose * sqrt(k);
    vec2 p = end + from * loose + swirl;

    vAlpha = smoothstep(0.0, 0.5, k) * mix(0.75, 0.6, landed) * (1.0 - smoothstep(0.62, 0.95, q)) * uFade;
    float flash = smoothstep(0.75, 0.97, k) * (1.0 - smoothstep(0.97, 1.0, k) * 0.7);
    vColor = mix(mix(uGold, uLight, random.z), ink * 1.1, smoothstep(0.55, 0.95, k)) + flash * uLight * 0.12;
    float size = mix(1.5, 1.25, landed) + loose * 1.7 * random.x * random.x;

    gl_Position = vAlpha > 0.0 ? place(p) : vec4(2.0, 2.0, 2.0, 1.0);
    gl_PointSize = max(size * uSize * uRatio * mix(1.0, uRect.z / 245.0, 0.25), 1.0);
  }
`

const grainFragment = /* glsl */ `
  in vec3 vColor;
  in float vAlpha;
  out vec4 color;
  void main() {
    color = vec4(vColor, smoothstep(0.5, 0.12, length(gl_PointCoord - 0.5)) * vAlpha);
  }
`

const load = async (url: string) => {
  const image = new Image()
  image.src = url
  await image.decode()
  return image
}

const readPixels = (image: HTMLImageElement) => {
  const { naturalWidth: width, naturalHeight: height } = image
  const canvas = Object.assign(document.createElement('canvas'), { width, height })
  const context = canvas.getContext('2d', { willReadFrequently: true })!
  context.drawImage(image, 0, 0)
  return context.getImageData(0, 0, width, height).data
}

// Grains land on the artwork itself: mostly on the gold, fewer on the dark blue sides.
function sampleTitle(title: HTMLImageElement, letters: HTMLImageElement, count: number) {
  const { naturalWidth: width, naturalHeight: height } = title
  const ink = readPixels(title)
  const ids = readPixels(letters)
  const data = new Float32Array(count * 9)
  for (let i = 0, tries = 0; i < count && tries < count * 40; tries++) {
    const x = Math.floor(Math.random() * width)
    const y = Math.floor(Math.random() * height)
    const at = (y * width + x) * 4
    if (ink[at + 3] < 128 || Math.random() > 0.3 + ink[at] / 255) continue
    const letter = Math.floor(ids[at] / 16)
    const color = [ink[at] / 255, ink[at + 1] / 255, ink[at + 2] / 255]
    data.set([x / width, y / height, letter, ...color, Math.random(), Math.random(), Math.random()], i * 9)
    i++
  }
  return data
}

function samplePenguin(count: number) {
  const total = strokes.reduce((sum, stroke) => sum + stroke.length, 0)
  const data = new Float32Array(count * 7)
  for (let i = 0; i < count; i++) {
    // Longer strokes get more particles.
    let row = 0
    for (let pick = Math.random() * total; pick > strokes[row].length && row < strokes.length - 1; row++) {
      pick -= strokes[row].length
    }
    const kind = Math.random() < 0.3 ? 0 : 1
    data.set([row, strokes[row].from, strokes[row].to, kind, Math.random(), Math.random(), Math.random()], i * 7)
  }
  return data
}

export type Artwork = Awaited<ReturnType<typeof createArtwork>>

export async function createArtwork(
  gl: WebGL2RenderingContext,
  canvas: HTMLCanvasElement,
  images: { penguin: HTMLImageElement; title: HTMLImageElement },
  isSmall: boolean,
) {
  const [letters, order] = await Promise.all([
    load(lettersUrl),
    load(orderUrl),
    images.penguin.decode(),
    images.title.decode(),
  ])
  if (gl.isContextLost()) throw new Error('The graphics context was lost')

  const { intro, colors } = settings
  const titleCount = isSmall ? intro.titleParticlesPhone : intro.titleParticlesDesktop
  const penguinCount = isSmall ? intro.penguinParticlesPhone : intro.penguinParticlesDesktop

  const textures: WebGLTexture[] = []
  const texture = (filter: number, fill: () => void) => {
    const unit = textures.length
    const handle = gl.createTexture()
    textures.push(handle)
    gl.activeTexture(gl.TEXTURE0 + unit)
    gl.bindTexture(gl.TEXTURE_2D, handle)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter === gl.NEAREST ? gl.NEAREST : gl.LINEAR)
    fill()
    if (filter === gl.LINEAR_MIPMAP_LINEAR) gl.generateMipmap(gl.TEXTURE_2D)
    return unit
  }
  const picture = (image: HTMLImageElement, filter: number, premultiply: boolean) =>
    texture(filter, () => {
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, premultiply)
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image)
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false)
    })

  const penguinUnit = picture(images.penguin, gl.LINEAR_MIPMAP_LINEAR, true)
  const orderUnit = picture(order, gl.LINEAR, false)
  const titleUnit = picture(images.title, gl.LINEAR_MIPMAP_LINEAR, true)
  const lettersUnit = picture(letters, gl.NEAREST, false)
  const points = new Float32Array(strokes.flatMap((stroke) => stroke.points))
  const pathUnit = texture(gl.NEAREST, () => {
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RG32F, PATH_POINTS, strokes.length, 0, gl.RG, gl.FLOAT, points)
  })

  const penguinImage = createProgram(gl, imageVertex, penguinFragment)
  penguinImage.sampler('uImage', penguinUnit)
  penguinImage.sampler('uOrder', orderUnit)
  const titleImage = createProgram(gl, imageVertex, titleFragment)
  titleImage.sampler('uImage', titleUnit)
  titleImage.sampler('uLetters', lettersUnit)
  const penguinGrains = createProgram(gl, penguinVertex, grainFragment)
  penguinGrains.sampler('uPath', pathUnit)
  const titleGrains = createProgram(gl, titleVertex, grainFragment)

  const quad = createVertices(gl, [2])
  quad.upload(new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]))
  const penguinPoints = createVertices(gl, [4, 3])
  penguinPoints.upload(samplePenguin(penguinCount))
  const titlePoints = createVertices(gl, [3, 3, 3])
  titlePoints.upload(sampleTitle(images.title, letters, titleCount))

  const titleEnd = intro.titleDelay + (LETTERS - 1) * intro.letterStagger + intro.letterSeconds
  const end = Math.max(titleEnd, intro.penguinSeconds + 0.4)
  let time = 0
  let fade = 1

  return {
    titleEnd,
    // True once the page images should take over, and once nothing is left to draw.
    isDrawn: () => time >= end,
    isDone: () => time >= end + HAND_OVER + 1 || fade <= 0,
    // leaving: the guest opened the invitation early, so clear the stage.
    advance(delta: number, leaving: boolean) {
      time += delta
      if (leaving) fade = Math.max(0, fade - delta * 2.5)
    },
    draw() {
      const box = canvas.getBoundingClientRect()
      const rect = (image: HTMLImageElement) => {
        const { left, top, width, height } = image.getBoundingClientRect()
        return [left - box.left, top - box.top, width, height]
      }
      const shared = {
        uCanvas: [box.width, box.height],
        uRatio: canvas.width / box.width,
        uTime: time,
        uFade: fade,
        uSize: intro.particleSize,
        uGlow: intro.glow,
        uGold: hexToRGB(colors.gold),
        uLight: hexToRGB(colors.goldLight),
      }
      const penguin = { ...shared, uRect: rect(images.penguin), uSeconds: intro.penguinSeconds }
      const title = {
        ...shared,
        uRect: rect(images.title),
        uDelay: intro.titleDelay,
        uStagger: intro.letterStagger,
        uSeconds: intro.letterSeconds,
      }

      // Pictures cover what is behind them, grains add light.
      const showImages = time < end + HAND_OVER
      if (showImages) {
        gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA)
        penguinImage.use(penguin)
        quad.draw(4, gl.TRIANGLE_STRIP)
        titleImage.use(title)
        quad.draw(4, gl.TRIANGLE_STRIP)
      }
      gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE, gl.ONE, gl.ONE)
      penguinGrains.use(penguin)
      penguinPoints.draw(penguinCount)
      titleGrains.use(title)
      titlePoints.draw(titleCount)
    },
    dispose() {
      for (const handle of textures) gl.deleteTexture(handle)
      for (const item of [penguinImage, titleImage, penguinGrains, titleGrains, quad, penguinPoints, titlePoints]) {
        item.dispose()
      }
    },
  }
}
