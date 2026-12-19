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
export const terrainDefense = (r) => defense[r.type] + (r.vp > 1 ? 15 : 0)
const capitals =
  '白石城 赤峰城 索伦堡 金穗城 蓝港 诺森堡 卡斯城 洛恩 海雾城 星沙堡 巴伦城 昆塔 维克 夏尔城 蒙特 达曼 海角 银松城 迦南 塞林 守望堡 森海 丹泽 灰山 莱希 蓝湾 克林 瀚沙 霜月 新维尔 米拉 北陆'.split(
    ' ',
  )

// Intersect the bisector half-planes around a site. The tag describes the
// incoming edge, so provinces sharing an edge also share its neighbor ID.
function polygon(a, sites, step, width, height) {
  let poly = [
    [0, 0, -1],
    [width, 0, -1],
    [width, height, -1],
    [0, height, -1],
  ]
  for (const b of sites) {
    if (a === b || (a.x - b.x) ** 2 + (a.y - b.y) ** 2 > 9 * step * step) continue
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

// Flood fill uses actual shared edges. Only the largest ocean is navigable.
function components(sites, land) {
  const seen = new Set(),
    groups = []
  for (const site of sites) {
    if (site.land !== land || seen.has(site)) continue
    const group = [site]
    seen.add(site)
    for (const p of group)
      for (const i of p.adj) {
        const q = sites[i]
        if (q.land === land && !seen.has(q)) {
          seen.add(q)
          group.push(q)
        }
      }
    groups.push(group)
  }
  return groups.sort((a, b) => b.length - a.length)
}

function assign(land, continents, count, rng) {
  // First seed each landmass, then allocate additional seats in proportion to area.
  const starts = [],
    groups = continents.map((c) => ({ area: c, capitals: [] }))
  for (let id = 0; id < count; id++) {
    const g = groups
      .slice()
      .sort(
        (a, b) =>
          b.area.length / (b.capitals.length || 0.01) - a.area.length / (a.capitals.length || 0.01),
      )[0]
    const choices = g.area.filter((p) => p.coast && p.home === undefined && p.links.length >= 2)
    if (!choices.length) return false
    let best = -1,
      chosen
    for (const p of choices) {
      const score = g.capitals.length
        ? Math.min(...g.capitals.map((c) => distance(c, p)))
        : p.links.length + rng()
      if (score > best) {
        best = score
        chosen = p
      }
    }
    Object.assign(chosen, { home: id, capital: id, name: capitals[id], type: 0 })
    starts.push({ capital: chosen, border: new Set(chosen.links), size: 1 })
    g.capitals.push(chosen)
  }
  let left = land.length - count
  while (left) {
    const before = left
    for (const g of starts.sort((a, b) => a.size - b.size)) {
      let best = Infinity,
        q
      for (const i of g.border) {
        const p = land[i]
        if (p.home !== undefined) {
          g.border.delete(i)
          continue
        }
        const d = distance(p, g.capital)
        if (d < best) {
          best = d
          q = p
        }
      }
      if (!q) continue
      q.home = g.capital.home
      for (const i of q.links) g.border.add(i)
      g.size++
      left--
    }
    if (before === left) return false
  }
  return starts.every((g) => g.size >= 4 && g.size < land.length * 0.58)
}

const namesA = '白黑青灰红蓝金银寒暮风雾远赤雪落东南西北岩龙云星碧月松柏杉海春秋'
const namesB = '河谷港林湾岭原湖山泉滩泽江门池关石野台峰溪峡浦城川沙洲田渡桥岛坡'
function splitWorld(sites, width, height, step, count, rng) {
  // Distort a set of seeded continental basins and leave channels between them.
  const n = Math.min(count, 3 + Math.floor(rng() * 4))
  const centers = []
  for (let i = 0; i < n; i++) {
    let pick,
      score = -1
    for (let j = 0; j < 18; j++) {
      const pos = { x: width * (0.15 + 0.7 * rng()), y: height * (0.17 + 0.66 * rng()) }
      const d = centers.length ? Math.min(...centers.map((c) => distance(c, pos))) : rng()
      if (d > score) {
        score = d
        pick = pos
      }
    }
    centers.push(pick)
  }
  const phase = rng() * 6.28
  for (const p of sites) {
    const { x, y } = p
    const w = {
      x: x + step * (1.15 * Math.sin(y / 210 + phase) + 0.45 * Math.cos(x / 125 + y / 100)),
      y: y + step * (1.2 * Math.cos(x / 235 - phase) + 0.55 * Math.sin(y / 107 - x / 160)),
    }
    const ds = centers.map((c) => distance(w, c)).sort((a, b) => a - b)
    const edge = Math.min(x, y, width - x, height - y) / step
    const shore =
      2.6 + Math.sin(x / 165 + y / 117 + phase) + 0.7 * Math.sin(y / 180 - x / 80) + (rng() - 0.5) * 1.45
    p.land =
      edge > Math.max(1.25, shore) &&
      ds[1] - ds[0] > step * (1.55 + rng() * 1.1) &&
      ds[0] < Math.sqrt((width * height) / n) * (0.67 + 0.16 * rng())
  }
  for (const lake of components(sites, false).slice(1)) for (const p of lake) p.land = true
  const groups = components(sites, true)
  const keep = groups.filter((g, i) => i < count && g.length >= 12)
  for (const g of groups) if (!keep.includes(g)) for (const p of g) p.land = false
  return keep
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
  const rng = random(seed),
    step = 80,
    cols = count > 16 ? 56 : 44,
    rows = count > 16 ? 36 : 30
  const width = cols * step,
    height = rows * step
  for (let attempt = 0; attempt < 64; attempt++) {
    const sites = Array.from({ length: rows * cols }, (_, id) => ({
      id,
      x: ((id % cols) + 0.5 + (rng() - 0.5) * 0.71) * step,
      y: (Math.floor(id / cols) + 0.5 + (rng() - 0.5) * 0.71) * step,
    }))
    for (const p of sites) {
      const near = []
      const row = Math.floor(p.id / cols),
        col = p.id % cols
      for (let j = Math.max(0, row - 3); j <= Math.min(rows - 1, row + 3); j++)
        for (let i = Math.max(0, col - 3); i <= Math.min(cols - 1, col + 3); i++)
          near.push(sites[j * cols + i])
      p.poly = polygon(p, near, step, width, height)
      p.adj = p.poly.map((v) => v[2]).filter((i) => i >= 0)
    }
    const groups = splitWorld(sites, width, height, step, count, rng)
    const land = sites.filter((p) => p.land),
      water = sites.filter((p) => !p.land)
    if (groups.length < 2 || land.length < sites.length * 0.3 || water.length < sites.length * 0.22)
      continue
    if (count === 2 && groups[0].length >= land.length * 0.56) continue
    land.forEach((p, i) => (p.id = i))
    water.forEach((p, i) => (p.id = i))
    for (const [i, g] of groups.entries()) for (const p of g) p.continent = i
    for (const p of sites) {
      const adjacent = p.adj.map((i) => sites[i])
      p.links = adjacent.filter((q) => q.land === p.land).map((q) => q.id)
      const across = adjacent.filter((q) => q.land !== p.land).map((q) => q.id)
      // Edge tag: land ID, -1 world edge, or -2 minus the water ID.
      for (const v of p.poly)
        if (v[2] >= 0) {
          const q = sites[v[2]]
          v[2] = q.land ? q.id : -2 - q.id
        }
      delete p.adj
      if (p.land) {
        p.waters = across
        p.coast = !!across.length
        p.type = rng() < 0.4 ? 0 : 1 + Math.floor(rng() * 3)
        p.name = namesA[p.id % 32] + namesB[Math.floor(p.id / 32) % 32] + (p.id < 1024 ? '郡' : '州')
      } else {
        p.shores = across
        p.name = (across.length ? '近海' : '远洋') + ' ' + String(p.id + 1).padStart(4, '0')
      }
    }
    if (assign(land, groups, count, rng)) {
      geography(land, rng)
      return { land, water, width, height, step, continents: groups.length }
    }
  }
  throw Error('地图生成失败，请换一个种子')
}

// A state is a connected group of provinces within one country's initial borders.
function geography(land, rng) {
  for (const root of land) {
    if (root.state !== undefined) continue
    const group = [root]
    root.state = root.id
    for (const p of group)
      for (const i of p.links) {
        const q = land[i]
        if (q.home === root.home && q.state === undefined && group.length < 8) {
          q.state = root.id
          group.push(q)
        }
      }
  }
  for (const p of land) {
    p.rivers = []
    p.vp = p.capital !== undefined ? 20 : p.id === p.state ? 4 : 1
    if (p.capital === undefined && p.links.some((i) => land[i].type === 2) && rng() < 0.28) p.type = 2
    p.population = (p.capital !== undefined ? 2800 : p.vp === 4 ? 480 : 85) + Math.floor(rng() * 190)
    p.population *= 1000
  }
  rivers(land, rng)
}

// Trace waterways along shared polygon edges. Each upstream vertex points
// to a downstream neighbor discovered by a flood from the coast.
function rivers(land, rng) {
  const nodes = new Map(),
    queue = []
  function vertex([x, y]) {
    const key = Math.round(x * 1000) + ',' + Math.round(y * 1000)
    if (!nodes.has(key)) nodes.set(key, { edges: [], distance: Infinity })
    return nodes.get(key)
  }
  for (const p of land)
    for (const [i, v] of p.poly.entries()) {
      const j = v[2],
        a = vertex(p.poly.at(i - 1)),
        b = vertex(v)
      if (j < 0) {
        for (const n of [a, b])
          if (n.distance !== 0) {
            n.distance = 0
            queue.push(n)
          }
      } else if (p.id < j) {
        a.edges.push({ node: b, left: p, right: land[j] })
        b.edges.push({ node: a, left: p, right: land[j] })
      }
    }
  for (const n of queue)
    for (const edge of n.edges) {
      if (edge.node.distance !== Infinity) continue
      edge.node.distance = n.distance + 1
      edge.node.down = { ...edge, node: n }
      queue.push(edge.node)
    }
  for (const p of land)
    if (p.type === 2 && !p.coast && rng() < 0.2) {
      let node = vertex(p.poly[0])
      while (node.down) {
        const { left, right } = node.down
        if (left.rivers.includes(right.id)) break
        left.rivers.push(right.id)
        right.rivers.push(left.id)
        node = node.down.node
      }
    }
}
