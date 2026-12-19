import { generate, defense, nations, random } from './map.js'

export const costs = {
  recruit: { title: '征募部队', supply: 30, people: 10, days: 2, field: 'troops', amount: 3 },
  factory: { title: '建设工厂', supply: 90, people: 0, days: 5, field: 'factories', amount: 1 },
  fort: { title: '修筑工事', supply: 45, people: 0, days: 3, field: 'fort', amount: 1 },
}
export function check(valid, msg = '存档格式无效') {
  if (!valid) throw Error(msg)
}
export function newGame(seed, count) {
  const map = generate(seed, count)
  const rng = random(seed + 'army')
  const players = Array.from({ length: count }, () => ({ people: 128, supply: 360 }))
  const cells = map.land.map((p) => ({ owner: p.home, troops: 1, factories: 0, fort: 0 }))
  for (const [id] of players.entries()) {
    const own = map.land.filter((p) => p.home === id)
    const capital = own.find((p) => p.capital === id)
    Object.assign(cells[capital.id], { troops: 12, factories: 3, fort: 1 })
    const others = own
      .filter((p) => p !== capital)
      .map((p) => ({ p, rank: rng() + (p.links.some((i) => cells[i].owner !== id) ? 1 : 0) }))
    others
      .sort((a, b) => b.rank - a.rank)
      .slice(0, 3)
      .forEach(({ p }, i) => {
        Object.assign(cells[p.id], { troops: 6 - i, factories: 1 })
      })
  }
  const state = { seed, players, cells, day: 0, orders: [], winner: null, logs: [] }
  log(state, '战役地图已生成，共 ' + cells.length + ' 个省份')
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
export function strength(cell, region) {
  return (cell.troops * (100 + defense[region.type] + 25 * cell.fort)) / 100
}

// The only player mutation interface. Identity is supplied by the caller,
// never inferred from the order or stored as a controller type.
export function command({ state: s, map }, actor, { type, from, to, amount }) {
  check(s.winner === null, '战局已结束')
  const p = s.players[actor],
    c = s.cells[from]
  check(Number.isInteger(actor) && p && Number.isInteger(from) && c?.owner === actor, '无法指挥该省份')
  if (type === 'move') {
    check(map.land[from].links.includes(to), '只能向相邻省份行军')
    check(Number.isInteger(amount) && amount >= 1 && amount < c.troops, '至少留守 1 个师')
    check(p.supply >= amount * 2, '补给不足')
    check(!s.orders.some((o) => o.from === from && o.type === 'move'), '该省已派出部队')
    c.troops -= amount
    p.supply -= amount * 2
    const due = s.day + (map.land[to].type === 2 ? 3 : 2)
    s.orders.push({ actor, type, from, to, amount, due })
    log(s, amount + ' 个师向' + map.land[to].name + '行军', actor)
  } else {
    check(typeof type === 'string' && Object.hasOwn(costs, type), '未知指令')
    const job = costs[type]
    check(!s.orders.some((o) => o.from === from && o.type !== 'move'), '该省生产队列已满')
    check(type === 'recruit' || c[job.field] < 3, '已达到最高等级')
    check(p.people >= job.people && p.supply >= job.supply, '人力或补给不足')
    p.people -= job.people
    p.supply -= job.supply
    s.orders.push({ actor, type, from, due: s.day + job.days })
    log(s, map.land[from].name + '开始' + job.title, actor)
  }
}

export function advance({ state: s, map }) {
  if (s.winner !== null) return
  s.day++
  for (const [id, p] of s.players.entries()) {
    const { land, industry } = stats(s, id)
    if (land) {
      p.people += Math.ceil(land / 4)
      p.supply += industry * 2 + 2
    }
  }
  const due = s.orders.filter((o) => o.due <= s.day)
  s.orders = s.orders.filter((o) => o.due > s.day)
  for (const o of due) {
    const { actor, from, type, to, amount } = o
    if (type !== 'move') {
      const job = costs[type]
      if (s.cells[from].owner === actor) {
        s.cells[from][job.field] += job.amount
        log(s, map.land[from].name + '完成' + job.title, actor)
      }
      continue
    }
    const c = s.cells[to],
      region = map.land[to]
    if (c.owner === actor) {
      c.troops += amount
      log(s, region.name + '收到增援 ' + amount + ' 师', actor)
      continue
    }
    const power = strength(c, region)
    if (amount > power) {
      const previous = c.owner
      c.owner = actor
      c.troops = Math.max(1, amount - Math.ceil(power * 0.7))
      c.fort = Math.max(0, c.fort - 1)
      s.orders = s.orders.filter((job) => job.from !== to || job.type === 'move')
      log(s, nations[actor] + '攻占' + region.name, actor)
      log(s, region.name + '被' + nations[actor] + '占领', previous)
    } else {
      c.troops = Math.max(1, c.troops - Math.floor(amount * 0.8))
      log(s, nations[actor] + '进攻' + region.name + '失利', actor)
      log(s, region.name + '击退' + nations[actor], c.owner)
    }
  }
  const rank = s.players
    .map((_, id) => ({ id, ...stats(s, id) }))
    .sort((a, b) => b.land - a.land || b.army - a.army)
  if (rank[0].land >= Math.ceil(s.cells.length * 0.6) || s.day >= 365) {
    s.winner = rank[0].id
    log(s, nations[s.winner] + '赢得了战役')
  }
}
