import { createCode, drawCode } from './code'
import { el } from './dom'
import { codeText, whatsApp } from './guest'
import { settings } from './settings'

// One span per word, so words can appear one after another. **Words** between double
// asterisks are emphasised. A word can be partly emphasised, as in "**2026**,".
function toWords(text: string, isRich = false) {
  const nodes: (HTMLElement | string)[] = []
  let word: HTMLElement | undefined
  const parts = isRich ? text.split('**') : [text]
  parts.forEach((part, index) => {
    for (const piece of part.split(/(\s+)/)) {
      if (!piece) continue
      if (/^\s/.test(piece)) {
        nodes.push(piece)
        word = undefined
        continue
      }
      if (!word) nodes.push((word = el('span', 'word')))
      word.append(index % 2 ? el('strong', '', piece) : piece)
    }
  })
  return nodes
}

// Fine line icons, drawn on a 16 x 16 grid
const ICONS = {
  location: '<path d="M8 14.6S3 9.9 3 6.4a5 5 0 0 1 10 0c0 3.5-5 8.2-5 8.2Z"/><circle cx="8" cy="6.4" r="1.8"/>',
  date: '<rect x="2" y="3.2" width="12" height="11" rx="1.2"/><path d="M2 6.8h12M5.2 1.4v3.4M10.8 1.4v3.4"/>',
  dress: '<path d="M6.2 4.2A1.9 1.9 0 1 1 8.9 6Q8 6.4 8 7.4L14.4 11.6A.9.9 0 0 1 13.9 13.2H2.1A.9.9 0 0 1 1.6 11.6L8 7.4"/>',
}

const asLink = (text: string) => (/^(https?|tel|mailto|sms):/i.test(text) ? text : '')

export function createInvitation(openLooks: (trigger: HTMLElement) => void) {
  const section = el('section', 'invitation')
  section.tabIndex = -1
  section.setAttribute('aria-label', 'Invitation')

  // The code stays the same element while the text changes, because the particles follow it.
  const code = el('a', 'code')

  // Where the title from the first page comes to rest.
  const crest = el('div', 'crest')

  const update = () => {
    const { text } = settings
    const parts: HTMLElement[] = [el('span', 'rule')]

    if (text.invitation) {
      const lead = el('p', 'lead')
      lead.append(...toWords(text.invitation, true))
      parts.push(lead)
    }

    const pair = (label: string, value: string, href = '', icon = '') => {
      if (!value) return []
      const list = el('dl')
      const detail = el('dd')
      if (href) {
        const anchor = el('a')
        anchor.append(...toWords(value))
        Object.assign(anchor, { href, target: '_blank', rel: 'noopener' })
        detail.append(anchor)
      } else detail.append(...toWords(value))
      const title = el('dt')
      if (icon) {
        const mark = el('span', 'word icon')
        mark.innerHTML = `<svg viewBox="0 0 16 16" aria-hidden="true">${icon}</svg>`
        title.append(mark)
      }
      title.append(...toWords(label))
      list.append(title, detail)
      return [list]
    }
    // The dress code opens a popup with examples. See looks.ts.
    const dress = pair(text.dressLabel, text.dress, '', ICONS.dress)
    dress.forEach((list) => {
      list.classList.add('dress')
      const detail = list.querySelector('dd')!
      const button = el('button', 'dress-button')
      button.setAttribute('aria-haspopup', 'dialog')
      button.append(...detail.childNodes)
      button.addEventListener('click', () => openLooks(button))
      detail.append(button)
    })
    // Side by side, with a fine line between them
    const row = el('div', 'details')
    row.append(
      ...pair(text.locationLabel, text.location, '', ICONS.location),
      ...pair(text.dateLabel, text.date, '', ICONS.date),
      ...dress,
    )
    row.style.setProperty('--columns', String(row.childElementCount))
    // The small button below them, in the middle of the page
    const trigger = dress[0]?.querySelector<HTMLElement>('.dress-button')
    if (trigger && text.dressButton) {
      const more = el('button', 'dress-more')
      more.setAttribute('aria-haspopup', 'dialog')
      more.append(el('span', 'dress-cue', text.dressButton))
      more.addEventListener('click', () => openLooks(trigger))
      row.append(more)
    }
    if (row.childElementCount) parts.push(row)
    const contact = pair(text.rsvpLabel, text.rsvp, whatsApp(text.rsvp))
    contact.forEach((list) => list.classList.add('rsvp'))
    parts.push(el('span', 'rule'), ...contact)

    const words = el('div', 'words')
    words.append(...parts)

    // The order in which everything appears, in steps. Each block starts a little before
    // the one above has finished.
    let step = 0
    for (const part of parts) {
      const items = part.matches('.rule') ? [part] : [...part.querySelectorAll<HTMLElement>('.word')]
      if (part === row) {
        // The three details open together, slightly after one another
        const columns = [...row.querySelectorAll('dl')]
        columns.forEach((column, index) => {
          column.style.setProperty('--step', String(step + index * 4))
          column.querySelectorAll<HTMLElement>('.word').forEach((word, place) => {
            word.style.setProperty('--step', String(step + index * 4 + place * 1.5))
          })
        })
        step += columns.length * 4 + 2
        continue
      }
      items.forEach((item, index) => item.style.setProperty('--step', String(step + index)))
      step += part.matches('.rule') ? 4 : items.length * 0.8 + 1
    }

    code.replaceChildren()
    const content = codeText()
    const target = asLink(content)
    if (content) code.append(drawCode(createCode(content)))
    if (target) Object.assign(code, { href: target, target: '_blank', rel: 'noopener' })
    else code.removeAttribute('href')
    code.setAttribute('aria-label', `${text.rsvpLabel} QR code`)

    const pass = el('div', 'pass')
    pass.hidden = !content
    pass.append(code)
    section.replaceChildren(crest, words, pass)
  }
  update()

  return {
    section,
    code,
    crest,
    // For edits in the debug panel: change the text without playing the entrance again.
    updateText() {
      if (section.isConnected) section.classList.add('is-settled')
      update()
    },
  }
}
