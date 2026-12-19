import { check, halt, log, selectedUnits, integer, clock } from './rules.js'
import { war, transfer, surrender, victory } from './diplomacy.js'
import { landingTargets, seaRoute, crossingDays, support, control } from './theater.js'
import { spec, readiness } from './mobilization.js'
import { side, finish, addGear } from './reports.js'
import { gearKeys, tenth } from './forces.js'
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
    return { u, path, append, sea }
  })
  const ships = o.landing ? Math.ceil(units.length / 2) : 0
  check(p.stock.transport >= ships, '运输船不足')
  p.stock.transport = tenth(p.stock.transport - ships)
  for (const plan of plans)
    if (plan) {
      const { u, path, append, sea } = plan
      u.deployment = false
      if (append) u.path.push(...path)
      else setRoute(s, map, u, path, sea)
    }
}
// remaining is measured in fifths of a normal-speed hour. No charge until the
// first simulation tick of this leg. Rerouting to the same next tile preserves it.
function setRoute(s, map, u, path, sea = []) {
  if (!path.length) return halt(u)
  const same = u.path[0] === path[0] && !sea.length && !u.sea.length
  u.path = path
  u.sea = sea
  if (!same) {
    u.supplied = false
    u.remaining = 5 * (sea.length ? crossingDays(sea) * 24 : duration(s, map, u, path[0]))
  }
}
function enter(s, map, u) {
  const [at, ...path] = u.path
  u.at = at
  setRoute(s, map, u, path)
}
export function frontline(s, map, id, o) {
  const army = s.players[id].armies.find((a) => a.id === o.army)
  check(army, '请选择己方集团军')
  const line = o.line
  check(
    Array.isArray(line) &&
      line.length <= 64 &&
      new Set(line).size === line.length &&
      line.every(
        (v, i) =>
          integer(v, 0, s.cells.length - 1) &&
          s.cells[v].owner === id &&
          (!i || map.land[line[i - 1]].links.includes(v)),
      ),
    '战线须由相邻的己方地块组成，最多 64 格',
  )
  const units = s.divisions
    .filter((u) => u.owner === id && u.army === army.id)
    .sort((a, b) => a.id - b.id)
  if (!line.length) {
    for (const u of units) if (u.deployment) halt(u)
    army.line = []
    return
  }
  // Fill the least staffed posts first. Spread small armies across the whole line.
  const posts = line.map((to) => routes(s, map, id, to))
  const pool = new Set(units)
  const plans = []
  for (let i = 0; i < units.length; i++) {
    const preferred =
      units.length < line.length
        ? Math.round((i * (line.length - 1)) / Math.max(1, units.length - 1))
        : i % line.length
    const post = posts[preferred]
    let nearest = null
    for (const u of pool) {
      const path = post(u.at)
      if (path && path.length <= 256 && (!nearest || nearest.path.length > path.length))
        nearest = { u, path }
    }
    check(nearest, '部分部队无法沿己方领土抵达战线')
    plans.push(nearest)
    pool.delete(nearest.u)
  }
  army.line = [...line]
  for (const { u, path } of plans) {
    setRoute(s, map, u, path)
    u.deployment = path.length > 0
  }
  log(s, army.name + ' 部署战线 · ' + line.length + ' 格', id)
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
}
function active(s, units, width) {
  let used = 0
  const line = [],
    reserve = []
  const priority = (u) => spec(s, u).signals
  for (const u of [...units].sort((a, b) => priority(b) - priority(a) || b.org - a.org || a.id - b.id)) {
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
  const attack = s.divisions.filter((u) => u.owner === b.actor && u.path[0] === b.to && !u.remaining)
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
// Sort simultaneous contacts before taking any losses. A division cannot fight
// out of a tile that it is defending. Break cycles by first contact, then unit id.
function contacts(s, map) {
  const now = clock(s)
  const engaged = new Map(s.battles.map((b) => [b.to, b]))
  const incoming = [],
    lostControl = new Set(),
    recalled = new Set()
  for (const u of s.divisions.filter((u) => u.path.length).sort((a, b) => a.id - b.id)) {
    const to = u.path[0],
      id = u.owner,
      enemy = s.cells[to].owner
    if (
      (u.deployment && s.cells[u.path.at(-1)].owner !== id) ||
      (enemy !== id && (!war(s, id, enemy) || !u.org || u.path.length > 1 || !readiness(u, spec(s, u))))
    ) {
      halt(u)
      continue
    }
    if (u.sea.length && control(s, u.sea.at(-1), true) !== id) {
      if (!u.remaining) lostControl.add(to)
      halt(u)
      log(s, '登陆因失去制海权而取消', id)
      continue
    }
    if (u.remaining) {
      const cost = u.sea.length ? 4 : 2,
        p = s.players[id]
      if (!u.supplied && p.supply >= cost) {
        p.supply -= cost
        u.supplied = true
      }
      u.remaining = Math.max(0, u.remaining - (u.supplied ? 5 : 1))
      if (u.remaining) continue
    }
    if (enemy === id) enter(s, map, u)
    else {
      const old = engaged.get(to)
      incoming.push({ u, to, start: old?.actor === id ? old.start : now })
    }
  }
  const pending = incoming.sort((a, b) => a.start - b.start || a.u.id - b.u.id)
  const attacks = new Map(),
    pinned = new Set()
  while (pending.length) {
    const targets = new Set(pending.map((e) => e.to))
    const i = pending.findIndex((e) => !targets.has(e.u.at))
    const [{ u, to }] = pending.splice(Math.max(i, 0), 1)
    pinned.add(to)
    if (!attacks.has(to)) attacks.set(to, [])
    attacks.get(to).push(u)
    // Remove invalid edges before choosing another origin. A cancelled attack
    // must not pin a third unit in a chain of attacks.
    for (let j = pending.length - 1; j >= 0; j--) {
      const next = pending[j]
      if (next.u.at === to || next.to === u.at || (next.to === to && next.u.owner !== u.owner)) {
        if (next.u.at === to) recalled.add(next.to)
        halt(next.u)
        pending.splice(j, 1)
      }
    }
  }
  // Pin outbound attacks still approaching the front too. Friendly withdrawal
  // routes remain available, but a retreat cancels their progress.
  for (const u of s.divisions)
    if (pinned.has(u.at) && u.path.length && s.cells[u.path[0]].owner !== u.owner) halt(u)
  for (const b of [...s.battles]) {
    if (attacks.get(b.to)?.[0].owner !== b.actor) {
      finish(s, b, recalled.has(b.to) ? '回防' : lostControl.has(b.to) ? '失去制海权' : '争夺中止')
    }
  }
  return attacks
}
export function cancelOrders(s) {
  for (const b of [...s.battles])
    if (!s.divisions.some((u) => u.owner === b.actor && u.path[0] === b.to && !u.remaining))
      finish(s, b, '撤攻')
}

function lose(s, w, u, amount, own, foe) {
  const lost = Math.min(u.men, amount)
  u.men -= lost
  own.men += lost
  s.players[u.owner].dead += lost
  s.players[u.owner].mobilized = Math.max(0, s.players[u.owner].mobilized - lost)
  w.loss[u.owner] += lost
  if (!u.men) {
    w.kills[foe.id]++
    s.divisions.splice(s.divisions.indexOf(u), 1)
  }
}
// Direct damage destroys equipment. Half the intact kit abandoned on retreat
// or elimination is recovered by the winner, rounded down to a tenth.
function strip(u, own, k, amount) {
  const n = tenth(Math.min(u.gear[k], amount))
  u.gear[k] = tenth(u.gear[k] - n)
  addGear(own.lost, k, n)
}
function abandon(s, u, own, foe) {
  for (const k of gearKeys) {
    const dropped = u.men ? tenth(u.gear[k] * 0.2) : u.gear[k]
    strip(u, own, k, dropped)
    const loot = Math.floor(dropped * 5) / 10
    addGear(foe.loot, k, loot)
    const p = s.players[foe.id]
    p.stock[k] = tenth(p.stock[k] + loot)
  }
}
function fight(s, map, b, targets) {
  const { actor: id, defender: enemy, to, sides } = b
  const w = war(s, id, enemy)
  const { attack, defend, directions } = battleInfo(s, map, b)
  const hits = []
  // Freeze fire on both sides, including width and reserves, before applying hits.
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
    if (n <= 0) continue
    const d = spec(s, u),
      own = sides[+attacking],
      foe = sides[+!attacking]
    u.org = Math.max(0, u.org - Math.max(1, (n * 180) / d.org))
    lose(s, w, u, Math.ceil(((n * d.people * 0.23) / d.hp) * d.casualtyFactor), own, foe)
    for (const k of gearKeys)
      strip(u, own, k, u.gear[k] * Math.min(0.25, n * 0.018) * d.equipmentLossFactor)
    if (!u.org) halt(u)
  }
  for (const i of [id, enemy]) s.players[i].xp = Math.min(500, s.players[i].xp + 1)
  const alive = (u) => u.men > 0 && u.org > 0
  const attackers = [...attack.line, ...attack.reserve].filter(alive)
  const defenders = [...defend.line, ...defend.reserve]
  for (const { u, attacking } of hits) if (!u.men) abandon(s, u, sides[+attacking], sides[+!attacking])
  if (!attackers.length) {
    finish(s, b, '守住')
    return
  }
  for (const u of defenders)
    if (u.men && !u.org) {
      const back = map.land[to].links.find((i) => s.cells[i].owner === enemy && !targets.has(i))
      halt(u)
      if (back === undefined) lose(s, w, u, u.men, sides[1], sides[0])
      else u.at = back
      abandon(s, u, sides[1], sides[0])
    }
  if (!defenders.some(alive)) return attackers
}
export function combat(s, map) {
  const now = clock(s)
  const attacks = contacts(s, map)
  const wins = []
  for (const [to, units] of attacks) {
    const actor = units[0].owner,
      defender = s.cells[to].owner
    let b = s.battles.find((b) => b.to === to)
    if (!s.divisions.some((v) => v.at === to)) {
      if (b) finish(s, b, '攻占')
      wins.push({ to, units, defender })
      continue
    }
    if (!b) {
      b = { to, actor, defender, start: now, sides: [side(actor), side(defender)] }
      s.battles.push(b)
      log(s, map.land[to].name + ' 爆发战斗', defender)
    }
    if (now > b.start && now % 6 === 0) {
      const victors = fight(s, map, b, attacks)
      if (victors) {
        finish(s, b, '攻占')
        wins.push({ to, units: victors, defender })
      }
    }
  }
  // Occupy only after all engagements have resolved. No retreat into a tile
  // under attack, no mid-round surrender or ownership changes.
  for (const { to, units } of wins) capture(s, map, units, to)
  for (const { defender, units } of wins) {
    if (
      !s.players[defender].defeated &&
      !s.players[units[0].owner].defeated &&
      (victory(s, map, defender) <= 25 || !s.cells.some((c) => c.owner === defender))
    )
      surrender(s, map, defender, units[0].owner)
  }
}
