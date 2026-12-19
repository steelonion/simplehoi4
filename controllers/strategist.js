// A policy receives an observation and emits ordinary orders. It never advances
// the clock, applies combat outcomes or touches the live game object.
import { strength, costs } from '../engine/game.js'

export function decide({ state: s, map }, id) {
  const me = s.players[id],
    orders = []
  if ((s.day + id) % 3) return orders
  const own = map.land.filter((p) => s.cells[p.id].owner === id)
  if (!own.length) return orders
  const enemy = (i) => s.cells[i].owner !== id
  const front = own.filter((p) => p.links.some(enemy))
  const busy = (p, moving) => s.orders.some((o) => o.from === p.id && (o.type === 'move') === moving)
  const weakest = (p) =>
    p.links
      .filter(enemy)
      .sort((i, j) => strength(s.cells[i], map.land[i]) - strength(s.cells[j], map.land[j]))[0]
  const attack = front
    .filter((p) => !busy(p, true))
    .map((p) => {
      const to = weakest(p),
        amount = Math.min(s.cells[p.id].troops - 1, Math.floor(me.supply / 2))
      return {
        type: 'move',
        from: p.id,
        to,
        amount,
        margin: amount - strength(s.cells[to], map.land[to]),
      }
    })
    .sort((a, b) => b.margin - a.margin)[0]
  if (attack?.margin > 0) orders.push(attack)
  else {
    const rear = own.find((p) => !front.includes(p) && s.cells[p.id].troops > 4 && !busy(p, true))
    if (rear && front.length) {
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
      if (to !== undefined && me.supply >= 6) orders.push({ type: 'move', from: rear.id, to, amount: 3 })
    }
  }
  const supply = me.supply - (orders[0]?.amount || 0) * 2
  const available = front.filter((p) => !busy(p, false))
  const p = available[(s.day + id) % available.length]
  if (p) {
    const c = s.cells[p.id]
    const type =
      supply > 210 && c.factories < 2 && s.day % 2
        ? 'factory'
        : me.people >= 10
          ? 'recruit'
          : c.fort < 2
            ? 'fort'
            : 'factory'
    if (supply >= costs[type].supply && (type === 'recruit' || c[costs[type].field] < 3))
      orders.push({ type, from: p.id })
  }
  return orders
}
