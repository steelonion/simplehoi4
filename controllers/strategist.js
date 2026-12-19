// A policy receives an observation and emits orders. No mutation of the observed game.
import { stats, strength, attackValue, costs, jobCost } from '../engine/game.js'
import { ledger, tech, detach, equipped, basic, artillery, armor, design } from '../engine/forces.js'
import { hasPort, landingTargets, control } from '../engine/theater.js'

function planIndustry(p, industry, coast) {
  const targets = { rifle: 30, gun: 15, fighter: 6, bomber: 4 }
  if (p.tech.includes('armor')) targets.tank = 12
  if (coast) {
    targets.escort = 6
    targets.transport = 5
  }
  const lines = ledger(() => 0)
  const keys = Object.keys(targets)
  const ratio = (k) => p.stock[k] / targets[k] + lines[k] * 0.28
  for (let i = 0; i < industry; i++) {
    const first = keys.sort((a, b) => ratio(a) - ratio(b))[0]
    lines[first]++
  }
  return lines
}

export function decide({ state: s, map }, id) {
  const me = s.players[id],
    orders = []
  if ((s.day + id) % 3) return orders
  const own = map.land.filter((r) => s.cells[r.id].owner === id)
  if (!own.length) return orders
  const enemy = (i) => s.cells[i].owner !== id
  const front = own.filter((r) => r.links.some(enemy))
  if (!front.length) front.push(...own.filter((r) => r.coast))
  const busy = (p, moving) => s.orders.some((o) => o.from === p.id && (o.type === 'move') === moving)
  const coast = hasPort(s, map, id)
  if (!me.research) {
    const project = ['tools', 'drill', 'armor', 'radar', 'assault', 'sonar', 'landing', 'dive'].find(
      (k) => !me.tech.includes(k) && (!tech[k].requires || me.tech.includes(tech[k].requires)),
    )
    if (project) orders.push({ type: 'research', project })
  }
  const lines = planIndustry(me, stats(s, id).industry, coast)
  if (Object.keys(lines).some((k) => lines[k] !== me.lines[k]))
    orders.push({ type: 'production', lines })
  let supply = me.supply
  const attacks = []
  function consider(r, i, landing) {
    const amount = Math.min(
      s.cells[r.id].troops - 1,
      Math.floor(supply / (landing ? 4 : 2)),
      landing ? me.stock.transport * 2 : Infinity,
    )
    if (amount < 1) return
    const order = { type: 'move', from: r.id, to: i, amount, landing }
    const value = attackValue(
      s,
      { ...order, actor: id, units: detach(s.cells[r.id], amount) },
      map.land[i],
    )
    attacks.push({ order, margin: value - strength(s.cells[i], map.land[i], s) })
  }
  for (const r of own) {
    if (busy(r, true)) continue
    for (const i of r.links.filter(enemy)) consider(r, i, false)
    if (r.coast && me.fleet !== null)
      for (const t of landingTargets(s, map, id, r.id)) consider(r, t.id, true)
  }
  const best = attacks.sort((a, b) => b.margin - a.margin)[0]
  if (best?.margin > 0) {
    orders.push(best.order)
    supply -= best.order.amount * (best.order.landing ? 4 : 2)
  } else {
    const rear = own.find((r) => !front.includes(r) && s.cells[r.id].troops > 4 && !busy(r, true))
    if (rear && front.length && supply >= 6) {
      const dist = Array(s.cells.length).fill(Infinity),
        queue = [...front]
      front.forEach((p) => (dist[p.id] = 0))
      for (const p of queue)
        for (const i of p.links)
          if (!enemy(i) && dist[i] === Infinity) {
            dist[i] = dist[p.id] + 1
            queue.push(map.land[i])
          }
      const to = rear.links.find((i) => dist[i] < dist[rear.id])
      if (to !== undefined) {
        orders.push({ type: 'move', from: rear.id, to, amount: 3 })
        supply -= 6
      }
    }
  }
  // Keep covering a convoy until it arrives. Otherwise patrol near a weak hostile shore.
  if (
    coast &&
    me.stock.escort &&
    supply >= 35 &&
    !s.orders.some((o) => o.actor === id && o.landing) &&
    !best?.order.landing
  ) {
    if (
      me.fleet === null ||
      !map.water[me.fleet].shores.some(enemy) ||
      control(s, me.fleet, true) !== id
    ) {
      const home = own.find((r) => r.coast && s.cells[r.id].troops > 1) || own[0]
      let score = Infinity,
        zone = null
      for (const r of map.land)
        if (r.coast && enemy(r.id)) {
          const cost = s.cells[r.id].troops * 200 + Math.hypot(home.x - r.x, home.y - r.y)
          if (cost < score) {
            zone = r.waters[0]
            score = cost
          }
        }
      if (zone !== null && zone !== me.fleet) {
        orders.push({ type: 'fleet', zone })
        supply -= 10
      }
    }
  }
  const target = best?.order.to ?? front[0]?.links.find(enemy)
  if (target !== undefined && me.stock.fighter && supply >= 55 && me.air?.target !== target) {
    orders.push({
      type: 'air',
      to: target,
      mode: me.stock.bomber && !(best?.margin > 0) ? 'bomb' : 'support',
    })
    supply -= 8
  }
  const available = front.filter((r) => !busy(r, false))
  const r = available[(s.day + id) % available.length]
  if (r) {
    const c = s.cells[r.id]
    const template = [armor, artillery, basic].find(
      (k) => (k !== armor || me.tech.includes('armor')) && equipped(me, k),
    )
    const type =
      supply > 210 && c.factories < 2 && s.day % 2
        ? 'factory'
        : template && me.people >= design(template).people
          ? 'recruit'
          : c.fort < 2
            ? 'fort'
            : 'factory'
    if (supply >= jobCost(type, template).supply && (type === 'recruit' || c[costs[type].field] < 3)) {
      if (type === 'recruit' && template !== me.template) orders.push({ type: 'template', template })
      orders.push({ type, from: r.id })
    }
  }
  return orders
}
