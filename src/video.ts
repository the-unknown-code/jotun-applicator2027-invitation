import type { Rising } from './scene'
import { settings } from './settings'

// Recording mode: add ?video to the address. The button and the cursor are hidden, and
// soft lights rise through the gold by themselves, so the page can simply be screen
// recorded. Everything about them is in settings.json (video), and in the debug panel.

const START = 1.2 // seconds of calm first, while the title is forming

const random = (seed: number) => {
  const x = Math.sin(seed * 127.1 + 11.7) * 43758.5453
  return x - Math.floor(x)
}
// From 1 - amount to 1 + amount
const vary = (amount: number, seed: number) => 1 + (random(seed) * 2 - 1) * amount

type Light = { round: number; wait: number; height: number; time: number }

// Returns the lights for every frame, given the time since the last one.
export function createRise() {
  const lights: Light[] = []
  let clock = 0

  return (delta: number): Rising => {
    clock += delta
    const { points, speed, speedVariation, size, sizeVariation, delay, trail, sway } = settings.video
    // On wide screens the lights are larger, so they keep their presence
    const wide = Math.min(1.7, Math.max(1, Math.sqrt(window.innerWidth / window.innerHeight / 0.6)))

    // New lights start one after another, so they never move as a group
    while (lights.length < points) {
      const index = lights.length
      const crossing = 1.3 / Math.max(speed, 0.01)
      const turn = (index / points) * (crossing + delay) * 0.75 + random(index)
      lights.push({ round: 0, height: 0, time: 0, wait: START + turn })
    }
    lights.length = points

    const shown = lights.map((light, index) => {
      const seed = index * 13.37 + light.round * 7.91
      if (light.wait > 0) {
        light.wait -= delta
        return { x: 0, y: -9, size: 1, force: 0 }
      }
      const large = size * vary(sizeVariation, seed + 1) * wide
      // Larger lights rise more slowly, as if they were heavier
      const pace = speed * vary(speedVariation, seed + 2) * (1.15 - 0.15 * Math.min(large, 2))
      light.time += delta
      light.height += delta * pace

      // From just below the screen until the trail has left at the top
      const y = -1 - large * 0.45 + light.height * 2
      if (y > 1 + large * 0.45 * (0.6 + trail)) {
        light.round++
        light.height = light.time = 0
        light.wait = delay * (0.4 + 1.2 * random(seed + 3))
      }

      // Evenly spread from side to side, never twice in the same place
      const place = (index * 0.618 + light.round * 0.382 + random(seed + 4) * 0.12) % 1
      const drift = sway * Math.sin(light.time * (0.35 + 0.3 * random(seed + 5)) + random(seed + 6) * 6.28)
      return { x: (place * 2 - 1) * 0.92 + drift, y, size: large, force: 0.75 + 0.45 * random(seed + 7) }
    })

    sing(shown[0])
    return {
      points: shown,
      // The camera drifts on its own, slower than everything else
      driftX: 0.6 * Math.sin(clock * 0.17),
      driftY: 0.5 * Math.sin(clock * 0.13 + 1),
    }
  }
}

// For the sound, the first light acts as a pointer moving up the screen.
let singing = false
function sing(light?: Rising['points'][number]) {
  const heard = Boolean(light && light.force > 0 && Math.abs(light.y) < 1)
  if (light && heard) {
    window.dispatchEvent(
      new PointerEvent(singing ? 'pointermove' : 'pointerdown', {
        pointerType: 'mouse',
        clientX: ((light.x + 1) / 2) * window.innerWidth,
        clientY: ((1 - light.y) / 2) * window.innerHeight,
      }),
    )
  }
  singing = heard
}

export function startVideo(open: () => void) {
  document.documentElement.classList.add('is-video')

  // Keep the real mouse out of the recording. Clicks still work, and switch on the sound.
  for (const type of ['pointermove', 'pointerdown'] as const) {
    window.addEventListener(
      type,
      (event) => {
        const inPanel = event.target instanceof Element && event.target.closest('.debug-panel')
        if (event.isTrusted && !inPanel) event.stopImmediatePropagation()
      },
      true,
    )
  }

  // Without the button: the space bar, or a double click or tap, goes to the invitation.
  let lastTap = -Infinity
  // H hides and shows the settings panel, to record with settings that aren't saved yet.
  window.addEventListener('keydown', (event) => {
    if (event.code === 'KeyH' && !(event.target instanceof HTMLTextAreaElement || event.target instanceof HTMLInputElement)) {
      document.documentElement.classList.toggle('is-clean')
    }
  })
  window.addEventListener('keydown', (event) => {
    if (event.code !== 'Space' || event.repeat || event.target instanceof HTMLTextAreaElement) return
    event.preventDefault()
    open()
  })
  window.addEventListener('pointerup', (event) => {
    if (event.target instanceof Element && event.target.closest('.debug-panel')) return
    if (event.timeStamp - lastTap < 350) open()
    lastTap = event.timeStamp
  })
}
