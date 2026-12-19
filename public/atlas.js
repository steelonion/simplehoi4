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
function marker(g, x, y, tone, count, kind) {
  const w = Math.max(40, 25 + String(count).length * 8)
  g.fillStyle = '#16221f'
  g.fillRect(x - w / 2, y - 10, w, 20)
  g.lineWidth = 1
  g.strokeStyle = '#f2dfaf'
  g.strokeRect(x - w / 2, y - 10, w, 20)
  g.fillStyle = tone
  g.fillRect(x - w / 2 + 3, y - 7, 16, 14)
  if (kind === 'army') {
    g.strokeStyle = ink
    g.beginPath()
    g.moveTo(x - w / 2 + 3, y - 7)
    g.lineTo(x - w / 2 + 19, y + 7)
    g.moveTo(x - w / 2 + 19, y - 7)
    g.lineTo(x - w / 2 + 3, y + 7)
    g.stroke()
  } else label(g, x - w / 2 + 11, y, '舰', 11, ink, 'transparent')
  label(g, x + 10, y, count, 12, '#fff4d9', 'transparent')
}
export function createAtlas(el, onClick) {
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
    const { s, selected, moving, targets, water } = view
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
      if (unit > 32 || layer === 1) {
        g.fillStyle = patterns[p.land ? p.type : 4]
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
    const borders = new Path2D(),
      coast = new Path2D()
    for (const { p } of visible)
      if (p.land) {
        for (const [i, [vx, vy, j]] of p.poly.entries()) {
          if (j >= 0 && s.cells[j].owner === s.cells[p.id].owner) continue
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
    g.restore()
    // Routes follow the same water tiles checked by the engine.
    for (const o of s.orders)
      if (o.type === 'move') {
        const route = [map.land[o.from], ...o.route.map((i) => map.water[i]), map.land[o.to]]
        const path = new Path2D()
        for (const p of route) path.lineTo(sx(p), sy(p))
        stroke(g, path, ink, 4)
        g.setLineDash(o.landing ? [6, 4] : [])
        stroke(g, path, o.landing ? '#91f1ff' : '#ffe385', 2.5)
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
    const jobs = new Set(s.orders.filter((o) => o.type !== 'move').map((o) => o.from))
    const air = new Set(s.players.filter((p) => p.air).map((p) => p.air.target))
    for (const { p } of visible) {
      const u = sx(p),
        v = sy(p)
      if (!p.land) {
        const group = fleets.get(p.id)
        if (group) {
          const owner = control(s, p.id, true)
          marker(
            g,
            u,
            v,
            owner === null ? '#f5c983' : color(owner),
            group.reduce((n, i) => n + s.players[i].stock.escort, 0),
            'fleet',
          )
        } else if ((layer === 3 || p === source) && unit > 38)
          label(g, u, v, p.id + 1, 11, '#cce4e8', 'transparent')
        if (p === source && unit > 58) label(g, u, v + 21, p.name, 12, '#fff3cf', '#1b363f')
        continue
      }
      const c = s.cells[p.id],
        cap = p.capital !== undefined,
        important = p === source || p === hover
      if (unit < 35 && !important) {
        if (cap) label(g, u, v, '★', 14, '#ffe19a', '#192d2a')
        else if (c.troops > 1) {
          g.fillStyle = ink
          g.fillRect(u - 2, v - 2, 4, 4)
        }
        continue
      }
      if (cap || important || unit >= 108 || (layer === 2 && unit >= 55) || (c.troops > 1 && unit >= 46))
        marker(g, u, v, color(c.owner), c.troops, 'army')
      else {
        g.fillStyle = '#213737a6'
        g.beginPath()
        g.arc(u, v, 2.5, 0, Math.PI * 2)
        g.fill()
      }
      if ((cap || important || unit >= 92) && unit > 38)
        label(g, u, v + 20, (cap ? '★ ' : '') + p.name, 12, '#fff4d9', '#28332a')
      if (cap && unit > 51 && layer === 0)
        label(g, u, v - 25, nations[c.owner], Math.min(20, unit * 0.21))
      if (jobs.has(p.id)) {
        g.fillStyle = '#ffd174'
        g.fillRect(u + 16, v - 15, 7, 7)
      }
      if (air.has(p.id)) label(g, u - 27, v, '空', 12, '#fff3c9', ink)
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
  el.onpointerdown = (e) => {
    if (!e.isPrimary || !map) return
    el.setPointerCapture(e.pointerId)
    drag = { u: e.clientX, v: e.clientY, x, y }
    tip.hidden = true
  }
  el.onpointermove = (e) => {
    if (!view || !e.isPrimary) return
    if (drag) {
      const dx = e.clientX - drag.u,
        dy = e.clientY - drag.v
      if (Math.abs(dx) + Math.abs(dy) > 4) drag.moved = true
      if (drag.moved) {
        x = drag.x - dx / k
        y = drag.y - dy / k
        bound()
        request()
      }
      return
    }
    const p = hit(e)
    if (hover !== p) {
      hover = p
      request()
    }
    tip.hidden = !p || e.pointerType === 'touch'
    if (!tip.hidden) {
      const c = view.s.cells[p.id]
      tip.textContent =
        p.name +
        ' · ' +
        (p.land
          ? nations[c.owner] + ' · ' + terrain[p.type] + ' · ' + c.troops + ' 师'
          : (nations[control(view.s, p.id, true)] || '无人控制') +
            ' · ' +
            p.shores.length +
            ' 个沿岸省份')
      tip.style.left = Math.max(2, Math.min(width - tip.offsetWidth - 5, e.offsetX + 14)) + 'px'
      tip.style.top = Math.min(height - 40, e.offsetY + 19) + 'px'
    }
  }
  el.onpointerup = (e) => {
    if (!e.isPrimary) return
    if (drag && !drag.moved) {
      const p = hit(e)
      if (p) onClick(p.id, !p.land)
    }
    drag = null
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
    update(s, selected, moving, targets, water) {
      view = { s, selected, moving, targets, water }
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
