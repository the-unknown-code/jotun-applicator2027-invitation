import maskUrl from './assets/title-gold.webp'
import { el } from './dom'
import { settings } from './settings'

// Light that runs across the title now and then. title-gold.webp limits it to the gold
// faces of the letters, strongest on their bright edges.
export function createShine(isTitleReady: () => boolean) {
  const shine = el('span', 'shine')
  const light = el('span')
  shine.style.setProperty('--mask', `url("${maskUrl}")`)
  shine.append(light)

  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return shine

  const sweep = () => {
    const { seconds, strength } = settings.shine
    light.animate(
      [
        { transform: 'translateX(-70%)', opacity: strength },
        { transform: 'translateX(70%)', opacity: strength },
      ],
      { duration: seconds * 1000, easing: 'cubic-bezier(0.45, 0, 0.4, 1)' },
    )
  }

  // Uneven pauses, so it feels like passing light rather than a loop.
  let wait = 1.5
  let started = false
  const tick = () => {
    if (started && !shine.isConnected) return // the invitation was opened
    started ||= shine.isConnected
    if (isTitleReady()) {
      wait -= 0.25
      if (wait <= 0) {
        if (!document.hidden) sweep()
        wait = settings.shine.seconds + settings.shine.every * (0.7 + Math.random() * 0.6)
      }
    }
    setTimeout(tick, 250)
  }
  tick()

  return shine
}
