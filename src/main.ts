import '@fontsource/playfair-display/latin-400.css'
import '@fontsource/playfair-display/latin-600.css'
import './style.css'
import logoUrl from './assets/jotun-logo.webp'
import type { SceneControls } from './scene'
import { initBleed } from './bleed'
import { el } from './dom'
import { codeText } from './guest'
import { createIntro } from './intro'
import { createInvitation } from './invitation'
import type { createLooks } from './looks'
import { applyStyles } from './settings'
import { initSound, type Sound } from './sound'
import { showInvitation } from './transition'

const app = document.querySelector<HTMLElement>('#app')!
const canvas = document.querySelector<HTMLCanvasElement>('#scene')!

// Add ?debug to the address to show the settings panel.
const debug = new URLSearchParams(location.search).has('debug') ? await import('./debug') : undefined
// Add ?video for screen recording: no button, and the particles move by themselves.
const isVideo = new URLSearchParams(location.search).has('video')
debug?.restoreDraft()
applyStyles()

let scene: SceneControls | undefined
let sound: Sound

// Above the title on the first page, then part of the title on the invitation, as in the key visual.
const logo = el('img', 'logo')
Object.assign(logo, { src: logoUrl, width: 649, height: 188, alt: 'Jotun' })

// The dress code popup loads after the invitation is on screen, or at once if tapped sooner.
let looks: ReturnType<typeof createLooks> | undefined
let looksReady: Promise<void> | undefined
const loadLooks = () =>
  (looksReady ??= import('./looks').then(({ createLooks }) => {
    looks = createLooks(invitation, {
      onToggle: (isOpen) => scene?.setBehind(isOpen),
      onLook: (position) => sound?.note(position),
    })
  }))

const { section: invitation, code, crest, updateText: updateInvitation } = createInvitation(async (trigger) => {
  await loadLooks()
  looks?.open(trigger)
})
const { section: intro, playSimple, updateText: updateIntro } = createIntro(() => {
  scene?.open()
  sound?.open()
  showInvitation(intro, invitation, crest, logo)
  setTimeout(loadLooks, 3500)
})
app.append(logo, intro)
// The first page doesn't use the bold weight. Without this it would arrive late on the
// invitation, and the text would move while the title is landing.
document.fonts.load('600 1em "Playfair Display"').catch(() => {})
initBleed(app)
const video = isVideo ? await import('./video') : undefined
video?.startVideo(() => intro.querySelector<HTMLButtonElement>('.button')?.click())

// The particles load separately, and everything still works if WebGL is unavailable.
async function start() {
  try {
    const { initScene } = await import('./scene')
    scene = initScene(canvas, video?.createRise())
    sound = initSound()
  } catch (error) {
    console.warn('Particles unavailable', error)
  }
  const showCode = () => scene?.setCode(code, codeText())
  debug?.createDebugPanel(scene, sound, () => {
    updateIntro()
    updateInvitation()
    looks?.updateText()
    showCode()
  })
  if (!(await scene?.playIntro(intro))) await playSimple()
  showCode()
}
start()
