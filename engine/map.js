// Deterministic geography. Only seed and faction count are needed to reconstruct it.
export function random(seed) {
  let x = 2166136261
  for (const ch of String(seed)) x = Math.imul(x ^ ch.charCodeAt(0), 16777619)
  return () => {
    x |= 0
    x = (x + 0x6d2b79f5) | 0
    let z = Math.imul(x ^ (x >>> 15), 1 | x)
    z ^= z + Math.imul(z ^ (z >>> 7), 61 | z)
    return ((z ^ (z >>> 14)) >>> 0) / 4294967296
  }
}

export const nations =
  '维兰联邦 赤岩帝国 索伦王国 奥兰公国 西岚联盟 诺森共和国 卡斯提亚 洛恩王国 云海邦 阿斯塔 巴伦联邦 昆塔王国 东维克 夏尔公国 蒙特拉 达曼联盟 海角联邦 银松王国 迦南公国 塞林帝国 守望邦 森海联盟 丹泽王国 灰山联邦 莱希公国 蓝湾联盟 克林共和国 瀚沙王国 霜月联邦 新维尔 米拉公国 北陆帝国'.split(
    ' ',
  )
export const terrain = ['平原', '森林', '山地', '丘陵']
export const defense = [0, 15, 35, 20]
export const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y)
const capitals =
  '白石城 赤峰城 索伦堡 金穗城 蓝港 诺森堡 卡斯城 洛恩 海雾城 星沙堡 巴伦城 昆塔 维克 夏尔城 蒙特 达曼 海角 银松城 迦南 塞林 守望堡 森海 丹泽 灰山 莱希 蓝湾 克林 瀚沙 霜月 新维尔 米拉 北陆'.split(
    ' ',
  )

// Intersect the bisector half-planes around a site. The tag describes the
// incoming edge, so provinces sharing an edge also share its neighbor ID.
function polygon(a, sites, step) {
  let poly = [
    [-500, -500, -1],
    [1700, -500, -1],
    [1700, 1400, -1],
    [-500, 1400, -1],
  ]
  for (const b of sites) {
    if (a === b || distance(a, b) > step * 3.6) continue
    const dx = b.x - a.x,
      dy = b.y - a.y
    const half = (b.x * b.x + b.y * b.y - a.x * a.x - a.y * a.y) / 2
    const side = (p) => p[0] * dx + p[1] * dy - half
    const next = []
    let u = poly.at(-1)
    for (const v of poly) {
      const s = side(u),
        t = side(v)
      if (s <= 0 !== t <= 0) {
        const f = s / (s - t)
        next.push([u[0] + f * (v[0] - u[0]), u[1] + f * (v[1] - u[1]), s <= 0 ? v[2] : b.id])
      }
      if (t <= 0) next.push(v)
      u = v
    }
    poly = next
  }
  return poly
}

function assign(land, count, rng) {
  const nearest = (x, y, valid = () => true) =>
    land.filter(valid).sort((a, b) => distance(a, { x, y }) - distance(b, { x, y }))[0]
  const starts = []
  for (let i = 0; i < count; i++) {
    let a
    if (count <= 7) {
      const angle =
        ((i - (count >= 5 ? 1 : 0)) * Math.PI * 2) / (count >= 5 ? count - 1 : count) -
        0.12 +
        (rng() - 0.5) * 0.24
      const r = count >= 5 && !i ? 0 : 0.66
      a = nearest(
        600 + 500 * r * Math.cos(angle),
        450 + 380 * r * Math.sin(angle),
        (p) => p.home === undefined,
      )
    } else if (!i) a = nearest(600, 450)
    else {
      const score = (p) => Math.min(...starts.map((b) => distance(p, b))) * (p.coast ? 0.74 : 1)
      a = land.filter((p) => p.home === undefined).sort((a, b) => score(b) - score(a))[0]
    }
    a.home = i
    a.capital = i
    a.name = capitals[i]
    a.type = 0
    starts.push(a)
  }
  const groups = starts.map((p) => [p])
  // Expand through existing borders. Give the smallest territories first pick.
  let remaining = land.length - count
  while (remaining) {
    let progress = 0
    for (const group of [...groups].sort((a, b) => a.length - b.length)) {
      const options = group
        .flatMap((p) => p.links)
        .map((id) => land[id])
        .filter((b) => b.home === undefined)
      if (!options.length) continue
      const d = (p) => distance(group[0], p)
      const next = options.sort((a, b) => d(a) - d(b))[0]
      next.home = group[0].home
      group.push(next)
      remaining--
      progress++
    }
    if (!progress) return false
  }
  return groups.every((g) => g.length >= 3)
}

export function generate(seed, count) {
  if (
    !Number.isInteger(count) ||
    count < 2 ||
    count > 32 ||
    typeof seed !== 'string' ||
    !seed.length ||
    seed.length > 48
  )
    throw Error('种子或阵营数无效')
  const rng = random(seed)
  const step = Math.min(102, 280 / Math.sqrt(count))
  for (let attempt = 0; attempt < 50; attempt++) {
    const sites = []
    const phase = rng() * 6.28
    for (let j = -Math.ceil(650 / step); j <= Math.ceil(650 / step); j++) {
      for (let i = -Math.ceil(810 / step); i <= Math.ceil(810 / step); i++) {
        const x = (i + (j % 2) * 0.5 + (rng() - 0.5) * 0.61) * step
        const y = (j * 0.89 + (rng() - 0.5) * 0.6) * step
        const t = Math.atan2(y / 383, x / 525)
        const r = Math.hypot(x / 525, y / 383)
        const edge =
          1 +
          0.086 * Math.sin(5 * t + phase) +
          0.059 * Math.sin(9 * t - phase) +
          0.043 * Math.cos(13 * t) +
          0.13 * (rng() - 0.5)
        sites.push({ x: 600 + x, y: 450 + y, land: r < edge, id: -1 })
      }
    }
    const land = sites.filter((p) => p.land)
    land.forEach((p, i) => (p.id = i))
    for (const p of land) {
      p.poly = polygon(p, sites, step)
      p.coast = p.poly.some((v) => v[2] === -1)
      p.links = p.poly.map((v) => v[2]).filter((id) => id >= 0)
      p.type = rng() < 0.4 ? 0 : 1 + Math.floor(rng() * 3)
      p.name =
        '白黑青灰红蓝金银寒暮风雾远赤雪落东南西北岩龙云星碧月松柏杉海春秋'[p.id % 32] +
        '河谷港林湾岭原湖山泉'[Math.floor(p.id / 32)] +
        '郡'
    }
    if (assign(land, count, rng)) return { land, step }
  }
  throw Error('地图生成失败，请换一个种子')
}
