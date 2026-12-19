import { generate, random, nations } from './map.js'
import { initialForces, linesAllowed, produce, tech, resizeIndustry } from './forces.js'
import { hasPort, resolveTheaters } from './theater.js'
import { war, diplomacy } from './diplomacy.js'
import { deploy, mobilize, military, population, supplyIncome } from './mobilization.js'
import { finish } from './reports.js'
import { combat, march, frontline, cancelOrders } from './combat.js'
import { check, integer, log } from './rules.js'
export { check, RuleError } from './rules.js'
export const costs = {
  factory: { title: '建设工厂', supply: 90, days: 5, field: 'factories' },
  fort: { title: '修筑工事', supply: 45, days: 3, field: 'fort' },
}
export function newGame(seed, count) {
  const map = generate(seed, count),
    rng = random(seed + 'army')
  const players = Array.from({ length: count }, () => ({ ...initialForces(6), supply: 360 }))
  const cells = map.land.map((r) => ({
    owner: r.home,
    population: r.population,
    compliance: 0,
    resistance: 0,
    factories: 0,
    fort: 0,
  }))
  const state = {
    seed,
    players,
    cells,
    day: 0,
    hour: 0,
    orders: [],
    winner: null,
    logs: [],
    next: 10,
    divisions: [],
    battles: [],
    reports: [],
    relations: {},
  }
  for (const [id, p] of players.entries()) {
    const own = map.land.filter((r) => r.home === id),
      capital = own.find((r) => r.capital === id)
    cells[capital.id].factories = 3
    cells[capital.id].fort = 1
    const frontier = own
      .filter((r) => r !== capital)
      .map((r) => ({
        r,
        rank: rng() + (r.links.some((i) => cells[i].owner !== id) ? 2 : r.coast ? 0.5 : 0),
      }))
      .sort((a, b) => b.rank - a.rank)
      .slice(0, 3)
    for (let i = 0; i < 6; i++) deploy(state, id, i === 5 ? 2 : 1, capital.id)
    for (const { r } of frontier) {
      cells[r.id].factories = 1
      for (let i = 0; i < 3; i++) deploy(state, id, 1, r.id)
    }
    p.mobilized = population(state, map, id).limit
  }
  log(state, count + ' 国动员完毕 · ' + cells.length + ' 省 · ' + map.water.length + ' 海格')
  return { map, state }
}
export function stats(s, id) {
  let land = 0,
    industry = 0
  for (const c of s.cells)
    if (c.owner === id) {
      land++
      industry += c.factories
    }
  return { land, industry, army: s.divisions.filter((u) => u.owner === id).length }
}
// Aggregate all countries in a single pass when ownership or strength changes.
export function normalize(s, map) {
  const rank = s.players.map((p, id) => ({
    id,
    industry: 0,
    land: 0,
    army: 0,
    coast: false,
    groups: new Set(),
  }))
  for (const [i, c] of s.cells.entries()) {
    const n = rank[c.owner]
    n.industry += c.factories
    n.land++
    n.coast ||= map.land[i].coast
  }
  for (const u of s.divisions) {
    rank[u.owner].army++
    rank[u.owner].groups.add(u.army)
  }
  for (const { id, industry, coast, groups } of rank) {
    const p = s.players[id]
    resizeIndustry(p, industry, coast)
    p.armies = p.armies.filter((a) => groups.has(a.id))
    if (p.air && s.cells[p.air.target].owner !== id && !war(s, id, s.cells[p.air.target].owner))
      p.air = null
    if (p.air?.mode === 'bomb' && s.cells[p.air.target].owner === id) p.air = null
  }
  return rank
}
export function command({ state: s, map }, id, o) {
  check(s.winner === null, '战局已结束')
  check(integer(id, 0, s.players.length - 1) && !s.players[id].defeated, '无权操作')
  const p = s.players[id],
    { type, from, to } = o
  switch (type) {
    case 'law':
    case 'train':
    case 'queue':
    case 'template':
    case 'deleteTemplate':
    case 'convert':
    case 'army':
    case 'rename':
      return military(s, map, id, o)
    case 'frontline':
      frontline(s, map, id, o)
      cancelOrders(s)
      return
    case 'move':
    case 'stop':
      march(s, map, id, o)
      cancelOrders(s)
      return
    case 'production':
      check(
        linesAllowed(p, o.lines, stats(s, id).industry, hasPort(s, map, id)),
        '工厂不足、装备未解锁或没有沿海省份',
      )
      p.lines = { ...o.lines }
      return
    case 'research': {
      const k = o.project
      check(
        typeof k === 'string' && Object.hasOwn(tech, k) && !p.research && !p.tech.includes(k),
        '研究槽忙碌或项目不可用',
      )
      check(!tech[k].requires || p.tech.includes(tech[k].requires), '需完成前置科技')
      p.research = { key: k, due: s.day + tech[k].days }
      return
    }
    case 'air':
      if (to === null) {
        p.air = null
        return
      }
      check(integer(to, 0, s.cells.length - 1) && ['support', 'bomb'].includes(o.mode), '空军目标无效')
      check(
        war(s, id, s.cells[to].owner) || (o.mode === 'support' && s.cells[to].owner === id),
        '目标国家未交战',
      )
      check(
        p.stock.fighter >= 1 && p.supply >= 8 && (o.mode !== 'bomb' || p.stock.bomber >= 1),
        '飞机或补给不足',
      )
      p.air = { target: to, mode: o.mode }
      p.supply -= 8
      return
    case 'fleet':
      if (o.zone === null) {
        p.fleet = null
        return
      }
      check(integer(o.zone, 0, map.water.length - 1) && hasPort(s, map, id), '需要沿海省份与有效海区')
      check(p.stock.escort >= 1 && p.supply >= 10, '需要护航舰和 10 补给')
      p.fleet = o.zone
      p.supply -= 10
      return
    case 'factory':
    case 'fort': {
      const job = costs[type]
      check(integer(from, 0, s.cells.length - 1) && s.cells[from].owner === id, '请选择己方省份')
      check(
        !s.orders.some((j) => j.from === from) && s.cells[from][job.field] < 3,
        '生产队列已满或已达上限',
      )
      check(p.supply >= job.supply, '补给不足')
      p.supply -= job.supply
      s.orders.push({ actor: id, type, from, due: s.day + job.days })
      return
    }
    default:
      diplomacy(s, map, id, o)
      if (type === 'accept') normalize(s, map)
  }
}
function midnight(s, map) {
  for (const c of s.cells) c.population += Math.floor(c.population * 0.00004)
  for (const [id, p] of s.players.entries())
    if (!p.defeated) {
      if (p.research?.due <= s.day) {
        p.tech.push(p.research.key)
        log(s, tech[p.research.key].name + '研究完成', id)
        p.research = null
      }
      if (p.goal?.due === s.day) log(s, '已可对' + nations[p.goal.target] + '宣战', id)
      p.supply += supplyIncome(stats(s, id).industry)
      if (s.day % 5 === 0) p.xp = Math.min(500, p.xp + 1)
      produce(p)
      mobilize(s, map, id)
    }
  resolveTheaters(s, map, log)
  for (const o of s.orders) if (o.due <= s.day) s.cells[o.from][costs[o.type].field]++
  s.orders = s.orders.filter((o) => o.due > s.day)
}
export function advance({ state: s, map }) {
  if (s.winner !== null) return
  if (++s.hour === 24) {
    s.hour = 0
    s.day++
    midnight(s, map)
  }
  const action = s.battles.length || s.divisions.some((u) => u.path.length)
  if (action) combat(s, map)
  if (!action && s.hour) return
  const rank = normalize(s, map).sort((a, b) => b.land - a.land || b.army - a.army)
  if (rank[0].land >= Math.ceil(s.cells.length * 0.6) || s.day >= 365) {
    for (const b of [...s.battles]) finish(s, b, '战役结束')
    s.winner = rank[0].id
    log(s, nations[s.winner] + '赢得战役')
  }
}
