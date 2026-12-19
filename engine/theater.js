import { side, record } from './reports.js'
import { clock } from './rules.js'
import { tenth } from './forces.js'
import { nations } from './map.js'
import { war } from './diplomacy.js'

export const hasPort = (s, map, id) => map.land.some((r) => r.coast && s.cells[r.id].owner === id)
export function presence(s, id, zone, naval) {
  const p = s.players[id]
  if (naval)
    return p.fleet === zone ? Math.floor(p.stock.escort) * (p.tech.includes('sonar') ? 1.5 : 1) : 0
  return p.air?.target === zone ? Math.floor(p.stock.fighter) * (p.tech.includes('radar') ? 1.5 : 1) : 0
}
export function control(s, zone, naval) {
  let holder = null,
    best = 0
  for (const id of s.players.keys()) {
    const power = presence(s, id, zone, naval)
    if (power > best) {
      holder = id
      best = power
    } else if (power === best) holder = null
  }
  return holder
}
export function support(s, id, target) {
  const p = s.players[id]
  if (p.air?.target !== target || p.air.mode !== 'support' || control(s, target, false) !== id) return 0
  return Math.min(p.tech.includes('dive') ? 0.5 : 0.3, Math.floor(p.stock.bomber) * 0.1)
}
// Search only connected water, never straight through a peninsula.
export function seaRoute(map, from, zone) {
  const start = map.land[from].waters
  const prev = new Map(start.map((i) => [i, null]))
  const queue = [...start]
  for (const i of queue) {
    if (i === zone) {
      const path = []
      for (let j = i; j !== null; j = prev.get(j)) path.push(j)
      return path.reverse()
    }
    for (const j of map.water[i].links)
      if (!prev.has(j)) {
        prev.set(j, i)
        queue.push(j)
      }
  }
  return []
}
export const crossingDays = (route) => 4 + Math.floor((route.length - 1) / 6)
export function landingTargets(s, map, actor, from) {
  if (!map.land[from]?.coast || s.cells[from].owner !== actor) return []
  const zone = s.players[actor].fleet
  if (zone === null || control(s, zone, true) !== actor) return []
  return map.water[zone].shores.filter((i) => war(s, actor, s.cells[i].owner)).map((i) => map.land[i])
}
export function resolveTheaters(s, map, log) {
  // Resolve against pre-combat force levels so player order cannot decide a tie.
  const losses = []
  if (s.day % 2 === 0)
    for (const naval of [true, false]) {
      const posted = (id) => (naval ? s.players[id].fleet : s.players[id].air?.target)
      const pending = new Set([...s.players.keys()].filter((id) => posted(id) != null))
      // One report per connected group of belligerents in the same zone.
      // Bombers without fighter cover are still targets.
      for (const first of pending) {
        const zone = posted(first),
          group = [first]
        pending.delete(first)
        for (const id of group)
          for (const other of pending) {
            if (posted(other) === zone && war(s, id, other)) {
              pending.delete(other)
              group.push(other)
            }
          }
        if (group.length < 2 || !group.some((id) => presence(s, id, zone, naval))) continue
        const sides = group.map(side)
        for (const team of sides) {
          const id = team.id
          const enemy = Math.max(...group.map((i) => (war(s, id, i) ? presence(s, i, zone, naval) : 0)))
          const own = presence(s, id, zone, naval)
          if (enemy > 0 && (own <= enemy || s.day % 4 === 0)) losses.push({ id, naval, zone, team })
        }
        record(s, { to: zone, start: clock(s), sides }, naval ? '海战' : '空战')
      }
    }
  for (const { id, naval, zone, team } of losses) {
    const p = s.players[id]
    if (naval) {
      p.stock.escort = tenth(p.stock.escort - 1)
      team.lost.escort = 1
      if (p.stock.escort < 1) p.fleet = null
      log(s, map.water[zone].name + '交战，损失 1 艘护航舰', id)
    } else {
      const fighter = p.stock.fighter >= 1
      const k = fighter ? 'fighter' : 'bomber'
      p.stock[k] = tenth(p.stock[k] - 1)
      team.lost[k] = 1
      if (p.stock.fighter < 1 && p.stock.bomber < 1) p.air = null
      log(s, map.land[zone].name + '空战，损失 1 架' + (fighter ? '战斗机' : '轰炸机'), id)
    }
  }
  if (s.day % 3) return
  for (const [id, p] of s.players.entries()) {
    if (p.air?.mode !== 'bomb' || p.stock.bomber < 1) continue
    const t = p.air.target,
      c = s.cells[t]
    if (!war(s, id, c.owner) || control(s, t, false) !== id) continue
    const unit = s.divisions.find((u) => u.at === t)
    const hitFactory = c.factories > 0
    if (hitFactory) c.factories--
    else if (unit) unit.org = Math.max(0, unit.org - 20)
    else continue
    record(
      s,
      {
        to: t,
        start: clock(s),
        sides: [side(id), side(c.owner)],
        effect: hitFactory ? '工厂 −1' : '组织度下降',
      },
      '轰炸',
    )
    log(s, '轰炸命中' + map.land[t].name, id)
    log(s, map.land[t].name + '遭' + nations[id] + '轰炸', c.owner)
  }
}
