import { content } from './content'
import { el } from './dom'
import { settings } from './settings'
import { createShine } from './shine'
import penguin from './assets/penguin-stroke.webp'
import tagline from './assets/partner-in-growth.webp'
import title from './assets/beyond-business.webp'

// Name, source and pixel size. Positions are in style.css, measured from kv.webp.
const layers = [
  ['penguin', penguin, 660, 811],
  ['title', title, 1194, 564],
  ['tagline', tagline, 1013, 34],
] as const

export function createIntro(onOpen: () => void) {
  const section = el('section', 'intro')
  const lockup = el('h1', 'lockup')
  lockup.setAttribute('aria-label', content.title)

  const images = layers.map(([name, src, width, height]) => {
    const img = el('img', `lockup-${name}`)
    Object.assign(img, { src, width, height, alt: '' })
    lockup.append(img)
    return img
  })

  lockup.append(createShine(() => section.matches('.is-drawn, .is-ready')))

  const button = el('button', 'button', settings.text.openButton)
  button.type = 'button'
  button.addEventListener('click', onOpen, { once: true })
  section.append(lockup, button)

  return {
    section,
    updateText() {
      button.textContent = settings.text.openButton
    },
    // Simple entrance without WebGL. Waits for every layer, so nothing pops in late.
    async playSimple() {
      await Promise.allSettled(images.map((img) => img.decode()))
      section.classList.add('is-ready')
    },
  }
}
