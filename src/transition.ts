import { bleed } from './bleed'
import { settings } from './settings'

// From the first page to the invitation in one move: the title glides up and shrinks into
// the crest above the text, while the button fades and the words begin to appear.
export async function showInvitation(intro: HTMLElement, invitation: HTMLElement, crest: HTMLElement) {
  const lockup = intro.querySelector<HTMLElement>('.lockup')!
  const button = intro.querySelector<HTMLElement>('.button')!
  const from = lockup.getBoundingClientRect()

  intro.inert = true
  intro.classList.add('is-drawn') // if the guest was faster than the particles
  intro.after(invitation)
  window.scrollTo(0, bleed.pad)

  const settle = () => {
    crest.append(lockup)
    intro.remove()
    window.scrollTo(0, bleed.pad)
    invitation.focus({ preventScroll: true })
  }
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return settle()

  // Adding the invitation can move the page, so measure the title again.
  const base = lockup.getBoundingClientRect()
  const to = crest.getBoundingClientRect()
  const move = (box: DOMRect) =>
    `translate(${box.left - base.left}px, ${box.top - base.top}px) scale(${box.width / base.width})`

  button.animate(
    [
      { opacity: 1, transform: 'none' },
      { opacity: 0, transform: 'translateY(16px)' },
    ],
    { duration: 400, easing: 'ease-in', fill: 'forwards' },
  )
  lockup.style.transformOrigin = '0 0'
  const glide = lockup.animate([{ transform: move(from) }, { transform: move(to) }], {
    duration: settings.reveal.logoSeconds * 1000,
    easing: 'cubic-bezier(0.7, 0, 0.15, 1)',
    fill: 'forwards',
  })
  await glide.finished.catch(() => {})
  settle()
  glide.cancel()
  lockup.style.transformOrigin = ''
}
