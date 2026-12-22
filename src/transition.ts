import { bleed } from './bleed'
import { settings } from './settings'

// From the first page to the invitation in one move: the title glides up and shrinks into
// the crest above the text. The Jotun logo joins it, in its key visual place, while the button fades and the words begin to appear.
export async function showInvitation(intro: HTMLElement, invitation: HTMLElement, crest: HTMLElement, logo: HTMLElement) {
  const lockup = intro.querySelector<HTMLElement>('.lockup')!
  const button = intro.querySelector<HTMLElement>('.button')!
  const from = lockup.getBoundingClientRect()

  const logoFrom = logo.getBoundingClientRect()

  intro.inert = true
  document.documentElement.classList.add('is-invited') // the logo's own row is no longer needed
  intro.classList.add('is-drawn') // if the guest was faster than the particles
  intro.after(invitation)
  window.scrollTo(0, bleed.pad)

  const settle = () => {
    lockup.append(logo)
    crest.append(lockup)
    intro.remove()
    window.scrollTo(0, bleed.pad)
    invitation.focus({ preventScroll: true })
  }
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return settle()

  // Adding the invitation can move the page, so measure the title again.
  const base = lockup.getBoundingClientRect()
  const logoBase = logo.getBoundingClientRect()
  const to = crest.getBoundingClientRect()
  type Box = Pick<DOMRect, 'left' | 'top' | 'width'>
  const move = (box: Box, start: Box = base) =>
    `translate(${box.left - start.left}px, ${box.top - start.top}px) scale(${box.width / start.width})`

  // The key visual is 1628 px wide here, with the logo's bottom edge centred at 813, 205.
  // Same numbers as .crest .logo in style.css.
  const unit = to.width / 1628
  const width = 286 * settings.reveal.jotunScale * unit
  const logoTo = {
    left: to.left + 813 * unit - width / 2,
    top: to.top + 205 * unit - (width * logoBase.height) / logoBase.width,
    width,
  }

  button.animate(
    [
      { opacity: 1, transform: 'none' },
      { opacity: 0, transform: 'translateY(16px)' },
    ],
    { duration: 400, easing: 'ease-in', fill: 'forwards' },
  )
  lockup.style.transformOrigin = '0 0'
  logo.style.transformOrigin = '0 0'
  const timing: KeyframeAnimationOptions = {
    duration: settings.reveal.logoSeconds * 1000,
    easing: 'cubic-bezier(0.7, 0, 0.15, 1)',
    fill: 'forwards',
  }
  const glide = lockup.animate([{ transform: move(from) }, { transform: move(to) }], timing)
  const logoGlide = logo.animate([{ transform: move(logoFrom, logoBase) }, { transform: move(logoTo, logoBase) }], timing)
  await glide.finished.catch(() => {})
  settle()
  glide.cancel()
  logoGlide.cancel()
  lockup.style.transformOrigin = ''
  logo.style.transformOrigin = ''
}
