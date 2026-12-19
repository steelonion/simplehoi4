import { outcomes } from '../engine/reports.js'
import { costs, stats } from '../engine/game.js'
import { generate } from '../engine/map.js'
import { validTemplate, tech, linesAllowed, products, gearKeys } from '../engine/forces.js'
import { hasPort } from '../engine/theater.js'
import { pair, war } from '../engine/diplomacy.js'
import { check, integer, titleOk } from '../engine/rules.js'
export const SAVE_VERSION = 6
const num = (v, n = 1e9) => integer(v, 0, n)
const list = (v, n) => Array.isArray(v) && v.length <= n
const fraction = (v, max = 100) => Number.isFinite(v) && v >= 0 && v <= max
const named = (v) => typeof v === 'string' && /^[\p{L}\p{N} ·_-]{1,40}$/u.test(v)
const equipment = (n, max = 1e9) => fraction(n, max) && Number.isSafeInteger(n * 10)
function kit(u) {
  check(num(u.men, 30000) && gearKeys.every((k) => equipment(u.gear[k], 100)))
}
export function loadSave(save) {
  check(save?.version === SAVE_VERSION, '存档版本与当前游戏不符')
  const s = structuredClone(save.state)
  const { seed, day, hour, players, cells, next, divisions, battles, logs, orders, relations, winner } =
    s
  check(list(players, 32) && num(day, 365) && num(hour, 23) && integer(next, 10, 1e9))
  const map = generate(seed, players.length)
  const player = (i) => num(i, players.length - 1),
    province = (i) => num(i, map.land.length - 1)
  const water = (i) => num(i, map.water.length - 1)
  check(player(save.seat) && list(cells, map.land.length) && cells.length === map.land.length)
  check(winner === null ? day < 365 : player(winner))
  for (const c of cells)
    check(
      player(c.owner) &&
        num(c.factories, 3) &&
        num(c.fort, 3) &&
        num(c.population, 1e8) &&
        num(c.resistance, 100) &&
        num(c.compliance, 100),
    )
  const used = new Set()
  function unique(id) {
    check(integer(id, 10, next - 1) && !used.has(id))
    used.add(id)
  }
  check(list(divisions, players.length * 120))
  for (const [i, p] of players.entries()) {
    const coast = hasPort(s, map, i),
      a = stats(s, i)
    check(
      a.army <= 120 &&
        p.defeated === (a.land === 0) &&
        num(p.serial) &&
        num(p.supply) &&
        num(p.xp, 500) &&
        num(p.law, 6) &&
        num(p.mobilized) &&
        num(p.dead),
    )
    check(p.alliance === null || titleOk(p.alliance))
    check(p.invite === null || player(p.invite))
    check(p.goal === null || (player(p.goal.target) && num(p.goal.due, day + 5)))
    check(list(p.tech, Object.keys(tech).length))
    const known = new Set()
    for (const key of p.tech) {
      check(
        typeof key === 'string' &&
          Object.hasOwn(tech, key) &&
          !known.has(key) &&
          (!tech[key].requires || known.has(tech[key].requires)),
      )
      known.add(key)
    }
    if (p.research !== null) {
      const { key, due } = p.research
      check(
        typeof key === 'string' &&
          Object.hasOwn(tech, key) &&
          !known.has(key) &&
          integer(due, day + 1, day + tech[key].days) &&
          (!tech[key].requires || known.has(tech[key].requires)),
      )
    }
    check(linesAllowed(p, p.lines, a.industry, coast))
    for (const k of Object.keys(products))
      check(
        equipment(p.stock[k]) &&
          fraction(p.progress[k], products[k].cost / 10) &&
          p.progress[k] < products[k].cost / 10,
      )
    check(
      p.air === null ||
        (province(p.air.target) &&
          ['bomb', 'support'].includes(p.air.mode) &&
          (p.stock.fighter >= 1 || p.stock.bomber >= 1)),
    )
    check(p.fleet === null || (coast && water(p.fleet) && p.stock.escort >= 1))
    check(list(p.templates, 24) && p.templates.length && list(p.armies, 20) && list(p.queue, 10))
    const ids = new Set()
    for (const t of p.templates) {
      check(
        integer(t.id, 1, next - 1) &&
          !ids.has(t.id) &&
          validTemplate(t.counts) &&
          titleOk(t.name) &&
          num(t.priority, 2),
      )
      if (t.id > 3) unique(t.id)
      ids.add(t.id)
    }
    for (const army of p.armies) {
      unique(army.id)
      check(
        list(army.line, 64) &&
          new Set(army.line).size === army.line.length &&
          army.line.every((i, j) => province(i) && (!j || map.land[army.line[j - 1]].links.includes(i))),
      )
      check(titleOk(army.name))
    }
    for (const q of p.queue) {
      unique(q.id)
      check(
        ids.has(q.template) &&
          province(q.at) &&
          integer(q.parallel, 1, 12) &&
          integer(q.batches, 1, 30) &&
          num(q.priority, 2),
      )
      check(
        typeof q.paused === 'boolean' &&
          typeof q.auto === 'boolean' &&
          (q.name === '' || titleOk(q.name)) &&
          list(q.recruits, q.parallel) &&
          q.recruits.length,
      )
      for (const u of q.recruits) {
        kit(u)
        check(fraction(u.progress) && num(u.supply, 200))
      }
    }
  }
  for (const u of divisions) {
    unique(u.id)
    kit(u)
    check(
      player(u.owner) &&
        province(u.at) &&
        cells[u.at].owner === u.owner &&
        named(u.name) &&
        fraction(u.org) &&
        num(u.remaining, 100000) &&
        typeof u.supplied === 'boolean',
    )
    const p = players[u.owner]
    check(
      p.templates.some((t) => t.id === u.template) &&
        (u.army === null || p.armies.some((a) => a.id === u.army)),
    )
    check(
      list(u.path, 256) && list(u.sea, map.water.length) && u.path.every(province) && u.sea.every(water),
    )
    check(
      typeof u.deployment === 'boolean' &&
        (!u.deployment ||
          (!u.sea.length && p.armies.some((a) => a.id === u.army && a.line.includes(u.path.at(-1))))),
    )
    if (!u.path.length) check(!u.remaining && !u.supplied)
    if (u.sea.length) {
      check(
        u.path.length === 1 &&
          map.land[u.at].waters.includes(u.sea[0]) &&
          map.land[u.path[0]].waters.includes(u.sea.at(-1)),
      )
      check(
        new Set(u.sea).size === u.sea.length &&
          u.sea.every((v, i) => !i || map.water[u.sea[i - 1]].links.includes(v)),
      )
    } else check(u.path.every((v, i) => map.land[i ? u.path[i - 1] : u.at].links.includes(v)))
  }
  check(relations && typeof relations === 'object' && !Array.isArray(relations))
  for (const [key, r] of Object.entries(relations)) {
    const [a, b] = key.split('-').map(Number)
    check(
      player(a) &&
        player(b) &&
        a < b &&
        key === pair(a, b) &&
        integer(r.opinion, -100, 100) &&
        num(r.until, day + 30),
    )
    const w = r.war
    if (w === null) continue
    check(
      player(w.attacker) &&
        player(w.defender) &&
        pair(w.attacker, w.defender) === key &&
        num(w.since, day) &&
        list(w.occupied, cells.length) &&
        w.occupied.every(province),
    )
    for (const i of [a, b]) check(num(w.loss[i]) && num(w.kills[i]))
    if (w.offer !== null) {
      const { by, claims, reparations } = w.offer
      check(
        [a, b].includes(by) &&
          list(claims, cells.length) &&
          claims.every((j) => w.occupied.includes(j) && map.land[j].home === (by === a ? b : a)) &&
          num(reparations, 1000),
      )
    }
  }
  function participants(b) {
    check(
      list(b.sides, 32) &&
        b.sides.length >= 2 &&
        new Set(b.sides.map((v) => v.id)).size === b.sides.length,
    )
    for (const v of b.sides) {
      check(player(v.id) && num(v.men))
      for (const bag of [v.lost, v.loot])
        check(
          bag &&
            typeof bag === 'object' &&
            !Array.isArray(bag) &&
            Object.entries(bag).every(([k, n]) => Object.hasOwn(products, k) && equipment(n)),
        )
    }
    check(num(b.start, day * 24 + hour))
  }
  check(list(battles, cells.length) && new Set(battles.map((b) => b.to)).size === battles.length)
  for (const b of battles) {
    participants(b)
    check(
      province(b.to) &&
        b.sides.length === 2 &&
        b.actor === b.sides[0].id &&
        b.defender === b.sides[1].id &&
        b.defender === cells[b.to].owner &&
        war(s, b.actor, b.defender),
    )
  }
  check(Array.isArray(s.reports))
  for (const r of s.reports) {
    participants(r)
    check(
      outcomes.includes(r.result) &&
        integer(r.end, r.start, day * 24 + hour) &&
        (r.result === '海战' ? water(r.to) : province(r.to)) &&
        (r.effect === undefined || ['工厂 −1', '组织度下降'].includes(r.effect)),
    )
  }
  check(list(orders, cells.length) && new Set(orders.map((o) => o.from)).size === orders.length)
  for (const o of orders)
    check(
      province(o.from) &&
        o.actor === cells[o.from].owner &&
        typeof o.type === 'string' &&
        Object.hasOwn(costs, o.type) &&
        integer(o.due, day + 1, day + costs[o.type].days),
    )
  check(list(logs, 60))
  for (const l of logs)
    check(
      num(l.day, day) &&
        typeof l.text === 'string' &&
        l.text.length <= 160 &&
        (l.who === null || player(l.who)),
    )
  return { map, state: s }
}
