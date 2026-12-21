import { settings } from './settings'

// Each guest has a personal link, such as https://…/?id=K7M2QX9P, and a QR code of their
// own made from it. Without an id, the page shows the general code.
const id = new URLSearchParams(location.search).get('id')?.trim() ?? ''

export const guest = {
  id: /^[\w-]{1,64}$/.test(id) ? id : '',
}

const personalLink = () => `${location.origin}${location.pathname}?id=${guest.id}`

// Fills {id} and {link} with the guest's own.
const fill = (template: string) =>
  template.trim().replaceAll('{link}', guest.id ? personalLink() : '').replaceAll('{id}', guest.id)

// What the QR code says, and where a tap on it goes.
export const codeText = () => fill((guest.id && settings.text.guestCode) || settings.text.codeLink)

// A WhatsApp chat with the phone number in the text, so the two always match.
// Indonesian numbers can also be written the local way, starting with 0.
export function whatsApp(text: string) {
  const digits = text.match(/\+?\d[\d\s().-]{6,}\d/)?.[0].replace(/\D/g, '')
  return digits ? `https://wa.me/${digits.replace(/^0+/, '62')}` : ''
}
