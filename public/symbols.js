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
const colors = [
  '#97b581',
  '#dc8368',
  '#b59ac2',
  '#ddbd70',
  '#80afce',
  '#69b9ad',
  '#d3a77d',
  '#a1a8d7',
  '#b7c47e',
]
export const color = (i) => colors[i] || 'hsl(' + Math.round((i * 137.5) % 360) + ' 45% 63%)'
export const outlines = { own: '#70c8ff', ally: '#78e7a2', neutral: '#d0d2cd', hostile: '#ff7569' }
const relations = { own: '己方', ally: '盟友', neutral: '中立', hostile: '敌方' }
const paper = '#eee9d8'
const frame = 'M3 11H33V31H3Z'
// Use the same 18 × 12 flag artwork on the map, in lists and in the lobby.
const flagLayers = [
  ['M0 0H18V12H0Z', null],
  ['M0 0H18V2H0ZM0 10H18V12H0Z', '#0004'],
  ['M0 2H18V3H0ZM0 9H18V10H0Z', '#f6e4b3'],
  ['M9 2L10.2 4.6L13 4.9L10.8 6.8L11.5 9.7L9 8.2L6.5 9.7L7.2 6.8L5 4.9L7.8 4.6Z', '#fff7de'],
]
function flagPaths(owner) {
  return flagLayers.map(([d, fill]) => `<path d="${d}" fill="${fill || color(owner)}"/>`).join('')
}
export const flag = (owner) =>
  `<svg class="flag" viewBox="0 0 18 12" aria-hidden="true">${flagPaths(owner)}</svg>`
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
export function affiliation(self, ally, atWar) {
  return self ? 'own' : atWar ? 'hostile' : ally ? 'ally' : 'neutral'
}
export function symbolSVG(code, size = 'division', identity = 'own', owner) {
  const counter = size === 'division' && owner !== undefined
  const label =
    (counter ? relations[identity] + ' ' : '') +
    symbolName(code) +
    (code ? { division: '师', battalion: '营', company: '连' }[size] : '')
  const sign = signs[code] || ''
  return `<svg class="nato${counter ? ' counter' : ''}" data-symbol="${code || ''}" role="img" aria-label="${label}" viewBox="${counter ? '0 0 46 40' : '0 0 36 36'}" fill="none">
    <title>${label}</title>
    ${counter ? `<rect x="1" y="1" width="44" height="38" rx="2" fill="#14221f" stroke="${outlines[identity]}" stroke-width="2"/><g data-flag="${owner}" transform="translate(4 3) scale(.85)">${flagPaths(owner)}</g>` : ''}
    <path d="${sizeMarks[size]}" stroke="#f5e6c1" stroke-width="2" transform="translate(${counter ? '13 4' : '0 0'})"/>
    <g stroke="${ink}" stroke-width="2" transform="translate(${counter ? '5 4' : '0 0'})">
      <path d="${frame}" fill="${paper}"/>
      <path d="${sign}" stroke-width="${code === 'H' ? 4 : 2}" fill="${sign === dot ? ink : 'none'}"/>
    </g>
  </svg>`
}
const paths = new Map()
function path(d) {
  if (!paths.has(d)) paths.set(d, new Path2D(d))
  return paths.get(d)
}
// The enclosing counter supplies the relationship outline and the strength bars.
export function drawDivision(g, owner, code) {
  g.save()
  g.translate(4, 3)
  for (const [d, fill] of flagLayers) {
    g.fillStyle = fill || color(owner)
    g.fill(path(d))
  }
  g.translate(11, 2)
  g.strokeStyle = '#fff5d6'
  g.lineWidth = 2
  g.stroke(path(sizeMarks.division))
  g.translate(-11, 0)
  g.fillStyle = paper
  g.strokeStyle = ink
  g.fill(path(frame))
  g.stroke(path(frame))
  const d = signs[code]
  if (d === dot) {
    g.fillStyle = ink
    g.fill(path(d))
  }
  g.stroke(path(d))
  g.restore()
}
