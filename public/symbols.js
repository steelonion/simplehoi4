// Presentation only. The simulation never receives an inferred branch or a symbol code.
// Tank and heavy tank battalions share one symbol. Break ties independently of input order.
const precedence = ['T', 'K', 'O', 'M', 'C', 'B', 'X', 'A', 'I']
const names = {
  I: '步兵',
  T: '装甲',
  K: '机械化步兵',
  O: '摩托化步兵',
  M: '山地步兵',
  C: '骑兵',
  B: '反坦克',
  X: '防空',
  A: '炮兵',
  S: '通信',
  F: '维修',
  E: '工兵',
  L: '后勤',
  H: '医疗',
  R: '侦察',
  G: '支援炮兵',
  V: '防空',
  W: '反坦克',
  Z: '重装甲',
}
export const symbolName = (code) => names[code] || '未编入作战营'
function mostCommon(counts) {
  let winner = null,
    max = 0
  for (const code of precedence)
    if (counts[code] > max) {
      winner = code
      max = counts[code]
    }
  return winner
}
export function divisionSymbol(counts) {
  return mostCommon({ ...counts, T: (counts.T || 0) + (counts.Z || 0) })
}
export function stackSymbols(compositions) {
  const counts = {}
  for (const units of compositions) {
    const code = divisionSymbol(units)
    counts[code] = (counts[code] || 0) + 1
  }
  return {
    code: mostCommon(counts),
    summary: precedence
      .filter((c) => counts[c])
      .map((c) => names[c] + ' × ' + counts[c])
      .join('、'),
  }
}

// NATO-style land unit frames. SVG and Canvas share the same drawing paths.
const frames = {
  friend: { fill: '#9fd8f2', path: 'M3 11H33V31H3Z', scale: 1 },
  neutral: { fill: '#a6dfaa', path: 'M6 9H30V33H6Z', scale: 0.8 },
  hostile: { fill: '#ff9b93', path: 'M18 7L34 21L18 35L2 21Z', scale: 0.54 },
}
const sizeMarks = {
  division: 'M10 1L16 7M16 1L10 7M20 1L26 7M26 1L20 7',
  battalion: 'M15 1V8M21 1V8',
  company: 'M18 1V8',
}
const cross = 'M3 11L33 31M3 31L33 11'
const tracks = 'M12 15H24A6 6 0 0 1 24 27H12A6 6 0 0 1 12 15Z'
const dot = 'M14.7 21a3.3 3.3 0 1 0 6.6 0a3.3 3.3 0 1 0 -6.6 0'
const diagonal = 'M3 31L33 11'
const antitank = 'M3 31L18 11L33 31'
const airDefense = 'M3 31Q18 0 33 31'
const signs = {
  I: cross,
  T: tracks,
  Z: tracks,
  K: cross + tracks,
  O: 'M3 11L33 26M3 26L33 11M3 26H33M8 28.5h4M16 28.5h4M24 28.5h4',
  M: cross + 'M10 31L18 24L26 31',
  C: diagonal,
  R: diagonal,
  B: antitank,
  W: antitank,
  X: airDefense,
  V: airDefense,
  A: dot,
  G: dot,
  E: 'M7 27V16H29V27M18 16V27',
  S: 'M5 25L16 15L20 26L31 16',
  F: 'M13 14L9 18L13 22L17 18L25 26M12 27L23 16M21 14L26 19',
  H: 'M18 13V29M10 21H26',
  L: 'M5 21H31M9 16H27M9 26H27',
}
const ink = '#101e25'
export function affiliation(selfOrAlly, atWar) {
  return selfOrAlly ? 'friend' : atWar ? 'hostile' : 'neutral'
}
export function symbolSVG(code, size = 'division', identity = 'friend') {
  const f = frames[identity]
  const label = symbolName(code) + (code ? { division: '师', battalion: '营', company: '连' }[size] : '')
  const sign = signs[code] || ''
  const fill = sign === dot ? ink : 'none'
  return `<svg class="nato" data-symbol="${code || ''}" role="img" aria-label="${label}" viewBox="0 0 36 36" stroke="${ink}" stroke-width="2" fill="none">
    <title>${label}</title>
    <path d="${sizeMarks[size]}" stroke="#f5e6c1"/>
    <path d="${f.path}" fill="${f.fill}"/>
    <path d="${sign}" transform="translate(18 21) scale(${f.scale}) translate(-18 -21)" stroke-width="${code === 'H' ? 4 : 2}" fill="${fill}"/>
  </svg>`
}
const paths = new Map()
function path(d) {
  if (!paths.has(d)) paths.set(d, new Path2D(d))
  return paths.get(d)
}
export function drawDivision(g, x, y, code, identity) {
  const f = frames[identity]
  g.save()
  g.translate(x, y)
  g.strokeStyle = '#fff5d6'
  g.lineWidth = 2
  g.stroke(path(sizeMarks.division))
  g.fillStyle = f.fill
  g.strokeStyle = ink
  g.fill(path(f.path))
  g.stroke(path(f.path))
  g.translate(18, 21)
  g.scale(f.scale, f.scale)
  g.translate(-18, -21)
  const d = signs[code]
  if (d === dot) {
    g.fillStyle = ink
    g.fill(path(d))
  }
  g.stroke(path(d))
  g.restore()
}
