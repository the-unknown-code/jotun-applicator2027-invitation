import defaults from './settings.json'

export type Settings = typeof defaults

// Every adjustable value. Defaults live in settings.json; the debug panel edits this copy.
export const settings: Settings = structuredClone(defaults)

export function applyStyles() {
  const { layout, colors } = settings
  const values = {
    '--bg': colors.background,
    '--text': colors.text,
    '--accent': colors.accent,
    '--logo-phone': `${layout.logoWidthPhone}px`,
    '--logo-desktop': `${layout.logoWidthDesktop}px`,
    '--logo-offset': `${layout.logoTop}px`,
    '--artwork-phone': layout.artworkScalePhone,
    '--artwork-desktop': layout.artworkScaleDesktop,
    '--artwork-offset': `${layout.artworkOffset}svh`,
    '--intro-gap': `${layout.buttonGap}px`,
    '--text-phone': settings.textSize.phone,
    '--text-desktop': settings.textSize.desktop,
    '--text-paragraph': settings.textSize.paragraph,
    '--text-details': settings.textSize.details,
    '--text-rsvp': settings.textSize.rsvp,
    '--gap-phone': `${settings.textSize.detailsGapPhone}px`,
    '--gap-desktop': `${settings.textSize.detailsGapDesktop}px`,
    '--crest-phone': `${settings.reveal.logoWidthPhone}px`,
    '--crest-desktop': `${settings.reveal.logoWidthDesktop}px`,
    '--jotun-scale': settings.reveal.jotunScale,
    '--reveal-delay': `${settings.reveal.textDelay}s`,
    '--reveal-pace': 1 / Math.max(settings.reveal.textSpeed, 0.1),
    '--code-phone': `${settings.code.sizePhone}px`,
    '--code-desktop': `${settings.code.sizeDesktop}px`,
    '--button-text': `${layout.buttonText}px`,
  }
  document.documentElement.dataset.frame = layout.buttonFrame
  for (const [name, value] of Object.entries(values)) {
    document.documentElement.style.setProperty(name, String(value))
  }
}
