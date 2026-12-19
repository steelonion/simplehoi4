import { seas, sector, control } from '/engine/theater.js'
import { random, nations, terrain } from '/engine/map.js'

const colors = [
  '#87a676',
  '#c97860',
  '#aa8ea7',
  '#d2ac60',
  '#769bb6',
  '#73a8a1',
  '#b8916a',
  '#9195b7',
  '#b8b777',
]
export const color = (i) => colors[i] || 'hsl(' + Math.round((i * 137.5) % 360) + ' 38% 61%)'
const dpi = 1.7
const ink = '#27271f'
function rough(a, b, rng, coast, depth = 0) {
  const dx = b[0] - a[0],
    dy = b[1] - a[1]
  if (depth >= 8 || Math.hypot(dx, dy) < 1.25) return [a]
  const f = (rng() - 0.5) * (coast ? 0.51 : 0.24)
  const m = [a[0] + dx * 0.5 - dy * f, a[1] + dy * 0.5 + dx * f]
  return [...rough(a, m, rng, coast, depth + 1), ...rough(m, b, rng, coast, depth + 1)]
}
function line(pts, closed = false) {
  const path = new Path2D()
  path.moveTo(...pts[0])
  for (const p of pts.slice(1)) path.lineTo(...p)
  if (closed) path.closePath()
  return path
}
function geometry({ land }, seed) {
  const edges = [],
    paths = []
  for (const p of land) {
    const pts = []
    p.poly.forEach((b, i) => {
      const a = p.poly.at(i - 1),
        other = b[2]
      const forward = a[0] < b[0]
      const [u, v] = forward ? [a, b] : [b, a]
      const rng = random(seed + ':' + Math.round(u[0] * 100) + ':' + Math.round(v[1] * 100))
      const points = [...rough(u, v, rng, other < 0), v]
      if (!forward) points.reverse()
      if (other < p.id) edges.push({ a: p.id, b: other, path: line(points) })
      pts.push(...points.slice(0, -1))
    })
    paths.push(line(pts, true))
  }
  return { edges, paths }
}

function canvas(pad = 0) {
  const c = document.createElement('canvas')
  c.width = (1200 + 2 * pad) * dpi
  c.height = (900 + 2 * pad) * dpi
  const ctx = c.getContext('2d')
  ctx.scale(dpi, dpi)
  ctx.translate(pad, pad)
  return ctx
}
function stroke(g, path, color, width) {
  g.strokeStyle = color
  g.lineWidth = width
  g.stroke(path)
}

// Multi-scale ridged value noise, shaded from the north-west like a relief print.
function relief(seed) {
  const rng = random(seed),
    ctx = canvas()
  const { width: w, height: h } = ctx.canvas
  const field = new Float32Array(w * h)
  for (let scale = 128; scale >= 2; scale /= 2) {
    const stride = Math.ceil(w / scale) + 1
    const grid = Float32Array.from({ length: stride * (Math.ceil(h / scale) + 1) }, () => rng() - 0.5)
    const amp = Math.pow(scale, 0.72)
    for (let y = 0; y < h; y++) {
      let v = (y / scale) % 1
      v = v * v * (3 - 2 * v)
      const row = Math.floor(y / scale) * stride
      for (let x = 0; x < w; x++) {
        const i = row + Math.floor(x / scale)
        let t = (x / scale) % 1
        t = t * t * (3 - 2 * t)
        const a = grid[i] + t * (grid[i + 1] - grid[i])
        const b = grid[i + stride] + t * (grid[i + stride + 1] - grid[i + stride])
        field[y * w + x] += Math.abs(a + (b - a) * v) * amp
      }
    }
  }
  const img = ctx.createImageData(w, h)
  for (let i = 0; i < w * h; i++) {
    const shade =
      128 + ((field[i - w - 1] || field[i]) - field[i]) * 22 + 10 - field[i] + (rng() - 0.5) * 31
    img.data[i * 4] = img.data[i * 4 + 1] = img.data[i * 4 + 2] = shade
    img.data[i * 4 + 3] = 255
  }
  ctx.putImageData(img, 0, 0)
  return ctx.canvas
}

function decorate(g, land, step, paths, seed) {
  const rng = random(seed + 'trees')
  g.save()
  g.strokeStyle = '#51411e66'
  g.lineWidth = 0.9
  g.setLineDash([3, 2])
  for (const p of land)
    for (const i of p.links) {
      if (i < p.id || rng() < 0.36) continue
      const b = land[i]
      g.beginPath()
      g.moveTo(p.x, p.y)
      g.quadraticCurveTo((p.x + b.x) / 2 + rng() * 24 - 12, (p.y + b.y) / 2 + rng() * 24 - 12, b.x, b.y)
      g.stroke()
    }
  g.setLineDash([])
  for (const p of land) {
    g.save()
    g.clip(paths[p.id])
    g.translate(p.x, p.y)
    g.scale(step / 100, step / 100)
    if (p.type === 1)
      for (let i = 0; i < 120; i++) {
        const x = rng() * 110 - 55,
          y = rng() * 85 - 42
        if (Math.sin(x / 11) + Math.cos(y / 12) < -0.5) continue
        const h = 3 + rng() * 6
        g.fillStyle = '#1b372865'
        g.fill(
          line(
            [
              [x - 2.5, y],
              [x, y - h],
              [x + 2.5, y],
            ],
            true,
          ),
        )
      }
    if (p.type >= 2)
      for (let i = 0; i < 28; i++) {
        const x = rng() * 94 - 47,
          y = x * 0.5 + rng() * 29 - 11,
          h = (rng() * 9 + 6) * (p.type === 3 ? 0.55 : 1)
        g.fillStyle = '#49362652'
        g.fill(
          line(
            [
              [x, y - h],
              [x + h, y + 1],
              [x - 2, y - 2],
            ],
            true,
          ),
        )
        g.fillStyle = '#fff0c344'
        g.fill(
          line(
            [
              [x, y - h],
              [x - 2, y - 2],
              [x - h, y + 2],
            ],
            true,
          ),
        )
        stroke(
          g,
          line([
            [x - h, y + 2],
            [x, y - h],
            [x + h, y],
          ]),
          '#4d412b66',
          0.85,
        )
      }
    g.restore()
    g.fillStyle = ink
    g.beginPath()
    g.arc(p.x, p.y, 2.3, 0, Math.PI * 2)
    g.fill()
    g.strokeStyle = '#ffe4b7'
    g.lineWidth = 0.8
    g.stroke()
  }
  g.restore()
}
function compass(g, x, y) {
  g.save()
  g.translate(x, y)
  g.strokeStyle = '#dbc89b9c'
  g.lineWidth = 1
  for (const r of [27, 31, 38]) {
    g.beginPath()
    g.arc(0, 0, r, 0, Math.PI * 2)
    g.stroke()
  }
  g.fillStyle = '#e1d5b3'
  g.font = 'bold 15px Georgia,serif'
  g.textAlign = 'center'
  g.fillText('N', 0, -49)
  for (let i = 0; i < 8; i++) {
    const h = i % 2 ? 28 : 46
    g.fillStyle = '#dfcca1'
    g.fill(
      line(
        [
          [0, -h],
          [0, 0],
          [-6, -6],
        ],
        true,
      ),
    )
    g.fillStyle = '#0f242a'
    g.fill(
      line(
        [
          [0, -h],
          [0, 0],
          [6, -6],
        ],
        true,
      ),
    )
    g.stroke(
      line([
        [-6, -6],
        [0, -h],
        [6, -6],
      ]),
    )
    g.rotate(Math.PI / 4)
  }
  g.restore()
}
function star(g, x, y, r) {
  const pts = Array.from({ length: 10 }, (_, i) => [
    x + r * (i % 2 ? 0.48 : 1) * Math.sin((i * Math.PI) / 5),
    y - r * (i % 2 ? 0.48 : 1) * Math.cos((i * Math.PI) / 5),
  ])
  const path = line(pts, true)
  stroke(g, path, '#352a1c', 3)
  g.fillStyle = '#ffe68f'
  g.fill(path)
}
function counter(g, x, y, id, n, scale) {
  g.save()
  g.translate(x, y)
  g.scale(scale, scale)
  g.fillStyle = '#121a18'
  g.shadowColor = '#0009'
  g.shadowBlur = 4
  g.shadowOffsetY = 2
  g.fillRect(-22, -10, 44, 20)
  g.shadowColor = 'transparent'
  g.fillStyle = color(id)
  g.fillRect(-20, -8, 19, 16)
  g.strokeStyle = '#192322'
  g.lineWidth = 1.4
  g.strokeRect(-18, -5, 15, 10)
  g.stroke(
    line([
      [-18, -5],
      [-3, 5],
    ]),
  )
  g.stroke(
    line([
      [-18, 5],
      [-3, -5],
    ]),
  )
  g.font = 'bold 13px Arial'
  g.textAlign = 'center'
  g.fillStyle = '#fff3d1'
  g.fillText(n, 10, 4.5)
  g.strokeStyle = '#e7d8b7aa'
  g.lineWidth = 0.8
  g.strokeRect(-22, -10, 44, 20)
  g.restore()
}
export function createAtlas(el, onClick) {
  const g = el.getContext('2d'),
    tip = document.querySelector('#tooltip')
  let width,
    height,
    z = 1,
    x = 600,
    y = 450,
    layer = 0,
    geo,
    map,
    texture,
    cached,
    key,
    view,
    drag,
    hover = -1
  function base(s) {
    const signature = layer + '|' + s.cells.map((c) => c.owner).join(',')
    if (key === signature) return cached
    key = signature
    const ctx = canvas(70),
      { edges, paths } = geo
    ctx.fillStyle = '#254451'
    ctx.fillRect(-70, -70, 1340, 1040)
    ctx.lineJoin = 'round'
    const coastline = new Path2D()
    for (const e of edges) if (e.b < 0) coastline.addPath(e.path)
    for (const size of [50, 32, 18, 9, 4]) stroke(ctx, coastline, '#7eb7ae24', size)
    ctx.save()
    ctx.globalAlpha = 0.32
    ctx.globalCompositeOperation = 'overlay'
    ctx.drawImage(texture, -70, -70, 1340, 1040)
    ctx.restore()
    ctx.fillStyle = '#b3c9c3a6'
    ctx.font = 'italic 18px serif'
    ctx.textAlign = 'center'
    if (layer !== 3) ctx.fillText('北   境   海', 260, 107)
    if (layer !== 3) ctx.fillText('南   星   洋', 930, 802)
    for (const i of s.cells.keys()) {
      const fill =
        layer === 1
          ? ['#c4b982', '#71936b', '#958b79', '#ad9e76'][map.land[i].type]
          : color(s.cells[i].owner)
      ctx.fillStyle = fill
      ctx.fill(paths[i])
      stroke(ctx, paths[i], fill, 1)
    }
    ctx.globalCompositeOperation = 'overlay'
    ctx.drawImage(texture, -70, -70, 1340, 1040)
    ctx.globalCompositeOperation = 'source-over'
    // Fade the outer sea to the viewport color on extra-wide displays.
    const fade = ctx.createLinearGradient(-70, 0, 1270, 0)
    for (const [pos, c] of [
      [0, '#254451'],
      [0.075, '#25445100'],
      [0.925, '#25445100'],
      [1, '#254451'],
    ])
      fade.addColorStop(pos, c)
    ctx.fillStyle = fade
    ctx.fillRect(-70, -70, 1340, 1040)
    const vertical = ctx.createLinearGradient(0, -70, 0, 970)
    for (const [pos, c] of [
      [0, '#254451'],
      [0.075, '#25445100'],
      [0.925, '#25445100'],
      [1, '#254451'],
    ])
      vertical.addColorStop(pos, c)
    ctx.fillStyle = vertical
    ctx.fillRect(-70, -70, 1340, 1040)
    ctx.fillStyle = '#d8e6cb14'
    for (let i = 0; i < 1200; i += 75) ctx.fillRect(i, 0, 1, 900)
    for (let j = 0; j < 900; j += 75) ctx.fillRect(0, j, 1200, 1)
    decorate(ctx, map.land, map.step, paths, s.seed)
    for (const e of edges) {
      if (e.b < 0) continue
      if (s.cells[e.a].owner !== s.cells[e.b].owner) {
        stroke(ctx, e.path, '#ffefbc80', 4)
        stroke(ctx, e.path, '#302c26', 2.3)
      } else stroke(ctx, e.path, '#231c196b', 0.94)
    }
    stroke(ctx, coastline, '#f8dea8', 2.7)
    stroke(ctx, coastline, '#293126', 1.35)
    cached = ctx.canvas
    return cached
  }
  const scale = () => Math.min(width / 1260, height / 955) * z
  function draw() {
    if (!view || !width) return
    const { s, selected, moving, targets } = view,
      k = scale(),
      ratio = el.width / width
    g.setTransform(ratio, 0, 0, ratio, 0, 0)
    g.fillStyle = '#254451'
    g.fillRect(0, 0, width, height)
    g.save()
    g.translate(width / 2, height / 2)
    g.scale(k, k)
    g.translate(-x, -y)
    g.drawImage(base(s), -70, -70, 1340, 1040)
    const current = map.land[selected]
    if (moving)
      for (const p of map.land)
        if (!(moving === 'landing' ? targets : current.links).includes(p.id) && p.id !== selected) {
          g.fillStyle = '#09121280'
          g.fill(geo.paths[p.id])
        }
    if (moving === 'landing')
      for (const t of targets) {
        g.fillStyle = '#ffda6277'
        g.fill(geo.paths[t])
        stroke(g, geo.paths[t], '#ffe187', 3 / k)
      }
    if (layer === 3) {
      const colors = ['#e6c370', '#85d8be', '#e79e80', '#8fb9ea']
      for (const r of map.land) {
        if (r.coast) {
          stroke(g, geo.paths[r.id], colors[sector(r)], 2 / k)
          g.fillStyle = colors[sector(r)] + '55'
        } else g.fillStyle = '#12212bb0'
        g.fill(geo.paths[r.id])
      }
      // Keep labels in the open water near the corners of the chart.
      const points = [
        [822, 70],
        [1140, 675],
        [355, 851],
        [65, 265],
      ]
      const markerScale = Math.min(1.6, 1 / k)
      for (const point of points) {
        const [x, y] = point
        const side = x > 600 ? 1 : -1,
          vertical = y > 450 ? 1 : -1
        for (let n = 0; n < 12; n++) {
          const px = x + side * n * 10,
            py = y + vertical * n * 4
          if (px < 50 || px > 1150 || py < 36 || py > 883) break
          point[0] = px
          point[1] = py
          if (
            !map.land.some(
              (r) =>
                Math.abs(r.x - px) < 60 * markerScale + map.step * 0.45 &&
                Math.abs(r.y - py) < 26 * markerScale + map.step * 0.45,
            )
          )
            break
        }
      }
      for (const [i, [px, py]] of points.entries()) {
        const id = control(s, i, true)
        g.save()
        g.translate(px, py)
        g.scale(markerScale, markerScale)
        g.fillStyle = '#101917ed'
        g.strokeStyle = colors[i]
        g.lineWidth = 1
        g.fillRect(-59, -24, 118, 48)
        g.strokeRect(-59, -24, 118, 48)
        g.font = 'bold 14px sans-serif'
        g.fillStyle = colors[i]
        g.textAlign = 'center'
        g.fillText(seas[i], 0, -5)
        g.font = '12px sans-serif'
        g.fillStyle = '#fff0d4'
        g.fillText(
          id === null ? '无优势方' : nations[id] + ' · ' + s.players[id].stock.escort + ' 艘',
          0,
          14,
        )
        g.restore()
      }
    }
    if (hover >= 0) {
      g.fillStyle = '#fff8d32f'
      g.fill(geo.paths[hover])
      stroke(g, geo.paths[hover], '#fff3c3', 1.8 / k)
    }
    g.lineJoin = 'round'
    stroke(g, geo.paths[selected], '#453116aa', 5 / k)
    stroke(g, geo.paths[selected], '#ffe187', 3 / k)
    g.fillStyle = '#ffda6245'
    g.fill(geo.paths[selected])
    const { land, step } = map
    g.textAlign = 'center'
    const labels = []
    const units = land.filter(
      (p) => s.cells[p.id].troops > 1 || p.capital !== undefined || p.id === selected,
    )
    if (z < 1.65 && layer === 0)
      s.players.forEach((_, id) => {
        const owned = land.filter((p) => s.cells[p.id].owner === id)
        if (!owned.length) return
        const cap = owned.find((p) => p.capital === id)
        const anchor = cap || owned[Math.floor(owned.length / 2)]
        // Keep labels off counters and choose the nearest clear line to the capital.
        const half = step * 0.15 * nations[id].length
        let position
        for (const dy of [-0.43, -0.67, 0.64, -0.94, 0.93]) {
          for (const dx of [0, -0.29, 0.29, -0.55, 0.55]) {
            const x = anchor.x + dx * step,
              y = anchor.y + dy * step
            if (y < 28 || y > 885 || x < half || x > 1200 - half) continue
            if (
              units.some((p) => Math.abs(p.x - x) < half + step * 0.28 && Math.abs(p.y - y) < step * 0.3)
            )
              continue
            if (labels.some((p) => Math.abs(p.x - x) < half + p.half && Math.abs(p.y - y) < step * 0.41))
              continue
            position = { x, y, half }
            break
          }
          if (position) break
        }
        if (!position) return
        labels.push(position)
        g.save()
        g.translate(position.x, position.y + step * 0.1)
        g.rotate(((id % 3) - 1) * 0.055 - 0.045)
        const size = Math.min(28, step * 0.29)
        g.font = 'bold ' + size + 'px "Noto Serif CJK SC",serif'
        g.strokeStyle = '#f4e5bda6'
        g.lineWidth = 2.6
        const name = nations[id].split('').join(' ')
        g.strokeText(name, 0, 0)
        g.fillStyle = '#29251f'
        g.fillText(name, 0, 0)
        g.restore()
      })
    for (const p of land) {
      const c = s.cells[p.id]
      const cap = p.capital !== undefined
      const factor = Math.min(1.3 / k, step / 86)
      if (cap) star(g, p.x - 33 * factor, p.y, 9 * factor)
      if (c.troops > 1 || layer === 2 || z >= 1.65 || cap || p.id === selected)
        counter(g, p.x, p.y, c.owner, c.troops, factor)
      if (z >= 1.65 || cap) {
        g.font = 'bold ' + 14 * factor + 'px sans-serif'
        g.lineWidth = 2.8 * factor
        g.strokeStyle = '#27231f'
        g.fillStyle = '#fff5da'
        g.strokeText(p.name, p.x, p.y + 26 * factor)
        g.fillText(p.name, p.x, p.y + 26 * factor)
      }
    }
    for (const p of s.players) {
      if (!p.air) continue
      const t = land[p.air.target]
      g.font = 'bold ' + 21 / k + 'px sans-serif'
      const label = '✈'
      g.lineWidth = 3 / k
      g.strokeStyle = '#18221f'
      g.fillStyle = '#ffdc8d'
      g.strokeText(label, t.x, t.y - 14 / k)
      g.fillText(label, t.x, t.y - 14 / k)
    }
    for (const o of s.orders) {
      const a = land[o.from]
      if (o.type !== 'move') {
        g.fillStyle = '#ffe298'
        g.fillRect(a.x + 14, a.y - 16, 8, 8)
        g.strokeStyle = ink
        g.lineWidth = 1
        g.strokeRect(a.x + 14, a.y - 16, 8, 8)
        continue
      }
      const b = land[o.to]
      g.save()
      g.translate(a.x, a.y)
      g.rotate(Math.atan2(b.y - a.y, b.x - a.x))
      const d = Math.hypot(b.x - a.x, b.y - a.y) - 14
      const arrow = line([
        [9, 0],
        [d, 0],
        [d - 9, -5],
        [d - 9, 5],
        [d, 0],
      ])
      stroke(g, arrow, ink, 5)
      stroke(g, arrow, o.landing ? '#89e1ff' : '#ffecad', 2.4)
      g.restore()
    }
    g.restore()
    if (width > 560) compass(g, 72, height - 76)
  }
  function resize() {
    width = el.clientWidth
    height = el.clientHeight
    const r = Math.min(devicePixelRatio, 2)
    el.width = width * r
    el.height = height * r
    draw()
  }
  new ResizeObserver(resize).observe(el)
  function zoom(f, u = width / 2, v = height / 2) {
    const k = scale()
    z = Math.min(5, Math.max(0.8, z * f))
    x += (u - width / 2) * (1 / k - 1 / scale())
    y += (v - height / 2) * (1 / k - 1 / scale())
    limit()
    draw()
  }
  function limit() {
    x = Math.max(0, Math.min(1200, x))
    y = Math.max(0, Math.min(900, y))
  }
  function hit(e) {
    const u = x + (e.offsetX - width / 2) / scale(),
      v = y + (e.offsetY - height / 2) / scale()
    return geo.paths.findIndex((p) => g.isPointInPath(p, (u * el.width) / width, (v * el.width) / width))
  }
  el.onwheel = (e) => {
    e.preventDefault()
    zoom(e.deltaY > 0 ? 0.88 : 1.14, e.offsetX, e.offsetY)
    tip.hidden = true
  }
  el.onpointerdown = (e) => {
    el.setPointerCapture(e.pointerId)
    drag = { u: e.clientX, v: e.clientY, x, y }
    tip.hidden = true
  }
  el.onpointermove = (e) => {
    if (!view) return
    if (drag) {
      const dx = e.clientX - drag.u,
        dy = e.clientY - drag.v
      if (Math.abs(dx) + Math.abs(dy) > 4) drag.moved = true
      if (drag.moved) {
        x = drag.x - dx / scale()
        y = drag.y - dy / scale()
        limit()
        draw()
      }
      return
    }
    const id = hit(e)
    if (id !== hover) {
      hover = id
      draw()
    }
    tip.hidden = id < 0 || e.pointerType === 'touch'
    if (!tip.hidden) {
      const p = map.land[id],
        c = view.s.cells[id]
      tip.textContent =
        p.name +
        ' · ' +
        nations[c.owner] +
        ' · ' +
        (p.coast ? seas[sector(p)] + ' · ' : '') +
        terrain[p.type] +
        ' · ' +
        c.troops +
        ' 师'
      tip.style.left = Math.max(2, Math.min(width - tip.offsetWidth - 6, e.offsetX + 15)) + 'px'
      tip.style.top = Math.min(height - 42, e.offsetY + 20) + 'px'
    }
  }
  el.onpointerleave = () => {
    tip.hidden = true
    hover = -1
    draw()
  }
  el.onpointerup = (e) => {
    if (drag && !drag.moved) {
      const id = hit(e)
      if (id >= 0) onClick(id)
    }
    drag = null
  }
  el.onpointercancel = () => {
    drag = null
  }
  return {
    setMap(m, seed) {
      map = m
      key = null
      geo = geometry(m, seed)
      texture = relief(seed)
      x = 600
      y = 450
      z = 1
      hover = -1
    },
    update(s, selected, moving, targets) {
      view = { s, selected, moving, targets }
      draw()
    },
    layer(n) {
      layer = n
      draw()
    },
    zoom,
    center() {
      x = 600
      y = 450
      z = 1
      draw()
    },
    focus(p) {
      x = p.x
      y = p.y
      z = 2
      draw()
    },
  }
}
