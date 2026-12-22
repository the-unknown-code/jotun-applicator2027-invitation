import { Pane } from 'tweakpane'
import defaults from './settings.json'
import { applyStyles, settings, type Settings } from './settings'
import type { SceneControls } from './scene'
import type { Sound } from './sound'

const STORAGE_KEY = 'invitation-debug'
const base = JSON.stringify(defaults)

const merge = (values: Settings) => {
  for (const key of Object.keys(settings) as (keyof Settings)[]) Object.assign(settings[key], values[key])
}

// Unsaved tweaks survive a reload. When settings.json changes, tweaks to other values are
// kept, and the new defaults win for the values that changed.
export function restoreDraft() {
  type Groups = Record<string, Record<string, unknown>>
  try {
    const draft = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null')
    if (!draft) return
    const before: Groups = JSON.parse(draft.base)
    const tweaked: Groups = draft.values
    const current = settings as unknown as Groups
    for (const [name, group] of Object.entries(current)) {
      for (const key of Object.keys(group)) {
        const old = before[name]?.[key]
        const tweak = tweaked[name]?.[key]
        if (group[key] === old && tweak !== undefined && tweak !== old) group[key] = tweak
      }
    }
  } catch {
    // Storage is unavailable or unreadable: start from the defaults.
  }
}

function saveDraft() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ base, values: settings }, tidy))
  } catch {
    // Tweaks still work, they just don't survive a reload.
  }
}

// Sliders leave rounding noise such as 1.5000000000000002, so tidy the numbers.
const tidy = (_key: string, value: unknown) => (typeof value === 'number' ? Number(value.toFixed(4)) : value)
const toJSON = () => JSON.stringify(settings, tidy, 2) + '\n'

// The clipboard API needs https, so phones on the local network use the older command.
async function copy(text: string) {
  try {
    await navigator.clipboard.writeText(text)
    return true
  } catch {
    const area = document.createElement('textarea')
    area.value = text
    area.readOnly = true
    area.style.cssText = 'position:fixed;top:0;opacity:0;font-size:16px'
    document.body.append(area)
    area.select()
    area.setSelectionRange(0, text.length)
    const copied = document.execCommand('copy')
    area.remove()
    return copied
  }
}

function download(text: string) {
  const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }))
  const link = document.createElement('a')
  link.href = url
  link.download = 'settings.json'
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export function createDebugPanel(scene?: SceneControls, audio?: Sound, updateText = () => {}) {
  const container = document.createElement('div')
  container.className = 'debug-panel'
  document.body.append(container)
  // Using the panel shouldn't push the particles around.
  for (const type of ['pointerdown', 'pointermove'] as const) {
    container.addEventListener(type, (event) => event.stopPropagation())
  }

  const isPhone = window.matchMedia('(max-width: 600px)').matches
  const pane = new Pane({ container, title: 'Debug', expanded: !isPhone })

  const exporting = pane.addFolder({ title: 'Export' })
  const copyButton = exporting.addButton({ title: 'Copy settings' })
  copyButton.on('click', async () => {
    const copied = await copy(toJSON())
    if (!copied) window.prompt('Copy these settings', JSON.stringify(settings, tidy))
    copyButton.title = copied ? 'Copied' : 'Copy settings'
    setTimeout(() => (copyButton.title = 'Copy settings'), 1500)
  })
  exporting.addButton({ title: 'Download settings.json' }).on('click', () => download(toJSON()))
  exporting.addButton({ title: 'Reset all' }).on('click', () => {
    merge(structuredClone(defaults))
    pane.refresh()
    fillTexts()
    update()
  })

  const preview = pane.addFolder({ title: 'Preview' })
  preview.addButton({ title: 'Replay intro' }).on('click', () => location.reload())
  preview.addButton({ title: 'Open invitation' }).on('click', () => {
    document.querySelector<HTMLButtonElement>('.intro .button')?.click()
  })
  if (scene) {
    preview.addBinding(scene.stats, 'fps', { readonly: true, interval: 500, format: (v) => v.toFixed(0) })
    preview.addBinding(scene.stats, 'particles', { readonly: true, interval: 500, format: (v) => v.toFixed(0) })
  }

  preview.addButton({ title: 'Replay QR code' }).on('click', () => scene?.replayCode())

  // Text fields that grow, because the panel's own inputs are a single short line.
  const { text, code } = settings
  const TEXTS: Record<keyof typeof text, string> = {
    openButton: 'Button',
    invitation: 'Invitation (**bold**)',
    locationLabel: 'Location label',
    location: 'Location',
    dateLabel: 'Date label',
    date: 'Date',
    dressLabel: 'Dress code label',
    dress: 'Dress code',
    dressButton: 'Dress code, small button',
    dressNote: 'Dress popup: note',
    gentlemen: 'Dress popup: first tab',
    gentlemenLooks: 'Gentlemen, one look per line',
    ladies: 'Dress popup: second tab',
    ladiesLooks: 'Ladies, one look per line',
    rsvpLabel: 'RSVP label',
    rsvp: 'RSVP (the number opens WhatsApp)',
    codeLink: 'QR code, general link',
    guestCode: 'QR code, personal link ({link} or {id})',
  }
  const texts = pane.addFolder({ title: 'Text', expanded: !isPhone })
  const fields = (Object.keys(TEXTS) as (keyof typeof text)[]).map((key) => {
    const label = document.createElement('label')
    const input = document.createElement('textarea')
    input.rows = { invitation: 6, location: 2, date: 2, dress: 2, dressNote: 4, gentlemenLooks: 5, ladiesLooks: 5 }[key as string] ?? 1
    input.spellcheck = false
    input.addEventListener('input', () => {
      text[key] = input.value
      update()
    })
    label.append(TEXTS[key], input)
    label.className = 'debug-text'
    texts.element.querySelector('.tp-fldv_c')!.append(label)
    return { key, input }
  })
  const fillTexts = () => fields.forEach(({ key, input }) => (input.value = text[key]))
  fillTexts()

  if (document.documentElement.classList.contains('is-video')) {
    const { video } = settings
    const f12 = pane.addFolder({ title: 'Video: rising lights' })
    f12.addBinding(video, 'points', { label: 'how many', min: 0, max: 16, step: 1 })
    f12.addBinding(video, 'speed', { min: 0.02, max: 0.6, step: 0.01 })
    f12.addBinding(video, 'speedVariation', { label: 'speed variation', min: 0, max: 0.9, step: 0.05 })
    f12.addBinding(video, 'size', { min: 0.2, max: 3, step: 0.05 })
    f12.addBinding(video, 'sizeVariation', { label: 'size variation', min: 0, max: 0.9, step: 0.05 })
    f12.addBinding(video, 'delay', { label: 'delay (s)', min: 0, max: 15, step: 0.5 })
    f12.addBinding(video, 'trail', { label: 'trail length', min: 1, max: 8, step: 0.1 })
    f12.addBinding(video, 'highlight', { label: 'gold highlight', min: 0, max: 2, step: 0.05 })
    f12.addBinding(settings.colors, 'highlight', { label: 'highlight colour' })
    f12.addBinding(video, 'lift', { label: 'lift threads', min: 0, max: 2, step: 0.05 })
    f12.addBinding(video, 'spread', { label: 'open threads', min: -1, max: 1.5, step: 0.05 })
    f12.addBinding(video, 'curl', { label: 'swirl', min: -1, max: 1, step: 0.05 })
    f12.addBinding(video, 'sway', { label: 'side to side', min: 0, max: 0.6, step: 0.01 })
    f12.addButton({ title: 'Hide panel (H)' }).on('click', () => {
      document.documentElement.classList.add('is-clean')
    })
  }

  const { textSize } = settings
  const f10 = pane.addFolder({ title: 'Text size', expanded: !isPhone })
  const sizes = { min: 0.6, max: 2, step: 0.01 }
  f10.addBinding(textSize, 'phone', { label: 'all, phone', ...sizes })
  f10.addBinding(textSize, 'desktop', { label: 'all, desktop', ...sizes })
  f10.addBinding(textSize, 'paragraph', sizes)
  f10.addBinding(textSize, 'details', { label: '3 details', ...sizes })
  f10.addBinding(textSize, 'rsvp', { label: 'RSVP', ...sizes })
  f10.addBinding(textSize, 'detailsGapPhone', { label: 'gap, phone', min: 0, max: 100, step: 1 })
  f10.addBinding(textSize, 'detailsGapDesktop', { label: 'gap, desktop', min: 0, max: 240, step: 1 })

  const { layout, colors, particles, motion, touch, opening, intro, sound, shine } = settings

  const f1 = pane.addFolder({ title: 'Logo and layout' })
  f1.addBinding(layout, 'logoWidthPhone', { label: 'logo, phone', min: 80, max: 360, step: 1 })
  f1.addBinding(layout, 'logoWidthDesktop', { label: 'logo, desktop', min: 80, max: 600, step: 1 })
  f1.addBinding(layout, 'logoTop', { label: 'logo top', min: 0, max: 120, step: 1 })
  f1.addBinding(layout, 'artworkScalePhone', { label: 'title, phone', min: 0.4, max: 1.6, step: 0.01 })
  f1.addBinding(layout, 'artworkScaleDesktop', { label: 'title, desktop', min: 0.4, max: 1.6, step: 0.01 })
  f1.addBinding(layout, 'artworkOffset', { label: 'title up/down', min: -25, max: 25, step: 0.5 })
  f1.addBinding(layout, 'buttonGap', { label: 'button gap', min: 0, max: 120, step: 1 })
  f1.addBinding(layout, 'buttonFrame', {
    label: 'button frame',
    options: {
      Box: 'box',
      'Two lines': 'lines',
      Corners: 'corners',
      'Art Deco': 'deco',
      'Side arcs': 'arcs',
      'Side lines': 'sides',
      Underline: 'underline',
    },
  })
  f1.addBinding(layout, 'buttonText', { label: 'button text', min: 14, max: 40, step: 1 })

  // These apply from the next "Replay intro".
  const f0 = pane.addFolder({ title: 'Intro (press Replay)', expanded: !isPhone })
  f0.addBinding(intro, 'penguinSeconds', { label: 'penguin time (s)', min: 1, max: 10, step: 0.1 })
  f0.addBinding(intro, 'titleDelay', { label: 'title starts (s)', min: 0, max: 8, step: 0.1 })
  f0.addBinding(intro, 'letterStagger', { label: 'letter gap (s)', min: 0, max: 0.6, step: 0.01 })
  f0.addBinding(intro, 'letterSeconds', { label: 'letter time (s)', min: 0.5, max: 5, step: 0.1 })
  f0.addBinding(intro, 'titleParticlesPhone', { label: 'title, phone', min: 1000, max: 60000, step: 1000 })
  f0.addBinding(intro, 'titleParticlesDesktop', { label: 'title, desktop', min: 1000, max: 120000, step: 1000 })
  f0.addBinding(intro, 'penguinParticlesPhone', { label: 'penguin, phone', min: 500, max: 30000, step: 500 })
  f0.addBinding(intro, 'penguinParticlesDesktop', { label: 'penguin, desktop', min: 500, max: 60000, step: 500 })
  f0.addBinding(intro, 'particleSize', { label: 'size', min: 0.3, max: 4, step: 0.05 })
  f0.addBinding(intro, 'glow', { min: 0, max: 3, step: 0.05 })

  const f2 = pane.addFolder({ title: 'Particles' })
  f2.addBinding(particles, 'countPhone', { label: 'amount, phone', min: 5000, max: 250000, step: 5000 })
  f2.addBinding(particles, 'countDesktop', { label: 'amount, desktop', min: 5000, max: 400000, step: 5000 })
  f2.addBinding(particles, 'size', { min: 0.3, max: 4, step: 0.05 })
  f2.addBinding(particles, 'brightness', { min: 0, max: 3, step: 0.05 })
  f2.addBinding(particles, 'threadSpacing', { label: 'thread spacing', min: 0.01, max: 0.3, step: 0.005 })
  f2.addBinding(particles, 'sparkle', { min: 0, max: 10, step: 0.1 })
  f2.addBinding(particles, 'depthBlur', { label: 'depth blur', min: 0, max: 3, step: 0.05 })
  f2.addBinding(particles, 'calmBehindText', { label: 'calm behind text', min: 0, max: 1, step: 0.01 })

  const f3 = pane.addFolder({ title: 'Motion' })
  f3.addBinding(motion, 'riseSpeed', { label: 'rise speed', min: 0, max: 0.3, step: 0.005 })
  f3.addBinding(motion, 'swaySpeed', { label: 'sway speed', min: 0, max: 5, step: 0.05 })
  f3.addBinding(motion, 'foldSize', { label: 'fold size', min: 0, max: 3, step: 0.05 })
  f3.addBinding(motion, 'foldDensity', { label: 'fold density', min: 0.2, max: 3, step: 0.05 })
  f3.addBinding(motion, 'fillSeconds', { label: 'fill time (s)', min: 0.5, max: 15, step: 0.5 })

  const f4 = pane.addFolder({ title: 'Colours', expanded: false })
  for (const key of Object.keys(colors) as (keyof typeof colors)[]) f4.addBinding(colors, key)

  const f5 = pane.addFolder({ title: 'Touch', expanded: false })
  f5.addBinding(touch, 'strength', { min: 0, max: 4, step: 0.05 })
  f5.addBinding(touch, 'radius', { min: 0.3, max: 4, step: 0.05 })

  const f6 = pane.addFolder({ title: 'Opening', expanded: false })
  f6.addBinding(opening, 'seconds', { min: 0.8, max: 8, step: 0.1 })
  f6.addBinding(opening, 'rush', { min: 0, max: 2, step: 0.05 })
  f6.addBinding(opening, 'burst', { min: 0, max: 3, step: 0.05 })

  let last = toJSON()
  let lastText = JSON.stringify(text)
  const f8 = pane.addFolder({ title: 'Title shine', expanded: false })
  f8.addBinding(shine, 'every', { label: 'every (s)', min: 0, max: 30, step: 0.5 })
  f8.addBinding(shine, 'seconds', { label: 'sweep time (s)', min: 0.4, max: 5, step: 0.1 })
  f8.addBinding(shine, 'strength', { min: 0, max: 1, step: 0.05 })

  const { reveal } = settings
  const f11 = pane.addFolder({ title: 'Second page', expanded: false })
  f11.addBinding(reveal, 'logoWidthPhone', { label: 'title, phone', min: 100, max: 380, step: 1 })
  f11.addBinding(reveal, 'logoWidthDesktop', { label: 'title, desktop', min: 100, max: 600, step: 1 })
  f11.addBinding(reveal, 'jotunScale', { label: 'Jotun logo (1 = KV)', min: 0.7, max: 1.8, step: 0.05 })
  f11.addBinding(reveal, 'logoSeconds', { label: 'title move (s)', min: 0.3, max: 5, step: 0.1 })
  f11.addBinding(reveal, 'textDelay', { label: 'text after (s)', min: 0, max: 5, step: 0.1 })
  f11.addBinding(reveal, 'textSpeed', { label: 'text speed', min: 0.3, max: 3, step: 0.05 })

  const f13 = pane.addFolder({ title: 'Dress code popup', expanded: false })
  f13.addBinding(settings.dress, 'speed', { min: 0.3, max: 3, step: 0.05 })
  f13.addBinding(settings.dress, 'sun', { label: 'sun glow', min: 0, max: 1.3, step: 0.05 })

  const f9 = pane.addFolder({ title: 'QR code', expanded: false })
  f9.addBinding(code, 'sizePhone', { label: 'size, phone', min: 80, max: 320, step: 1 })
  f9.addBinding(code, 'sizeDesktop', { label: 'size, desktop', min: 80, max: 480, step: 1 })
  f9.addBinding(code, 'delay', { label: 'starts after (s)', min: 0, max: 6, step: 0.1 })
  f9.addBinding(code, 'seconds', { label: 'build time (s)', min: 0.8, max: 8, step: 0.1 })
  f9.addBinding(code, 'beads', { min: 0, max: 1, step: 0.05 })
  f9.addBinding(code, 'glow', { min: 0, max: 1.5, step: 0.05 })
  f9.addBinding(code, 'shineEvery', { label: 'light every (s)', min: 2, max: 20, step: 0.5 })

  const f7 = pane.addFolder({ title: 'Sound', expanded: false })
  f7.addBinding(sound, 'volume', { min: 0, max: 1, step: 0.01 })
  f7.addBinding(sound, 'background', { min: 0, max: 4, step: 0.05 })
  f7.addBinding(sound, 'burst', { label: 'open burst', min: 0, max: 3, step: 0.05 })
  f7.addBinding(sound, 'chimes', { min: 0, max: 2, step: 0.05 })
  f7.addBinding(sound, 'dust', { min: 0, max: 2, step: 0.05 })
  f7.addBinding(sound, 'pitch', { min: 0.5, max: 2, step: 0.05 })
  f7.addBinding(sound, 'echo', { min: 0, max: 1, step: 0.01 })

  function update() {
    // The fps and particle readouts also report changes; only react to real edits.
    const next = toJSON()
    if (next === last) return
    last = next
    applyStyles()
    if (JSON.stringify(text) !== lastText) {
      lastText = JSON.stringify(text)
      updateText()
    }
    scene?.apply()
    audio?.apply()
    saveDraft()
  }
  pane.on('change', update)
}
