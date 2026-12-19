import { drawDivision, stackSymbols, affiliation } from './symbols.js'
import { allied, war } from '/engine/diplomacy.js'
import { spec, readiness, templateOf } from '/engine/mobilization.js'
import { nations, terrain } from '/engine/map.js'
import { control } from '/engine/theater.js'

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
const terrains = ['#d6c689', '#83b685', '#b2ac9f', '#cca574']
const ink = '#182726'
function polygon(p) {
  const path = new Path2D()
  for (const [x, y] of p.poly) path.lineTo(x, y)
  path.closePath()
  return path
}
// Repeat simple hatches in map coordinates, with no raster or sprite assets.
function pattern(g, type) {
  const sample = document.createElement('canvas')
  const size = type === 4 ? 18 : 11
  sample.width = sample.height = size
  const c = sample.getContext('2d')
  c.strokeStyle = type === 4 ? '#bee5ed30' : '#192d3145'
  c.fillStyle = '#15262742'
  if (type === 0) c.fillRect(3, 3, 1.6, 1.6)
  if (type === 1 || type === 2) {
    c.moveTo(0, size)
    c.lineTo(size, 0)
    if (type === 2) {
      c.moveTo(0, 0)
      c.lineTo(size, size)
    }
  }
  if (type === 3) {
    c.moveTo(0, 7)
    c.lineTo(5, 3)
    c.lineTo(11, 7)
  }
  if (type === 4) {
    c.moveTo(0, 7)
    c.lineTo(8, 7)
    c.moveTo(9, 15)
    c.lineTo(17, 15)
  }
  c.stroke()
  return g.createPattern(sample, 'repeat')
}
function stroke(g, path, col, w) {
  g.lineWidth = w
  g.strokeStyle = col
  g.stroke(path)
}
function label(g, x, y, text, size, fill = ink, edge = '#fff4d494') {
  g.font = 'bold ' + size + 'px sans-serif'
  g.textAlign = 'center'
  g.textBaseline = 'middle'
  g.lineWidth = 2.8
  g.strokeStyle = edge
  g.strokeText(text, x, y)
  g.fillStyle = fill
  g.fillText(text, x, y)
}
function fleetMarker(g, x, y, tone, count) {
  const w = Math.max(40, 25 + String(count).length * 8)
  g.fillStyle = '#16221f'
  g.fillRect(x - w / 2, y - 10, w, 20)
  g.lineWidth = 1
  g.strokeStyle = '#f2dfaf'
  g.strokeRect(x - w / 2, y - 10, w, 20)
  g.fillStyle = tone
  g.fillRect(x - w / 2 + 3, y - 7, 16, 14)
  label(g, x - w / 2 + 11, y, '舰', 11, ink, 'transparent')
  label(g, x + 10, y, count, 12, '#fff4d9', 'transparent')
}
function stack(s, list) {
  return stackSymbols(list.map((u) => templateOf(s.players[u.owner], u).counts))
}
function armyMarker(g, x, y, s, list, seat, chosen, unit) {
  const owner = list[0].owner
  const identity = affiliation(owner === seat || allied(s, seat, owner), war(s, seat, owner))
  const scale = chosen ? 1 : Math.min(1, Math.max(0.62, unit / 60))
  const avg = (fn) => list.reduce((n, u) => n + fn(u), 0) / list.length
  const w = list.length >= 100 ? 66 : 58
  g.save()
  g.translate(Math.round(x - (w * scale) / 2), Math.round(y - 22 * scale))
  g.scale(scale, scale)
  g.fillStyle = '#14221f'
  g.fillRect(0, 0, w, 44)
  g.strokeStyle = chosen ? '#fff58d' : '#cccfb9'
  g.lineWidth = chosen ? 2 : 1
  g.strokeRect(0, 0, w, 44)
  drawDivision(g, 2, 1, stack(s, list).code, identity)
  g.fillStyle = color(owner)
  g.fillRect(39, 5, w - 43, 5)
  label(g, (w + 35) / 2, 23, list.length, 13, '#fff4d9', 'transparent')
  g.fillStyle = '#ade4a2'
  g.fillRect(4, 36, ((w - 8) * avg((a) => a.org)) / 100, 2)
  g.fillStyle = '#edc369'
  g.fillRect(4, 40, (w - 8) * avg((a) => readiness(a, spec(s, a))), 2)
  g.restore()
}
// Triangular facets are drawn in world coordinates so terrain stays anchored while zooming.
function triangle(g, a, b, c, color) {
  g.beginPath()
  g.moveTo(...a)
  g.lineTo(...b)
  g.lineTo(...c)
  g.closePath()
  g.fillStyle = color
  g.fill()
}
function relief(g, p, path, unit) {
  const { x, y } = p
  for (const [i, v] of p.poly.entries()) {
    const light = (i * 13 + p.id * 31) % 7
    triangle(
      g,
      [x, y],
      v,
      p.poly.at(i - 1),
      light < 3 ? '#ffffff10' : light > 4 ? '#07181914' : '#08162406',
    )
  }
  if (unit < 42 || !p.land) return
  g.save()
  g.clip(path)
  function peak(x, y, w, h, tree) {
    const top = [x, y - h],
      foot = [x - 2, y + 2]
    triangle(g, [x - w, y], foot, top, tree ? '#427052' : '#bcb399')
    triangle(g, [x + w, y], foot, top, tree ? '#244c41' : '#606761')
    if (!tree && p.type === 2)
      triangle(g, top, [x - w * 0.37, y - h * 0.63], [x + w * 0.3, y - h * 0.7], '#ebe7d4')
  }
  if (p.type === 2 || p.type === 3) {
    peak(x - 16, y + 10, 17, p.type === 2 ? 29 : 13, false)
    peak(x + 6, y + 17, 21, p.type === 2 ? 41 : 18, false)
    peak(x + 21, y + 15, 13, p.type === 2 ? 22 : 12, false)
  }
  if (p.type === 1)
    for (let i = 0; i < 10; i++) {
      const a = x - 23 + ((i * 17 + p.id) % 46),
        b = y - 14 + ((i * 7 + p.id) % 38)
      peak(a, b, 6, 13 + (i % 5), true)
    }
  if (p.vp > 1) {
    for (let i = 0; i < (p.vp === 20 ? 8 : 3); i++) {
      const a = x - 16 + ((i * 13) % 32),
        b = y + 9 - Math.floor(i / 3) * 9
      g.fillStyle = '#625b4c'
      g.fillRect(a, b, 9, 7)
      g.fillStyle = '#e2d1a4'
      g.fillRect(a, b, 5, 7)
      triangle(g, [a - 1, b], [a + 10, b], [a + 5, b - 5], '#9a5944')
    }
  }
  g.restore()
}
export function createAtlas(el, onClick, onBox) {
  const g = el.getContext('2d'),
    mini = document.getElementById('mini'),
    tip = document.getElementById('tooltip')
  const patterns = [0, 1, 2, 3, 4].map((i) => pattern(g, i))
  let width = 0,
    height = 0,
    map,
    view,
    tiles,
    layer = 0,
    k = 1,
    x = 0,
    y = 0,
    hover,
    drag,
    frame
  const scaleMin = () => Math.min(width / map.width, height / map.height)
  const closeScale = () => Math.min(1.2, Math.max(0.55, width / 1100))
  function bound() {
    k = Math.min(2.6, Math.max(scaleMin(), k))
    const padX = Math.min(map.width / 2, width / (2 * k)),
      padY = Math.min(map.height / 2, height / (2 * k))
    x = Math.min(map.width - padX, Math.max(padX, x))
    y = Math.min(map.height - padY, Math.max(padY, y))
  }
  const sx = (p) => (p.x - x) * k + width / 2,
    sy = (p) => (p.y - y) * k + height / 2
  function overview(s) {
    const m = mini.getContext('2d'),
      ratio = mini.width / map.width
    m.setTransform(ratio, 0, 0, mini.height / map.height, 0, 0)
    m.fillStyle = '#203f4f'
    m.fillRect(0, 0, map.width, map.height)
    for (const { p, path } of tiles) {
      if (!p.land) continue
      m.fillStyle = color(s.cells[p.id].owner)
      m.fill(path)
    }
    m.strokeStyle = '#fff5ce'
    m.lineWidth = 2 / ratio
    m.strokeRect(x - width / (2 * k), y - height / (2 * k), width / k, height / k)
  }
  function draw() {
    frame = null
    if (!width || !view || !map) return
    bound()
    const { s, selected, moving, targets, water, ids, seat } = view
    const stacks = new Map()
    for (const u of s.divisions) {
      if (!stacks.has(u.at)) stacks.set(u.at, [])
      stacks.get(u.at).push(u)
    }
    const current = map.land[selected],
      source = water === null ? current : map.water[water]
    const allowed = moving === 'landing' ? targets : current.links
    const fleets = new Map()
    for (const [id, p] of s.players.entries())
      if (p.fleet !== null) {
        if (!fleets.has(p.fleet)) fleets.set(p.fleet, [])
        fleets.get(p.fleet).push(id)
      }
    const visible = tiles.filter(
      ({ p }) =>
        Math.abs(p.x - x) <= width / (2 * k) + 100 && Math.abs(p.y - y) <= height / (2 * k) + 100,
    )
    const unit = map.step * k
    const ratio = el.width / width
    g.setTransform(ratio, 0, 0, ratio, 0, 0)
    g.lineJoin = 'round'
    g.fillStyle = '#112833'
    g.fillRect(0, 0, width, height)
    g.save()
    g.translate(width / 2, height / 2)
    g.scale(k, k)
    g.translate(-x, -y)
    for (const { p, path } of visible) {
      if (p.land) {
        g.fillStyle = layer === 1 ? terrains[p.type] : color(s.cells[p.id].owner)
      } else {
        g.fillStyle = p.shores.length ? '#3c7080' : p.id % 3 === 1 ? '#285366' : '#2b5769'
        if (fleets.has(p.id)) g.fillStyle = '#527d8b'
      }
      g.fill(path)
      if (unit > 22) relief(g, p, path, unit)
      if ((p.land && s.cells[p.id].owner !== p.home) || (!p.land && unit > 40)) {
        g.fillStyle = patterns[p.land ? 1 : 4]
        g.fill(path)
      }
      stroke(g, path, p.land ? '#24332d69' : layer === 3 ? '#aad7daab' : '#abd8df42', 0.95 / k)
      if (
        (moving && p !== current && (!p.land || !allowed.includes(p.id))) ||
        (layer === 3 && p.land && !p.coast)
      ) {
        g.fillStyle = '#0c1f2499'
        g.fill(path)
      }
    }
    const rivers = new Path2D(),
      front = new Path2D(),
      states = new Path2D(),
      borders = new Path2D(),
      coast = new Path2D()
    for (const { p } of visible)
      if (p.land) {
        for (const [i, [vx, vy, j]] of p.poly.entries()) {
          if (j >= 0) {
            const a = p.poly.at(i - 1)
            const edge = (path) => {
              path.moveTo(a[0], a[1])
              path.lineTo(vx, vy)
            }
            if (p.rivers.includes(j)) edge(rivers)
            if (war(s, s.cells[j].owner, s.cells[p.id].owner)) edge(front)
            if (s.cells[j].owner === s.cells[p.id].owner) {
              if (map.land[j].state !== p.state) edge(states)
              continue
            }
          }
          const path = j >= 0 ? borders : coast
          const a = p.poly.at(i - 1)
          path.moveTo(a[0], a[1])
          path.lineTo(vx, vy)
        }
      }
    stroke(g, coast, '#d3d8ad', 2 / k)
    stroke(g, coast, '#293c3d', 0.9 / k)
    stroke(g, borders, '#faebbaaa', 3.8 / k)
    stroke(g, borders, ink, 2 / k)
    for (const { p, path } of visible) {
      if (p === source) {
        stroke(g, path, '#533924', 5 / k)
        stroke(g, path, '#ffde83', 3 / k)
        g.fillStyle = '#ffd87236'
        g.fill(path)
      } else if (
        p === hover ||
        (moving && p.land && allowed.includes(p.id)) ||
        (water !== null && p.land && source.shores.includes(p.id))
      ) {
        g.fillStyle = '#fff2bc40'
        g.fill(path)
        stroke(g, path, p === hover ? '#fffcea' : '#ffdb72', 2 / k)
      }
    }
    stroke(g, states, '#2e443b88', 1.3 / k)
    stroke(g, rivers, '#5597b9', 2.5 / k)
    stroke(g, front, '#bb3e26', 3 / k)
    g.restore()
    // Routes follow the same water tiles checked by the engine.
    const seen = new Set()
    for (const o of s.divisions)
      if (o.path.length) {
        const key = o.at + '-' + o.path.join(',')
        if (seen.has(key)) continue
        seen.add(key)
        const route = [
          map.land[o.at],
          ...o.sea.map((i) => map.water[i]),
          ...o.path.map((i) => map.land[i]),
        ]
        const path = new Path2D()
        for (const p of route) path.lineTo(sx(p), sy(p))
        stroke(g, path, ink, 4)
        g.setLineDash(o.sea.length ? [6, 4] : [])
        stroke(g, path, o.sea.length ? '#91f1ff' : '#ffe385', 2.5)
        g.setLineDash([])
        const end = route.at(-1),
          prev = route.at(-2)
        g.save()
        g.translate(sx(end), sy(end))
        g.rotate(Math.atan2(end.y - prev.y, end.x - prev.x))
        g.fillStyle = '#ffe385'
        g.beginPath()
        g.moveTo(-12, 0)
        g.lineTo(-23, -6)
        g.lineTo(-23, 6)
        g.closePath()
        g.fill()
        g.restore()
      }
    const jobs = new Set(s.orders.map((o) => o.from))
    const air = new Set(s.players.filter((p) => p.air).map((p) => p.air.target))
    for (const { p } of visible) {
      const u = sx(p),
        v = sy(p)
      if (!p.land) {
        const group = fleets.get(p.id)
        if (group) {
          const owner = control(s, p.id, true)
          fleetMarker(
            g,
            u,
            v,
            owner === null ? '#f5c983' : color(owner),
            group.reduce((n, i) => n + s.players[i].stock.escort, 0),
          )
        } else if ((layer === 3 || p === source) && unit > 38)
          label(g, u, v, p.id + 1, 11, '#cce4e8', 'transparent')
        if (p === source && unit > 58) label(g, u, v + 21, p.name, 12, '#fff3cf', '#1b363f')
        continue
      }
      const list = stacks.get(p.id) || [],
        cap = p.capital !== undefined,
        important = p === source || p === hover
      const chosen = list.some((d) => ids.has(d.id))
      if (unit < 34 && !important && !chosen) {
        if (cap) label(g, u, v, '★', 16, '#ffe19a', '#192d2a')
        else if (list.length) {
          g.fillStyle = ink
          g.fillRect(u - 2, v - 2, 5, 5)
        }
        continue
      }
      if (list.length) armyMarker(g, u, v, s, list, seat, chosen, unit)
      if ((cap || important || (p.vp > 1 && unit > 94)) && unit > 36)
        label(g, u, v + (list.length ? 32 : 16), (cap ? '★ ' : '') + p.name, 12, '#fff4d9', '#28332a')
      if (cap && unit > 56 && layer === 0)
        label(g, u, v - (list.length ? 34 : 25), nations[s.cells[p.id].owner], Math.min(20, unit * 0.2))
      if (jobs.has(p.id)) {
        g.fillStyle = '#ffd174'
        g.fillRect(u + 16, v - 15, 7, 7)
      }
      if (air.has(p.id)) label(g, u - (list.length ? 39 : 27), v, '空', 12, '#fff3c9', ink)
    }
    if (unit < 46 && layer === 0) {
      const centers = s.players.map(() => ({ x: 0, y: 0, n: 0 }))
      for (const p of map.land) {
        const c = centers[s.cells[p.id].owner]
        c.x += p.x
        c.y += p.y
        c.n++
      }
      centers.forEach((c, i) => {
        if (c.n < 10) return
        const p = { x: c.x / c.n, y: c.y / c.n }
        label(
          g,
          sx(p),
          sy(p),
          nations[i],
          Math.max(11, Math.min(26, Math.sqrt(c.n) * unit * 0.14)),
          ink,
          '#f4ebcca8',
        )
      })
    }
    for (const b of s.battles) {
      const t = map.land[b.to]
      label(g, sx(t) + 18, sy(t) - 15, '⚔', 20, '#fff1cf', '#a03624')
    }
    if (drag && !drag.pan && drag.moved) {
      g.fillStyle = '#f8e39a28'
      g.strokeStyle = '#fff1bb'
      g.lineWidth = 1.5
      g.fillRect(drag.u, drag.v, drag.dx, drag.dy)
      g.strokeRect(drag.u, drag.v, drag.dx, drag.dy)
    }
    overview(s)
  }
  function request() {
    if (!frame) frame = requestAnimationFrame(draw)
  }
  function resize() {
    const fit = map && width && k <= scaleMin() + 0.001
    width = el.clientWidth
    height = el.clientHeight
    const r = Math.min(2, devicePixelRatio)
    el.width = Math.round(width * r)
    el.height = Math.round(height * r)
    if (fit) k = scaleMin()
    request()
  }
  new ResizeObserver(resize).observe(el)
  function zoom(f, u = width / 2, v = height / 2) {
    const old = k
    k = Math.min(2.6, Math.max(scaleMin(), k * f))
    x += (u - width / 2) * (1 / old - 1 / k)
    y += (v - height / 2) * (1 / old - 1 / k)
    bound()
    tip.hidden = true
    request()
  }
  const hit = (e) => {
    const a = x + (e.offsetX - width / 2) / k,
      b = y + (e.offsetY - height / 2) / k
    g.save()
    g.resetTransform()
    const match = tiles.find(
      ({ p, path }) => Math.abs(p.x - a) < 110 && Math.abs(p.y - b) < 110 && g.isPointInPath(path, a, b),
    )
    g.restore()
    return match?.p
  }
  el.onwheel = (e) => {
    e.preventDefault()
    zoom(e.deltaY > 0 ? 0.85 : 1.18, e.offsetX, e.offsetY)
  }
  el.oncontextmenu = (e) => e.preventDefault()
  el.onpointerdown = (e) => {
    if (!map || !e.isPrimary) return
    e.preventDefault()
    el.setPointerCapture(e.pointerId)
    tip.hidden = true
    drag = {
      u: e.offsetX,
      v: e.offsetY,
      x,
      y,
      pan: e.button === 1 || e.pointerType === 'touch',
      right: e.button === 2,
    }
  }
  el.onpointermove = (e) => {
    if (drag) {
      const dx = e.offsetX - drag.u,
        dy = e.offsetY - drag.v
      if (Math.abs(dx) + Math.abs(dy) > 4) drag.moved = true
      drag.dx = dx
      drag.dy = dy
      if (drag.pan) {
        x = drag.x - dx / k
        y = drag.y - dy / k
        bound()
      }
      request()
      return
    }
    const p = hit(e)
    if (p !== hover) {
      hover = p
      request()
    }
    tip.hidden = !p || e.pointerType === 'touch'
    if (!tip.hidden) {
      const c = view.s.cells[p.id],
        divisions = view.s.divisions.filter((u) => u.at === p.id)
      tip.textContent =
        p.name +
        ' · ' +
        (p.land
          ? nations[c.owner] +
            ' · ' +
            terrain[p.type] +
            ' · ' +
            c.population.toLocaleString() +
            ' 人 · ' +
            divisions.length +
            ' 师' +
            (divisions.length ? ' · ' + stack(view.s, divisions).summary : '')
          : nations[control(view.s, p.id, true)] || '无人控制')
      tip.style.left = Math.max(2, Math.min(width - tip.offsetWidth - 5, e.offsetX + 14)) + 'px'
      tip.style.top = Math.min(height - 40, e.offsetY + 19) + 'px'
    }
  }
  el.onpointerup = (e) => {
    if (!drag || !e.isPrimary) return
    const d = drag
    drag = null
    request()
    if (!d.moved) {
      const p = hit(e)
      if (p && e.button !== 1) onClick(p.id, !p.land, e.shiftKey, d.right)
    } else if (!d.pan && !d.right) {
      const inside = (x, a, b) => x >= Math.min(a, b) && x <= Math.max(a, b)
      onBox(
        map.land
          .filter((p) => inside(sx(p), d.u, e.offsetX) && inside(sy(p), d.v, e.offsetY))
          .map((p) => p.id),
        e.shiftKey,
      )
    }
  }
  el.onpointercancel = () => (drag = null)
  el.onpointerleave = () => {
    hover = null
    tip.hidden = true
    request()
  }
  mini.onpointerdown = (e) => {
    const box = mini.getBoundingClientRect()
    x = ((e.clientX - box.left) * map.width) / box.width
    y = ((e.clientY - box.top) * map.height) / box.height
    if (k <= scaleMin() + 0.001) k = closeScale()
    bound()
    request()
  }
  function focus(p) {
    x = p.x
    y = p.y
    k = closeScale()
    request()
  }
  return {
    setMap(m, home) {
      map = m
      hover = null
      tiles = [...m.land, ...m.water].map((p) => ({ p, path: polygon(p) }))
      mini.width = 360
      mini.height = Math.round((360 * m.height) / m.width)
      resize()
      focus(home)
    },
    pan(dx, dy) {
      x += (dx * 85) / k
      y += (dy * 85) / k
      request()
    },
    update(s, selected, moving, targets, water, ids, seat) {
      view = { s, selected, moving, targets, water, ids, seat }
      request()
    },
    zoom,
    focus,
    layer(n) {
      layer = n
      request()
    },
    center() {
      x = map.width / 2
      y = map.height / 2
      k = scaleMin()
      request()
    },
  }
}
