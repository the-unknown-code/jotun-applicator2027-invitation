import { bleed } from '../bleed'
import { settings } from '../settings'
import { createCode } from '../code'
import { createArtwork, type Artwork } from './artwork'
import { createPlaque, type Plaque } from './code'
import { createPigment, MAX_POINTS } from './pigment'

const CAMERA_DISTANCE = 10
const SLOPE = Math.tan(Math.PI / 8) // half of a 45 degree view of the visible screen
const NEAR = 0.1
const FAR = 50
const MIN_PARTICLES = 12_000
const SLOW_FRAME = 0.04 // seconds; slower than this and particles are halved

const easeOut = (x: number) => 1 - (1 - x) ** 3

// Move from a towards b at a rate that doesn't depend on the frame rate.
const damp = (a: number, b: number, rate: number, delta: number) => {
  const t = 1 - Math.exp(-rate * delta)
  return (1 - t) * a + t * b
}

// View matrix for a camera at (x, y, z) looking at the centre.
function lookAtCentre(x: number, y: number, z: number) {
  const length = Math.hypot(x, y, z)
  const [bx, by, bz] = [x / length, y / length, z / length]
  const side = Math.hypot(bx, bz)
  const [rx, rz] = [bz / side, -bx / side]
  const [ux, uy, uz] = [by * rz, bz * rx - bx * rz, -by * rx]
  return [rx, ux, bx, 0, 0, uy, by, 0, rz, uz, bz, 0, 0, 0, -length, 1]
}

export type SceneControls = ReturnType<typeof initScene>

// Lights that rise through the particles by themselves (see video.ts).
export type Rising = {
  points: { x: number; y: number; size: number; force: number }[] // x and y from -1 to 1, y upward
  driftX: number
  driftY: number
}

// rise: only for recording. It also keeps the number of particles constant, so a
// recording looks the same throughout.
export function initScene(canvas: HTMLCanvasElement, rise?: (delta: number) => Rising) {
  const context = canvas.getContext('webgl2', {
    antialias: false,
    depth: false,
    powerPreference: 'high-performance',
  })
  if (!context) throw new Error('WebGL 2 is unavailable')
  const gl = context
  gl.enable(gl.BLEND)

  const { uniforms, setup, apply: applyPigment, setCount, limit, draw: drawPigment } = createPigment(gl)
  let artwork: Artwork | undefined
  let handOver = () => {}
  let plaque: Plaque | undefined
  let codeElement: HTMLElement | undefined
  let codeText = ''

  // In canvas halves (-1 to 1). The force grows with speed and fades at rest.
  const pointer = { x: 0, y: 0, force: 0 }

  const render = () => {
    if (gl.isContextLost()) return
    gl.viewport(0, 0, canvas.width, canvas.height)
    drawPigment()
    artwork?.draw()
    plaque?.draw(pointer, uniforms.uPush)
  }
  const camera = { x: 0, y: 0 }
  const isSmall = window.innerWidth < 600 || window.innerHeight < 480
  const stats = { fps: 0, particles: 0 }
  let requested = 0
  let frame = 1 // canvas height compared to the visible screen

  const applySettings = () => {
    const { countPhone, countDesktop } = settings.particles
    const count = Math.round((isSmall ? countPhone : countDesktop) * frame)
    if (count !== requested) {
      setCount(count)
      requested = stats.particles = count
    }
    applyPigment()
  }

  const aim = () => {
    uniforms.uView = lookAtCentre(camera.x, camera.y, CAMERA_DISTANCE)
  }
  aim()

  const resize = () => {
    const { clientWidth: width, clientHeight: height } = canvas
    if (!width || !height) return
    // Keep the visible part framed the same, whatever extends behind the browser bars.
    frame = height / (height - bleed.pad * 2)
    applySettings()
    const ratio = Math.min(window.devicePixelRatio, 2)
    canvas.width = Math.floor(width * ratio)
    canvas.height = Math.floor(height * ratio)
    const aspect = width / height
    const slope = SLOPE * frame
    const depth = NEAR - FAR
    uniforms.uProjection = [
      ...[1 / (slope * aspect), 0, 0, 0],
      ...[0, 1 / slope, 0, 0],
      ...[0, 0, (FAR + NEAR) / depth, -1],
      ...[0, 0, (2 * FAR * NEAR) / depth, 0],
    ]
    const halfHeight = slope * CAMERA_DISTANCE
    uniforms.uHalf = [halfHeight * aspect, halfHeight]
    uniforms.uScale = canvas.height / (2 * slope)
    uniforms.uFrame = frame
    render()
  }
  new ResizeObserver(resize).observe(canvas)

  const locate = (event: PointerEvent) => {
    const box = canvas.getBoundingClientRect()
    return {
      x: ((event.clientX - box.left) / box.width) * 2 - 1,
      y: 1 - ((event.clientY - box.top) / box.height) * 2,
    }
  }
  window.addEventListener('pointerdown', (event) => {
    // A finger lands anywhere, so start there instead of sweeping across the screen.
    if (event.pointerType === 'mouse') return
    Object.assign(pointer, locate(event))
    pointer.force = Math.max(pointer.force, 0.6)
    uniforms.uPointer = [pointer.x * uniforms.uHalf[0], pointer.y * uniforms.uHalf[1]]
  })
  window.addEventListener('pointermove', (event) => {
    const { x, y } = locate(event)
    const speed = Math.hypot(x - pointer.x, y - pointer.y)
    pointer.force = Math.min(1, pointer.force + speed * 3)
    pointer.x = x
    pointer.y = y
  })

  let fill = 0
  let open = 0
  let opening = false

  // Keep slower phones smooth: halve the particles when frames take too long.
  let frames = 0
  let elapsed = 0
  const adapt = (delta: number) => {
    elapsed += delta
    if (++frames < 60) return
    stats.fps = frames / elapsed
    if (elapsed / frames > SLOW_FRAME && !rise && stats.particles > MIN_PARTICLES) {
      stats.particles = Math.max(MIN_PARTICLES, Math.round(stats.particles / 2))
      limit(stats.particles)
    }
    frames = elapsed = 0
  }

  let isBehind = false
  let request = 0
  let previous = performance.now()
  const animate = (time: number) => {
    request = requestAnimationFrame(animate)
    if (isBehind && time - previous < 25) return
    const delta = Math.min(Math.max(time - previous, 0) / 1000, 0.1)
    previous = time

    const { motion, opening: openingSettings } = settings
    if (!isBehind) adapt(delta)
    fill = Math.min(1, fill + delta / motion.fillSeconds)
    if (opening) open = Math.min(1, open + delta / openingSettings.seconds)
    uniforms.uTime += delta * motion.swaySpeed
    const burst = Math.sin(open * Math.PI) ** 2
    uniforms.uRise += (delta * (motion.riseSpeed + burst * openingSettings.rush)) / frame
    uniforms.uFill = easeOut(fill)
    uniforms.uBurst = burst
    uniforms.uReading = Math.min(1, open * 2) ** 2

    const { uPointer, uHalf } = uniforms
    const rising = rise?.(delta)
    if (rising) {
      uniforms.uCount = Math.min(rising.points.length, MAX_POINTS)
      rising.points.slice(0, MAX_POINTS).forEach(({ x, y, size, force }, index) => {
        uniforms.uPoints.set([x * uHalf[0], (y / frame) * uHalf[1], size, force], index * 4)
      })
    } else {
      pointer.force = damp(pointer.force, 0, 0.9, delta)
      uniforms.uPush = damp(uniforms.uPush, pointer.force, 4, delta)
      uPointer[0] = damp(uPointer[0], pointer.x * uHalf[0], 5, delta)
      uPointer[1] = damp(uPointer[1], pointer.y * uHalf[1], 5, delta)
    }

    if (artwork) {
      artwork.advance(delta, opening)
      if (artwork.isDrawn()) handOver()
      if (artwork.isDone()) {
        artwork.dispose()
        artwork = undefined
      }
    }

    plaque?.advance(delta)

    camera.x = damp(camera.x, (rising?.driftX ?? pointer.x) * 0.5, 1.5, delta)
    camera.y = damp(camera.y, (rising?.driftY ?? pointer.y) * 0.3, 1.5, delta)
    aim()
    render()
  }

  // A still, full screen for people who prefer reduced motion.
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)')
  const showStill = () => {
    uniforms.uFill = fill = 1
    uniforms.uBurst = 0
    uniforms.uReading = opening ? 1 : 0
    if (opening) open = 1
    uniforms.uPush = 0
    render()
  }
  const updateMotion = () => {
    cancelAnimationFrame(request)
    if (!reducedMotion.matches) request = requestAnimationFrame(animate)
    if (reducedMotion.matches) showStill()
  }
  reducedMotion.addEventListener('change', updateMotion)

  resize()
  updateMotion()

  // Phones can drop the graphics context in the background. The page images take over
  // at once, and the pigment is rebuilt when the context returns.
  canvas.addEventListener('webglcontextlost', (event) => {
    event.preventDefault()
    artwork = undefined
    handOver()
    plaque = undefined
    codeElement?.classList.remove('is-live')
  })
  canvas.addEventListener('webglcontextrestored', () => {
    gl.enable(gl.BLEND)
    setup()
    render()
  })

  return {
    stats,
    // Builds the QR code out of particles, in the place of the given element. Call again
    // when the text changes. Without it, the element shows its plain version.
    setCode(element: HTMLElement, text: string) {
      if (reducedMotion.matches || gl.isContextLost() || text === codeText) return
      plaque?.dispose()
      plaque = undefined
      codeElement = element
      codeText = text
      element.classList.toggle('is-live', Boolean(text))
      if (!text) return
      try {
        plaque = createPlaque(gl, canvas, createCode(text), element)
        if (opening) plaque.start(0.1)
      } catch (error) {
        console.warn('Particle code unavailable', error)
        element.classList.remove('is-live')
      }
    },
    // While a popup is open, the code dissolves back into the dust, and the dust is drawn half
    // as often: it moves too slowly to notice, and leaves the phone free for the popup.
    setBehind(value: boolean) {
      isBehind = value
      plaque?.fold(value)
    },
    replayCode: () => plaque?.start(0.1),
    // Draws the penguin and assembles the title. Resolves to false if it can't.
    async playIntro(intro: HTMLElement) {
      if (reducedMotion.matches) return false
      try {
        const penguin = intro.querySelector<HTMLImageElement>('.lockup-penguin')!
        const title = intro.querySelector<HTMLImageElement>('.lockup-title')!
        const created = await createArtwork(gl, canvas, { penguin, title }, isSmall)
        intro.style.setProperty('--tagline-delay', `${Math.max(0, created.titleEnd - 0.9)}s`)
        intro.style.setProperty('--button-delay', `${Math.max(0, created.titleEnd - 0.3)}s`)
        intro.classList.add('is-gl')
        handOver = () => intro.classList.add('is-drawn')
        artwork = created
        return true
      } catch (error) {
        console.warn('Particle intro unavailable', error)
        return false
      }
    },
    // Call after changing settings.
    apply: () => {
      applySettings()
      if (reducedMotion.matches) render()
    },
    open: () => {
      opening = true
      plaque?.start(settings.code.delay)
      if (reducedMotion.matches) showStill()
    },
  }
}
