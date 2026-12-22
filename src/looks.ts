import './looks.css'
import { el } from './dom'
import { settings } from './settings'

// The dress code popup. "Golden Hour": the words the guest tapped rise and become the title,
// the sun comes up behind a row of arches, and each figure turns from silhouette to full light.
// Nearly everything is a CSS transition (looks.css), so it can be interrupted at any moment.

const files = import.meta.glob<string>('./assets/looks/*.webp', { eager: true, query: '?url', import: 'default' })
const image = (name: string) => files[`./assets/looks/${name}.webp`]
const COUNT = 5
const SETS = ['man', 'wom']
const NUMERALS = ['i', 'ii', 'iii', 'iv', 'v', 'vi', 'vii', 'viii', 'ix', 'x']
const OUTLINE = `<svg viewBox="0 0 100 200" aria-hidden="true">
  <path pathLength="1" d="M-4 200V50A54 54 0 0 1 50-4h.5"/><path pathLength="1" d="M104 200V50A54 54 0 0 0 50-4"/></svg>`

const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)')
const clamp = (x: number, low: number, high: number) => Math.min(high, Math.max(low, x))

type Hooks = {
  onToggle(isOpen: boolean): void
  onLook(position: number): void // 0 to 1, from the first look to the last
}

function fillWords(parent: HTMLElement, text: string) {
  const words = text.split(/\s+/).filter(Boolean).map((word, index) => {
    const span = el('span', 'word', word)
    span.style.setProperty('--step', String(index))
    return span
  })
  parent.replaceChildren(...words.flatMap((word, index) => (index ? [' ', word] : [word])))
  return words
}

export function createLooks(page: HTMLElement, { onToggle, onLook }: Hooks) {
  const root = el('div', 'looks')
  root.setAttribute('role', 'dialog')
  root.setAttribute('aria-modal', 'true')
  root.hidden = true

  const closeButton = el('button', 'looks-close')
  closeButton.setAttribute('aria-label', 'Close')
  const eyebrow = el('p', 'looks-eyebrow')
  const title = el('h2', 'looks-title')
  const heading = el('header', 'looks-heading')
  heading.append(eyebrow, title)

  const tabs = el('div', 'looks-tabs')
  const tabButtons = SETS.map((_, index) => {
    const button = el('button')
    button.addEventListener('click', () => choose(index))
    return button
  })
  tabs.append(...tabButtons)

  const stage = el('div', 'looks-stage')
  const track = el('div', 'looks-track')
  const arches = Array.from({ length: COUNT }, (_, index) => {
    const arch = el('button', 'arch')
    const inside = el('span', 'arch-inside')
    const figures = SETS.map((set, side) => {
      const figure = el('img', 'figure')
      Object.assign(figure, { src: image(set + (index + 1)), alt: '', width: 280, height: 580, draggable: false })
      figure.dataset.side = String(side)
      return figure
    })
    const people = el('span', 'arch-people')
    people.append(...figures)
    inside.append(el('span', 'arch-sky'), el('span', 'arch-sun'), el('span', 'arch-floor'), people, el('span', 'arch-veil'))
    arch.innerHTML = OUTLINE
    arch.prepend(inside)
    arch.addEventListener('click', () => !hasDragged && show(index))
    arch.addEventListener('pointerenter', (event) => {
      if (event.pointerType === 'mouse' && isRow) activate(index)
    })
    return arch
  })
  track.append(...arches)
  stage.append(track)

  const name = el('p', 'looks-name')
  name.setAttribute('aria-live', 'polite')
  const ticks = el('div', 'looks-ticks')
  ticks.append(...arches.map(() => el('span')))
  const note = el('p', 'looks-note')
  root.append(closeButton, heading, tabs, stage, name, ticks, note)
  document.body.append(root)

  let state: 'closed' | 'open' | 'closing' = 'closed'
  let side = 0
  let active = -1
  let trigger: HTMLElement | undefined
  let flights: Animation[] = []

  // All five arches fit side by side on wide screens. On phones they form a carousel.
  let isRow = false
  let step = 1 // distance between two arches, px
  const middle = Math.floor(COUNT / 2)

  const lookNames = () =>
    [settings.text.gentlemenLooks, settings.text.ladiesLooks].map((lines) => lines.split('\n').map((line) => line.trim()))

  const writeName = () => {
    const words = fillWords(name, lookNames()[side][active] ?? '')
    if (!words.length) return
    const numeral = el('span', 'word looks-numeral', `${NUMERALS[side * COUNT + active]}.`)
    numeral.style.setProperty('--step', '0')
    name.prepend(numeral, ' ')
  }

  const activate = (index: number, isQuiet = false) => {
    if (index === active) return
    active = index
    arches.forEach((arch, place) => {
      arch.classList.toggle('is-active', place === index)
      arch.tabIndex = place === index ? 0 : -1 // the arrow keys move between them
    })
    ;[...ticks.children].forEach((tick, place) => tick.classList.toggle('is-active', place === index))
    writeName()
    if (isRow) draw()
    if (!isQuiet) onLook(index / (COUNT - 1))
  }

  // The carousel. A finger moves it directly and a spring settles it, and the arches, figures,
  // suns and shade all move in the same frame. Only transforms and opacity change, so the
  // phone never has to paint anything again.
  const layers = arches.map((arch) => ({
    arch,
    people: arch.querySelector<HTMLElement>('.arch-people')!,
    sun: arch.querySelector<HTMLElement>('.arch-sun')!,
    veil: arch.querySelector<HTMLElement>('.arch-veil')!,
  }))
  let position = middle // in looks: 0 is the first, 1.5 is halfway between the second and third
  let velocity = 0 // looks per second
  let target = middle
  let request = 0

  // Depth: the arch in the middle stands forward, its neighbours step back into the shade,
  // and the figures move a little against the sun behind them.
  const draw = () => {
    track.style.transform = isRow ? '' : `translate3d(${-position * step}px, 0, 0)`
    layers.forEach(({ arch, people, sun, veil }, index) => {
      const offset = isRow ? 0 : clamp(index - position, -1.5, 1.5)
      const away = isRow ? (index === active ? 0 : 0.45) : Math.min(1, Math.abs(offset))
      arch.style.transform = `scale(${1 - away * (isRow ? 0.06 : 0.1)})`
      people.style.transform = `translate3d(${offset * -7}%, 0, 0)`
      sun.style.transform = `translate3d(${offset * 16}%, 0, 0)`
      veil.style.opacity = String(away * 0.58)
    })
  }

  const measure = () => {
    isRow = getComputedStyle(track).getPropertyValue('--row').trim() === '1'
    step = arches[1].offsetLeft - arches[0].offsetLeft || 1
    root.classList.toggle('is-row', isRow)
    draw()
  }
  new ResizeObserver(() => state === 'open' && measure()).observe(stage)

  let previous = 0
  const settle = (time: number) => {
    // Small steps keep the spring steady when a frame takes longer.
    let left = Math.min((time - previous) / 1000, 0.05)
    previous = time
    while (left > 0) {
      const delta = Math.min(left, 0.004)
      velocity += ((target - position) * 130 - velocity * 21) * delta
      position += velocity * delta
      left -= delta
    }
    const isDone = Math.abs(target - position) < 0.0005 && Math.abs(velocity) < 0.005
    if (isDone) {
      position = target
      velocity = 0
    }
    draw()
    request = isDone ? 0 : requestAnimationFrame(settle)
  }

  const show = (index: number, isInstant = false) => {
    if (!isRow) {
      target = index
      if (isInstant || reducedMotion.matches) {
        position = index
        velocity = 0
        draw()
      } else if (!request) {
        previous = performance.now()
        request = requestAnimationFrame(settle)
      }
    }
    activate(index, isInstant)
  }

  const stop = () => {
    cancelAnimationFrame(request)
    request = 0
  }

  let drag: { id: number; x: number; from: number; at: number; samples: { x: number; time: number }[] } | undefined
  let hasDragged = false
  let dragFrame = 0
  stage.addEventListener('pointerdown', (event) => {
    hasDragged = false
    if (isRow || state !== 'open' || !event.isPrimary || event.button) return
    drag = { id: event.pointerId, x: event.clientX, from: position, at: target, samples: [{ x: event.clientX, time: event.timeStamp }] }
  })
  stage.addEventListener('pointermove', (event) => {
    if (drag?.id !== event.pointerId) return
    const moved = event.clientX - drag.x
    if (!hasDragged) {
      if (Math.abs(moved) < 6) return
      // Take over from here, also when the arches were still moving.
      hasDragged = true
      stop()
      stage.setPointerCapture(event.pointerId)
      drag.x = event.clientX
      drag.from = position
    }
    drag.samples.push({ x: event.clientX, time: event.timeStamp })
    // The last tenth of a second gives the speed, but never fewer than two points.
    while (drag.samples.length > 2 && event.timeStamp - drag.samples[0].time > 100) drag.samples.shift()
    const wanted = drag.from - (event.clientX - drag.x) / step
    const inside = clamp(wanted, 0, COUNT - 1)
    const beyond = wanted - inside
    position = inside + (beyond * 0.35) / (1 + Math.abs(beyond)) // elastic at both ends
    dragFrame ||= requestAnimationFrame(() => {
      dragFrame = 0
      draw()
      activate(clamp(Math.round(position), 0, COUNT - 1))
    })
  })
  const release = (event: PointerEvent) => {
    if (drag?.id !== event.pointerId) return
    const { samples, at } = drag
    drag = undefined
    // A last update may still be waiting: it would bring back the name of the look just left.
    cancelAnimationFrame(dragFrame)
    dragFrame = 0
    if (!hasDragged) return
    const first = samples[0]
    const last = samples[samples.length - 1]
    // A finger that rests before lifting has no speed left.
    const isMoving = last && event.timeStamp - last.time < 90 && last.time > first.time
    velocity = isMoving ? clamp((-(last.x - first.x) / step / (last.time - first.time)) * 1000, -9, 9) : 0
    // A flick always reaches the next look, and a strong one can pass over it.
    const near = Math.round(position + velocity * 0.16)
    const isFlick = Math.abs(velocity) > 0.6 && near === at
    show(clamp(isFlick ? at + Math.sign(velocity) : near, 0, COUNT - 1))
  }
  stage.addEventListener('pointerup', release)
  stage.addEventListener('pointercancel', release)

  // Trackpads: one look per sideways swipe
  let lastWheel = 0
  stage.addEventListener('wheel', (event) => {
    if (isRow || Math.abs(event.deltaX) <= Math.abs(event.deltaY)) return
    event.preventDefault()
    const isNew = event.timeStamp - lastWheel > 140
    lastWheel = event.timeStamp
    if (isNew && state === 'open') show(clamp(target + Math.sign(event.deltaX), 0, COUNT - 1))
  }, { passive: false })

  // Touching the popup shouldn't also stir the particles and their sound behind it.
  for (const type of ['pointerdown', 'pointermove'] as const) root.addEventListener(type, (event) => event.stopPropagation())

  // Order of appearance: outward from the arch in the middle.
  const setOrder = (from: number) =>
    arches.forEach((arch, index) => arch.style.setProperty('--order', String(Math.abs(index - from))))

  function choose(next: number) {
    if (next === side || state !== 'open') return
    side = next
    root.style.setProperty('--lead', '0.08s') // no need to wait for the arches this time
    setOrder(active)
    writeSide()
    writeName()
    onLook(active / (COUNT - 1))
    if (reducedMotion.matches) return
    // The sun dips and rises again while one figure takes the other's place.
    arches.forEach((arch, index) => {
      arch.querySelector('.arch-sun')!.animate(
        [{ translate: '0 0' }, { translate: '0 46%', offset: 0.36, easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)' }, { translate: '0 0' }],
        { duration: 1150 / settings.dress.speed, delay: (Math.abs(index - active) * 70) / settings.dress.speed, easing: 'cubic-bezier(0.5, 0, 0.8, 0.6)' },
      )
    })
  }

  const writeSide = () => {
    root.dataset.side = String(side)
    tabButtons.forEach((button, index) => button.setAttribute('aria-pressed', String(index === side)))
    arches.forEach((arch, index) => arch.setAttribute('aria-label', lookNames()[side][index] || `Look ${index + 1}`))
  }

  const writeTexts = () => {
    const { text, dress } = settings
    root.style.setProperty('--pace', String(1 / Math.max(dress.speed, 0.1)))
    root.style.setProperty('--sun', String(dress.sun))
    root.setAttribute('aria-label', text.dressLabel)
    eyebrow.textContent = text.dressLabel
    fillWords(title, text.dress)
    tabButtons[0].textContent = text.gentlemen
    tabButtons[1].textContent = text.ladies
    note.textContent = text.dressNote
    writeSide()
    if (active >= 0) writeName()
  }

  // The words on the page and the words of the title are the same words: fly each one across.
  const fly = (isOpening: boolean) => {
    const sources = [...(trigger?.querySelectorAll<HTMLElement>('.word') ?? [])]
    const targets = [...title.querySelectorAll<HTMLElement>('.word')]
    if (reducedMotion.matches || sources.length !== targets.length) return false
    const { speed } = settings.dress
    const moves = targets.map((target, index) => {
      const from = sources[index].getBoundingClientRect()
      const to = target.getBoundingClientRect()
      return `translate(${from.left - to.left}px, ${from.top - to.top}px) scale(${from.height / to.height})`
    })
    flights = targets.map((target, index) => {
      const frames = [{ transform: moves[index] }, { transform: 'none' }]
      return target.animate(isOpening ? frames : frames.reverse(), {
        duration: (isOpening ? 1050 : 720) / speed,
        delay: ((isOpening ? index : targets.length - 1 - index) * 45) / speed,
        easing: 'cubic-bezier(0.7, 0, 0.15, 1)',
        fill: 'both',
      })
    })
    return true
  }

  const setOpen = (isOpen: boolean) => {
    root.classList.toggle('is-open', isOpen)
    page.classList.toggle('is-away', isOpen)
  }

  const onKey = (event: KeyboardEvent) => {
    if (event.key === 'Escape') close()
    else if (event.key === 'ArrowRight' || event.key === 'ArrowLeft') {
      event.preventDefault()
      show(clamp(active + (event.key === 'ArrowRight' ? 1 : -1), 0, COUNT - 1))
    } else if (event.key === 'Tab') {
      // Keep the keyboard inside the popup
      const stops = [...root.querySelectorAll<HTMLElement>('button')].filter((stop) => stop.tabIndex >= 0)
      const edge = event.shiftKey ? stops[0] : stops[stops.length - 1]
      if (document.activeElement === edge) {
        event.preventDefault()
        stops[event.shiftKey ? stops.length - 1 : 0].focus()
      }
    }
  }

  function open(from: HTMLElement) {
    if (state !== 'closed') return
    trigger = from
    active = -1
    side = 0
    root.hidden = false
    writeTexts()
    root.style.removeProperty('--lead')
    measure()
    show(middle, true)
    setOrder(middle)

    const isFlying = fly(true)
    root.classList.toggle('is-flying', isFlying)
    if (isFlying) from.classList.add('is-lifted')
    root.getBoundingClientRect() // start the transitions from the closed state
    setOpen(true)
    page.inert = true
    state = 'open'
    onToggle(true)
    closeButton.focus({ preventScroll: true })
    window.addEventListener('keydown', onKey)
    // The phone's back button or gesture closes the popup, not the invitation.
    history.pushState({ looks: true }, '')
  }

  async function close(isBack = false) {
    if (state !== 'open') return
    state = 'closing'
    if (!isBack) history.back()
    window.removeEventListener('keydown', onKey)

    // Measure the page where it will rest, not while it is still on its way back.
    page.style.transition = 'none'
    page.classList.remove('is-away')
    flights.forEach((flight) => flight.cancel())
    const isFlying = fly(false)
    page.classList.add('is-away')
    page.getBoundingClientRect()
    page.style.transition = ''
    setOpen(false)
    onToggle(false)

    if (isFlying) await Promise.allSettled(flights.map((flight) => flight.finished))
    else await new Promise((done) => setTimeout(done, 450))
    trigger?.classList.remove('is-lifted')
    stop()
    cancelAnimationFrame(dragFrame)
    dragFrame = 0
    drag = undefined
    flights.forEach((flight) => flight.cancel())
    flights = []
    page.inert = false
    root.hidden = true
    state = 'closed'
    trigger?.focus({ preventScroll: true })
  }
  closeButton.addEventListener('click', () => close())
  window.addEventListener('popstate', () => close(true))

  return { open, updateText: () => state === 'open' && writeTexts() }
}
