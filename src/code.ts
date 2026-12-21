import { encode, QrCodeDataType } from 'uqr'

// Light modules around the code. Scanners need this margin to find its edges.
export const MARGIN = 3

export type Code = {
  size: number // modules per side, margin included
  isLight: (x: number, y: number) => boolean
  isCorner: (x: number, y: number) => boolean // the three big squares
}

export function createCode(text: string): Code {
  // Q still reads with a quarter of the code damaged. Longer links make a denser code, so
  // from a certain size it is better to trade some of that for bigger squares.
  let code = encode(text, { ecc: 'Q', border: MARGIN })
  if (code.version > 3) code = encode(text, { ecc: 'M', border: MARGIN })
  const { data, types, size } = code
  return {
    size,
    isLight: (x, y) => !data[y]?.[x],
    isCorner: (x, y) => types[y]?.[x] === QrCodeDataType.Position,
  }
}

// Plain version, for when the particles can't be shown.
export function drawCode(code: Code) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
  svg.setAttribute('viewBox', `0 0 ${code.size} ${code.size}`)
  svg.setAttribute('shape-rendering', 'crispEdges')
  svg.setAttribute('aria-hidden', 'true')
  const path = document.createElementNS('http://www.w3.org/2000/svg', 'path')
  let d = ''
  for (let y = 0; y < code.size; y++) {
    for (let x = 0; x < code.size; x++) if (!code.isLight(x, y)) d += `M${x} ${y}h1v1h-1z`
  }
  path.setAttribute('d', d)
  svg.append(path)
  return svg
}
