import { check, halt, log, selectedUnits, integer, clock } from './rules.js'
import { war, transfer, surrender, victory } from './diplomacy.js'
import { landingTargets, seaRoute, crossingDays, support, control } from './theater.js'
import { spec, readiness } from './mobilization.js'
import { gearKeys } from './forces.js'
import { terrainDefense } from './map.js'

// Work backwards from one order destination. All selected divisions share the search.
export function routes(s, map, id, to) {
  const next = new Map([[to, null]]),
    queue = [to]
  for (const i of queue)
    for (const j of map.land[i].links) {
      if (s.cells[j].owner !== id || next.has(j)) continue
      next.set(j, i)
      queue.push(j)
    }
  return (start) => {
    if (!next.has(start)) return null
    const path = []
    for (let j = start; j !== to; ) {
      j = next.get(j)
      path.push(j)
    }
    return path
  }
}
function duration(s, map, u, to) {
  const a = map.land[u.at],
    b = map.land[to]
  return Math.ceil(((b.type === 2 ? 36 : 24) * 4) / spec(s, u).speed) + (a.rivers.includes(to) ? 8 : 0)
}
export function march(s, map, id, o) {
  const units = selectedUnits(s, id, o.ids)
  if (o.type === 'stop') {
    units.forEach(halt)
    return
  }
  const p = s.players[id],
    to = o.to
  check(integer(to, 0, s.cells.length - 1), '目标无效')
  check(
    (o.landing === undefined || typeof o.landing === 'boolean') &&
      (o.append === undefined || typeof o.append === 'boolean'),
    '行军方式无效',
  )
  const owner = s.cells[to].owner
  check(owner === id || war(s, id, owner), '尚未宣战，请先打开外交面板')
  const route = o.landing ? null : routes(s, map, id, to)
  let cost = 0
  const plans = units.map((u) => {
    const append = o.append && u.path.length
    const start = append ? u.path.at(-1) : u.at
    check(!append || (s.cells[start].owner === id && !u.sea.length), '不能在攻击或登陆后追加路线')
    const path = o.landing ? [to] : route(start)
    check(path && path.length + (append ? u.path.length : 0) <= 256, '目的地不可达，请先打通己方通道')
    if (!path.length) return null
    const sea = o.landing ? seaRoute(map, u.at, p.fleet) : []
    if (o.landing)
      check(
        !append && sea.length && landingTargets(s, map, id, u.at).some((r) => r.id === to),
        '需要沿海出发地与目标海格制海权',
      )
    cost += o.landing ? 4 : path.length * 2
    return { u, path, append, sea }
  })
  const ships = o.landing ? Math.ceil(units.length / 2) : 0
  check(p.stock.transport >= ships && p.supply >= cost, '运输船或补给不足')
  p.supply -= cost
  p.stock.transport -= ships
  for (const plan of plans)
    if (plan) {
      const { u, path, append, sea } = plan
      if (append) u.path.push(...path)
      else {
        u.path = path
        u.sea = sea
        u.eta = clock(s) + (sea.length ? crossingDays(sea) * 24 : duration(s, map, u, path[0]))
      }
    }
}
function enter(s, map, u) {
  u.at = u.path.shift()
  u.sea = []
  u.eta = u.path.length ? clock(s) + duration(s, map, u, u.path[0]) : 0
}
function capture(s, map, units, to) {
  const id = units[0].owner,
    enemy = s.cells[to].owner,
    w = war(s, id, enemy)
  if (!w) return
  if (!w.occupied.includes(to)) w.occupied.push(to)
  transfer(s, to, id)
  s.cells[to].fort = Math.max(0, s.cells[to].fort - 1)
  for (const u of units) enter(s, map, u)
  log(s, '占领 ' + map.land[to].name, id)
  log(s, '失去 ' + map.land[to].name, enemy)
  if (victory(s, map, enemy) <= 25 || !s.cells.some((c) => c.owner === enemy))
    surrender(s, map, enemy, id)
}
function active(s, units, width) {
  let used = 0
  const line = [],
    reserve = []
  const priority = (u) => spec(s, u).signals
  for (const u of [...units].sort((a, b) => priority(b) - priority(a) || b.org - a.org)) {
    const d = spec(s, u)
    if (u.org > 0 && (!line.length || used + d.width <= width)) {
      line.push(u)
      used += d.width
    } else reserve.push(u)
  }
  return { line, reserve, used }
}
export function battleInfo(s, map, b) {
  const r = map.land[b.to],
    enemy = s.cells[b.to].owner
  const attack = s.divisions.filter(
    (u) => u.owner === b.actor && u.path[0] === b.to && u.eta <= clock(s),
  )
  const defend = s.divisions.filter((u) => u.at === b.to && u.owner === enemy)
  const directions = new Set(attack.map((u) => u.at)).size
  const width = [36, 28, 20, 26][r.type] + Math.max(0, directions - 1) * 10
  const a = active(s, attack, width),
    d = active(s, defend, width)
  return { width, directions, attack: a, defend: d }
}
export function forecast(s, map, b, info) {
  const { attack, defend, directions } = info
  function estimate(team, opponent, attacking) {
    const targets = opponent.line
    if (!targets.length) return 0
    return (
      (targets.reduce((sum, target) => sum + fire(s, map, b, team.line, target, attacking), 0) /
        targets.length) *
      (attacking ? 1 + 0.12 * (directions - 1) : 1)
    )
  }
  const offense = estimate(attack, defend, true),
    defense = estimate(defend, attack, false)
  return { offense, defense }
}
function fire(s, map, b, units, target, attacking) {
  const r = map.land[b.to],
    d = spec(s, target),
    effectiveArmor = d.armor * (d.needs.tank ? Math.min(1, target.gear.tank / d.needs.tank) : 0),
    hardness = Math.min(0.95, effectiveArmor / 100)
  let shots = 0
  for (const u of units) {
    const a = spec(s, u),
      p = s.players[u.owner]
    const landing = u.sea.length && !p.tech.includes('landing')
    const bonus =
      (attacking && p.tech.includes('assault') ? 0.15 : 0) +
      support(s, u.owner, b.to) * d.airSupportFactor
    const terrain = attacking ? (landing ? 0.75 : map.land[u.at].rivers.includes(r.id) ? 0.7 : 1) : 1
    shots +=
      ((1 - hardness) * a.attack + hardness * a.hard + (r.type === 2 ? a.mountain : 0)) *
      readiness(u, a) *
      (a.pierce < effectiveArmor ? 0.55 : 1) *
      terrain *
      (1 + bonus)
  }
  const cover = attacking
    ? d.defense *
      (1 +
        terrainDefense(r) / 100 +
        0.25 * s.cells[r.id].fort +
        (s.players[target.owner].tech.includes('drill') ? 0.1 : 0))
    : d.breakthrough
  return shots / (1 + cover * readiness(target, d) * 0.13)
}
function lose(s, w, u, amount, enemy) {
  const lost = Math.min(u.men, amount)
  u.men -= lost
  s.players[u.owner].dead += lost
  s.players[u.owner].mobilized = Math.max(0, s.players[u.owner].mobilized - lost)
  w.loss[u.owner] += lost
  if (!u.men) {
    w.kills[enemy]++
    s.divisions.splice(s.divisions.indexOf(u), 1)
  }
  return lost
}
function fight(s, map, b) {
  const id = b.actor,
    to = b.to,
    enemy = s.cells[to].owner,
    w = war(s, id, enemy)
  if (!w) return false
  const { attack, defend, directions } = battleInfo(s, map, b)
  if (!attack.line.length) return false
  const hits = []
  for (const [ours, theirs, attacking] of [
    [attack.line, defend.line, true],
    [defend.line, attack.line, false],
  ]) {
    for (const u of theirs) {
      const value = fire(s, map, b, ours, u, attacking) / theirs.length
      const n = value * (attacking ? 1 + 0.12 * (directions - 1) : 1)
      hits.push({ u, n, attacking })
    }
  }
  for (const { u, n, attacking } of hits) {
    const d = spec(s, u)
    u.org = Math.max(0, u.org - Math.max(1, (n * 180) / d.org))
    const loss = Math.ceil(((n * d.people * 0.23) / d.hp) * d.casualtyFactor)
    const side = attacking ? 'defLost' : 'atkLost'
    b[side] += lose(s, w, u, loss, attacking ? id : enemy)
    for (const k of gearKeys)
      u.gear[k] =
        Math.round(
          1000 * Math.max(0, u.gear[k] - u.gear[k] * Math.min(0.25, n * 0.018) * d.equipmentLossFactor),
        ) / 1000
    if (!u.org) halt(u)
  }
  for (const i of [id, enemy]) s.players[i].xp = Math.min(500, s.players[i].xp + 1)
  const alive = (u) => u.men > 0 && u.org > 0
  const attackers = [...attack.line, ...attack.reserve].filter(alive)
  if (!attackers.length) {
    log(s, map.land[to].name + ' 进攻受挫', id)
    return false
  }
  const defenders = [...defend.line, ...defend.reserve].filter((u) => u.men > 0)
  for (const u of defenders)
    if (!u.org) {
      const back = map.land[to].links.find((i) => s.cells[i].owner === enemy)
      halt(u)
      if (back === undefined) b.defLost += lose(s, w, u, u.men, id)
      else u.at = back
    }
  if (defenders.some(alive)) return true
  capture(s, map, attackers, to)
  return false
}
export function combat(s, map) {
  const now = clock(s)
  for (const u of [...s.divisions]) {
    if (!u.path.length || u.eta > now || s.players[u.owner].defeated) continue
    const to = u.path[0],
      id = u.owner,
      enemy = s.cells[to].owner
    if (u.sea.length && control(s, u.sea.at(-1), true) !== id) {
      halt(u)
      log(s, '登陆因失去制海权而取消', id)
      continue
    }
    if (enemy === id) {
      enter(s, map, u)
      continue
    }
    if (!war(s, id, enemy) || !u.org) {
      halt(u)
      continue
    }
    if (!s.divisions.some((v) => v.at === to)) {
      capture(s, map, [u], to)
      continue
    }
    if (!s.battles.some((b) => b.to === to && b.actor === id)) {
      s.battles.push({ to, actor: id, start: now, atkLost: 0, defLost: 0 })
      log(s, map.land[to].name + ' 爆发战斗', enemy)
    }
  }
  for (const b of [...s.battles]) {
    if (!s.battles.includes(b)) continue
    if (
      !war(s, b.actor, s.cells[b.to].owner) ||
      !s.divisions.some((u) => u.owner === b.actor && u.path[0] === b.to && u.eta <= now) ||
      (now > b.start && now % 6 === 0 && !fight(s, map, b))
    )
      s.battles = s.battles.filter((v) => v !== b)
  }
}
