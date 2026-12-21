// iPhone Safari clips position: fixed layers at its status bar and toolbar, but shows
// normal page content behind them. So on iOS the canvas sits in a page that is slightly
// taller than the screen, held at a scroll position that leaves PAD px behind each bar.
const PAD = 120

// Extra canvas above and below the visible screen, in px. 0 when not in use.
export const bleed = { pad: 0 }

export function initBleed(app: HTMLElement) {
  if (!CSS.supports('-webkit-touch-callout', 'none')) return // iOS only

  const root = document.documentElement
  root.style.setProperty('--bleed', `${PAD}px`)
  history.scrollRestoration = 'manual'

  const pin = () => {
    const zoomed = (window.visualViewport?.scale ?? 1) > 1.01
    if (bleed.pad && !zoomed && Math.abs(window.scrollY - PAD) > 1) window.scrollTo(0, PAD)
  }

  const update = () => {
    // Text longer than the screen has to scroll, so use the plain fixed canvas there.
    const fits = app.offsetHeight <= parseFloat(getComputedStyle(app).minHeight) + 1
    const pad = fits ? PAD : 0
    if (pad !== bleed.pad) {
      bleed.pad = pad
      root.classList.toggle('is-bleeding', fits)
      if (!fits) window.scrollTo(0, 0)
    }
    pin()
  }

  new ResizeObserver(update).observe(app)
  window.addEventListener('scroll', pin, { passive: true })
  window.addEventListener('resize', pin)
  window.addEventListener('pageshow', pin)
  update()
}
