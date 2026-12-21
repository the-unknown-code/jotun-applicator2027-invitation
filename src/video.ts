// Recording mode: add ?video to the address. The button and the cursor are hidden, and an
// invisible hand plays with the particles, so the page can simply be screen recorded.
// It uses ordinary pointer events, so the particles and the sound react as they do to a
// real hand.

const START = 1.6 // seconds of calm first, while the title is forming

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

  let time = 0
  let travel = 0
  let previous = performance.now()
  const move = (now: number) => {
    requestAnimationFrame(move)
    const delta = Math.min(Math.max(now - previous, 0) / 1000, 0.1)
    previous = now
    time += delta
    if (time < START) return

    // Like a hand: long sweeps, now and then a quick flick, now and then a rest
    const t = time - START
    const sweep = 0.85 + 0.3 * Math.sin(t * 0.7)
    const flick = 1.1 * Math.max(0, Math.sin(t * 0.83 - 0.6)) ** 6
    const rest = Math.min(1, Math.max(0, 1.2 + 1.05 * Math.sin(t * 0.6 + 1.2)))
    travel += delta * (sweep + flick) * rest * Math.min(1, t / 1.2)

    // Wide loops that never quite repeat, across the whole screen (-1 to 1)
    const x = 0.68 * Math.sin(travel * 1.55 - 0.9) + 0.24 * Math.sin(travel * 3.7 + 0.4)
    const y = 0.62 * Math.cos(travel * 1.13 + 0.5) + 0.26 * Math.sin(travel * 2.9)
    window.dispatchEvent(
      new PointerEvent('pointermove', {
        pointerType: 'mouse',
        clientX: ((x + 1) / 2) * window.innerWidth,
        clientY: ((y + 1) / 2) * window.innerHeight,
      }),
    )
  }
  requestAnimationFrame(move)
}
