import { generate, defense, nations, random } from './map.js'

import {
  initialForces,
  validTemplate,
  linesAllowed,
  produce,
  tech,
  resizeIndustry,
  design,
  templateError,
  power,
  cohorts,
  detach,
  merge,
  subtract,
  equipped,
} from './forces.js'
import {
  hasPort,
  landingTargets,
  support,
  control,
  seaRoute,
  crossingDays,
  resolveTheaters,
} from './theater.js'
export const costs = {
  recruit: { title: '征募部队', field: 'troops', amount: 3 },
  factory: { title: '建设工厂', supply: 90, people: 0, days: 5, field: 'factories', amount: 1 },
  fort: { title: '修筑工事', supply: 45, people: 0, days: 3, field: 'fort', amount: 1 },
}
export function jobCost(type, template) {
  if (type !== 'recruit') return costs[type]
  const { people, supply, days } = design(template)
  return { ...costs.recruit, people, supply, days }
}
export class RuleError extends Error {}
export function check(valid, msg = '存档格式无效') {
  if (!valid) throw new RuleError(msg)
}
export function newGame(seed, count) {
  const map = generate(seed, count)
  const rng = random(seed + 'army')
  const players = Array.from({ length: count }, () => ({ people: 128, supply: 360 }))
  const cells = map.land.map((p) => ({ owner: p.home, troops: 1, units: {}, factories: 0, fort: 0 }))
  for (const [id] of players.entries()) {
    const own = map.land.filter((p) => p.home === id)
    const capital = own.find((p) => p.capital === id)
    Object.assign(cells[capital.id], { troops: 12, factories: 3, fort: 1 })
    const others = own
      .filter((p) => p !== capital)
      .map((p) => ({
        p,
        rank: rng() + (p.links.some((i) => cells[i].owner !== id) ? 1 : p.coast ? 0.65 : 0),
      }))
    others
      .sort((a, b) => b.rank - a.rank)
      .slice(0, 3)
      .forEach(({ p }, i) => {
        Object.assign(cells[p.id], { troops: 6 - i, factories: 1 })
      })
  }
  const state = { seed, players, cells, day: 0, orders: [], winner: null, logs: [] }
  players.forEach((p, id) => Object.assign(p, initialForces(stats(state, id).industry)))
  log(
    state,
    '战役地图已生成，共 ' +
      cells.length +
      ' 省 · ' +
      map.water.length +
      ' 海格 · ' +
      map.continents +
      ' 大陆',
  )
  log(state, count + ' 个阵营已完成动员')
  return { map, state }
}
function log(s, text, who = null) {
  s.logs.unshift({ day: s.day, text, who })
  if (s.logs.length > 60) s.logs.pop()
}
export function stats(s, id) {
  let land = 0,
    industry = 0,
    army = 0
  for (const c of s.cells)
    if (c.owner === id) {
      land++
      industry += c.factories
      army += c.troops
    }
  for (const o of s.orders) if (o.actor === id && o.type === 'move') army += o.amount
  return { land, industry, army }
}

export function strength(cell, region, s) {
  const bonus =
    (s.players[cell.owner].tech.includes('drill') ? 0.1 : 0) + support(s, cell.owner, region.id)
  return (
    power(cell.troops, cell.units, 'defense', region.type === 2) *
    (1 + defense[region.type] / 100 + 0.25 * cell.fort + bonus)
  )
}
export function attackValue(s, o, region) {
  const p = s.players[o.actor]
  const bonus = (p.tech.includes('assault') ? 0.15 : 0) + support(s, o.actor, o.to)
  return (
    power(o.amount, o.units, 'attack', region.type === 2) *
    (1 + bonus) *
    (o.landing && !p.tech.includes('landing') ? 0.75 : 1)
  )
}

// Player, network and AI commands share this entry point. The actor is never
// taken from the payload. Validate the entire cost and target before mutation.
export function command({ state: s, map }, actor, order) {
  const { type, from, to, amount, template, landing = false } = order
  check(s.winner === null, '战局已结束')
  const p = s.players[actor],
    c = s.cells[from]
  check(Number.isInteger(actor) && p && s.cells.some((v) => v.owner === actor), '没有可用领土')
  switch (type) {
    case 'production': {
      const { industry } = stats(s, actor)
      check(
        linesAllowed(p, order.lines, industry, hasPort(s, map, actor)),
        '工厂不足、装备未解锁或没有沿海省份',
      )
      p.lines = { ...order.lines }
      log(s, '装备生产计划已调整', actor)
      return
    }
    case 'template': {
      const error = templateError(template, p)
      check(!error, error)
      p.template = template
      log(s, '采用新编制 · ' + design(template).detail, actor)
      return
    }
    case 'research': {
      const key = order.project
      check(
        typeof key === 'string' && Object.hasOwn(tech, key) && !p.research && !p.tech.includes(key),
        '研究槽忙碌或项目不可用',
      )
      const project = tech[key]
      check(!project.requires || p.tech.includes(project.requires), '需完成前置科技')
      p.research = { key, due: s.day + project.days }
      log(s, '开始研究' + project.name, actor)
      return
    }
    case 'air': {
      if (to === null) {
        p.air = null
        return
      }
      check(
        Number.isInteger(to) && s.cells[to] && ['support', 'bomb'].includes(order.mode),
        '空军目标无效',
      )
      check(p.stock.fighter > 0 && p.supply >= 8, '需要战斗机和 8 补给')
      if (order.mode === 'bomb')
        check(p.stock.bomber > 0 && s.cells[to].owner !== actor, '轰炸需要轰炸机和敌方目标')
      p.air = { target: to, mode: order.mode }
      p.supply -= 8
      log(s, '航空队飞往' + map.land[to].name, actor)
      return
    }
    case 'fleet':
      if (order.zone === null) {
        p.fleet = null
        return
      }
      check(
        Number.isInteger(order.zone) && map.water[order.zone] && hasPort(s, map, actor),
        '需要沿海省份与有效海区',
      )
      check(p.stock.escort > 0 && p.supply >= 10, '需要护航舰和 10 补给')
      p.fleet = order.zone
      p.supply -= 10
      log(s, '舰队前往' + map.water[p.fleet].name + '巡逻', actor)
      return
  }
  check(Number.isInteger(from) && c?.owner === actor, '无法指挥该省份')
  if (type === 'move') {
    check(typeof landing === 'boolean', '行军方式无效')
    check(Number.isInteger(amount) && amount >= 1 && amount < c.troops, '至少留守 1 个师')
    check(
      template === undefined || (validTemplate(template, p) && cohorts(c)[template] >= amount),
      '指定编制的部队不足',
    )
    check(!s.orders.some((o) => o.from === from && o.type === 'move'), '该省已派出部队')
    if (landing) {
      check(
        landingTargets(s, map, actor, from).some((r) => r.id === to),
        '登陆需从海岸出发，并控制目标海区',
      )
      check(p.stock.transport >= Math.ceil(amount / 2), '运输船不足')
    } else check(map.land[from].links.includes(to), '只能向相邻省份行军')
    const route = landing ? seaRoute(map, from, p.fleet) : []
    check(!landing || route.length, '没有可通航的水路')
    const cost = amount * (landing ? 4 : 2)
    check(p.supply >= cost, '补给不足')
    const units = detach(c, amount, template)
    subtract(c, amount, units)
    p.supply -= cost
    if (landing) p.stock.transport -= Math.ceil(amount / 2)
    const due = s.day + (landing ? crossingDays(route) : map.land[to].type === 2 ? 3 : 2)
    s.orders.push({ actor, type, from, to, amount, due, units, landing, route })
    log(s, amount + ' 个师向' + map.land[to].name + (landing ? '渡海' : '行军'), actor)
    return
  }
  check(typeof type === 'string' && Object.hasOwn(costs, type), '未知指令')
  const job = jobCost(type, p.template)
  check(!s.orders.some((o) => o.from === from && o.type !== 'move'), '该省生产队列已满')
  check(type === 'recruit' || c[job.field] < 3, '已达到最高等级')
  check(p.people >= job.people && p.supply >= job.supply, '人力或补给不足')
  const pending = { actor, type, from, due: s.day + job.days }
  if (type === 'recruit') {
    check(equipped(p, p.template), '装备不足，请调整生产线或师编制')
    pending.template = p.template
    for (const [key, n] of Object.entries(design(p.template).needs)) p.stock[key] -= n
  }
  p.people -= job.people
  p.supply -= job.supply
  s.orders.push(pending)
  log(s, map.land[from].name + '开始' + job.title, actor)
}

function arrive(s, map, o) {
  const { actor, from, to, amount, units } = o
  const c = s.cells[to],
    region = map.land[to]
  if (o.landing && control(s, o.route.at(-1), true) !== actor) {
    const home = s.cells[from]
    if (home.owner === actor) merge(home, amount, units)
    log(s, '失去制海权，登陆部队' + (home.owner === actor ? '折返' : '覆灭'), actor)
    return
  }
  if (c.owner === actor) {
    merge(c, amount, units)
    log(s, region.name + '收到增援 ' + amount + ' 师', actor)
    return
  }
  const attack = attackValue(s, o, region),
    defend = strength(c, region, s)
  if (attack > defend) {
    const previous = c.owner
    c.owner = actor
    c.troops = Math.max(1, amount - Math.ceil(((amount * defend) / attack) * 0.7))
    c.units = detach(o, c.troops)
    c.fort = Math.max(0, c.fort - 1)
    s.orders = s.orders.filter((job) => job.from !== to || job.type === 'move')
    log(s, nations[actor] + '攻占' + region.name, actor)
    log(s, region.name + '被' + nations[actor] + '占领', previous)
  } else {
    c.troops = Math.max(1, c.troops - Math.floor(((c.troops * attack) / defend) * 0.8))
    c.units = detach(c, c.troops)
    log(s, nations[actor] + '进攻' + region.name + '失利', actor)
    log(s, region.name + '击退' + nations[actor], c.owner)
  }
}

export function advance({ state: s, map }) {
  if (s.winner !== null) return
  s.day++
  for (const [id, p] of s.players.entries()) {
    const { land, industry } = stats(s, id)
    if (!land) continue
    if (p.research?.due <= s.day) {
      const { key } = p.research
      p.tech.push(key)
      p.research = null
      log(s, tech[key].name + '研究完成', id)
    }
    p.people += Math.ceil(land / 4)
    p.supply += industry * 2 + 2
    produce(p)
  }
  resolveTheaters(s, map, log)
  const due = s.orders.filter((o) => o.due <= s.day)
  s.orders = s.orders.filter((o) => o.due > s.day)
  for (const o of due) {
    const { actor, from, type } = o
    if (type === 'move') {
      arrive(s, map, o)
      continue
    }
    const c = s.cells[from],
      job = costs[type]
    if (c.owner !== actor) continue
    if (type === 'recruit') merge(c, job.amount, { [o.template]: job.amount })
    else c[job.field] += job.amount
    log(s, map.land[from].name + '完成' + job.title, actor)
  }
  const rank = s.players
    .map((p, id) => {
      const result = stats(s, id)
      resizeIndustry(p, result.industry, hasPort(s, map, id))
      if (!result.land) {
        p.air = null
        p.research = null
      }
      if (p.air?.mode === 'bomb' && s.cells[p.air.target].owner === id) p.air = null
      return { id, ...result }
    })
    .sort((a, b) => b.land - a.land || b.army - a.army)
  if (rank[0].land >= Math.ceil(s.cells.length * 0.6) || s.day >= 365) {
    s.winner = rank[0].id
    log(s, nations[s.winner] + '赢得了战役')
  }
}
