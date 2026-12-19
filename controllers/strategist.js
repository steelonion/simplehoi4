import { stats } from '../engine/game.js'
import { ledger, tech, design, gearKeys } from '../engine/forces.js'
import { hasPort, landingTargets } from '../engine/theater.js'
import { war, relation, score, allied } from '../engine/diplomacy.js'
import { population, templateCost } from '../engine/mobilization.js'
import { routes } from '../engine/combat.js'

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

// Controllers only receive detached observations and return regular orders.
export function decide({ state: s, map }, id) {
  const p = s.players[id],
    orders = []
  if (p.defeated) return orders
  const own = map.land.filter((r) => s.cells[r.id].owner === id)
  const units = s.divisions.filter((u) => u.owner === id)
  if (!own.length) return orders
  const enemies = s.players.flatMap((v, i) => (war(s, id, i) ? [i] : []))
  const candidates = s.players.flatMap((v, i) =>
    !v.defeated && id !== i && !allied(s, id, i) && relation(s, id, i).until <= s.day ? [i] : [],
  )
  const border = own.filter((r) => r.links.some((i) => candidates.includes(s.cells[i].owner)))
  const coast = hasPort(s, map, id)
  const { industry } = stats(s, id)
  if (p.invite !== null && relation(s, id, p.invite).opinion >= 0)
    orders.push({ type: 'joinAlliance', target: p.invite })
  for (const target of enemies) {
    const w = war(s, id, target),
      value = score(s, map, id, target)
    if (w.offer && w.offer.by !== id) {
      const accept = value <= 0 || s.day - w.since > 30
      orders.push({ type: accept ? 'accept' : 'reject', target })
      if (accept) return orders
    } else if (!w.offer && value < -35 && s.day - w.since > 10)
      orders.push({ type: 'offer', target, claims: [], reparations: 0 })
  }
  if (!enemies.length) {
    const allyWar = candidates.find((b) => s.players.some((v, i) => allied(s, id, i) && war(s, i, b)))
    if (allyWar !== undefined) orders.push({ type: 'joinWar', target: allyWar })
    else if (p.goal) {
      if (p.goal.due <= s.day) orders.push({ type: 'declare', target: p.goal.target })
    } else if (candidates.length) {
      const adjacent = border
        .flatMap((r) => r.links.map((i) => s.cells[i].owner))
        .filter((i) => candidates.includes(i))
      const target = adjacent[0] ?? candidates[0]
      if (relation(s, id, target).opinion < 45) orders.push({ type: 'justify', target })
    }
  }
  if (!p.research) {
    const project = Object.keys(tech).find(
      (k) => !p.tech.includes(k) && (!tech[k].requires || p.tech.includes(tech[k].requires)),
    )
    if (project) orders.push({ type: 'research', project })
  }
  const lines = planIndustry(p, industry, coast)
  if (Object.keys(lines).some((k) => lines[k] !== p.lines[k])) orders.push({ type: 'production', lines })
  if (population(s, map, id).available < 10000 && p.law < 5) orders.push({ type: 'law', law: p.law + 1 })
  const counts = p.tech.includes('armor') ? { I: 2, T: 2, A: 1, E: 1 } : { I: 4, E: 1 }
  const preferred = p.templates.find((t) => templateCost(t.counts, counts) === 0)
  if (p.xp >= 5 && !preferred)
    orders.push({ type: 'template', name: '编制 ' + s.next, counts, priority: 1 })
  const unassigned = units.filter((u) => u.army === null)
  if (unassigned.length)
    orders.push({
      type: 'army',
      army: p.armies[0]?.id,
      name: '第一集团军',
      ids: unassigned.map((u) => u.id),
    })
  const hostile = (i) => enemies.includes(s.cells[i].owner)
  const front = own.filter((r) => r.links.some(hostile))
  const home = front[0] || border[0] || own.find((r) => r.capital === id) || own[0]
  if (!p.queue.length && units.length < 30) {
    const canEquip = (t) => gearKeys.every((k) => p.stock[k] >= 2 * design(t.counts).needs[k])
    const t = preferred && canEquip(preferred) ? preferred : p.templates.find(canEquip)
    if (t)
      orders.push({
        type: 'train',
        template: t.id,
        at: home.id,
        parallel: 2,
        batches: 1,
        auto: true,
        priority: 1,
      })
  }
  for (const q of p.queue)
    if (s.cells[q.at].owner !== id)
      orders.push({ type: 'queue', action: 'relocate', id: q.id, at: home.id })
  const idle = units.filter((u) => !u.path.length && u.org >= 45)
  const send = (group, to, landing = false) => {
    if (group.length) orders.push({ type: 'move', ids: group.map((u) => u.id), to, landing })
  }
  if (front.length) {
    const goal = front[(s.day + id) % front.length]
    const to = goal.links.find(hostile)
    if (p.stock.fighter >= 1 && p.supply > 40 && p.air?.target !== to)
      orders.push({ type: 'air', mode: 'support', to })
    for (const r of front) {
      const defenders = idle.filter((u) => u.at === r.id)
      if (defenders.length) send(defenders, r.links.find(hostile))
    }
    const rear = idle.filter((u) => !front.some((r) => r.id === u.at))
    if (rear.length) {
      const path = routes(s, map, id, goal.id)
      send(rear.filter((u) => path(u.at)).slice(0, 3), goal.id)
    }
  } else if (coast && enemies.length) {
    const harbor =
      own.find((r) => r.coast && idle.some((u) => u.at === r.id)) || own.find((r) => r.coast)
    const shore = map.land.find((r) => r.coast && hostile(r.id))
    const targets = landingTargets(s, map, id, harbor.id)
    if (!targets.length && shore && p.stock.escort >= 1 && !units.some((u) => u.sea.length))
      orders.push({ type: 'fleet', zone: shore.waters[0] })
    else if (targets.length && p.stock.transport >= 1)
      send(
        idle.filter((u) => u.at === harbor.id).slice(0, Math.floor(p.stock.transport) * 2),
        targets[0].id,
        true,
      )
    const path = routes(s, map, id, harbor.id)
    send(idle.filter((u) => u.at !== harbor.id && path(u.at)).slice(0, 3), harbor.id)
  } else if (border.length) {
    for (const [i, u] of idle.entries())
      if (!border.some((r) => r.id === u.at)) send([u], border[i % border.length].id)
  }
  return orders
}
