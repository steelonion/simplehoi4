import { nations } from './map.js'
import { detach } from './forces.js'

export const seas = ['北境海', '东湾海', '南星洋', '西岚海']
export function sector(region) {
  const x = (region.x - 600) / 525,
    y = (region.y - 450) / 383
  return Math.abs(x) > Math.abs(y) ? (x > 0 ? 1 : 3) : y > 0 ? 2 : 0
}
export const hasPort = (s, map, id) => map.land.some((r) => r.coast && s.cells[r.id].owner === id)
export function presence(s, id, zone, naval) {
  const p = s.players[id]
  if (naval) return p.fleet === zone ? p.stock.escort * (p.tech.includes('sonar') ? 1.5 : 1) : 0
  return p.air?.target === zone ? p.stock.fighter * (p.tech.includes('radar') ? 1.5 : 1) : 0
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
  return Math.min(p.tech.includes('dive') ? 0.5 : 0.3, p.stock.bomber * 0.1)
}
export function landingTargets(s, map, actor, from) {
  if (!map.land[from].coast || s.cells[from].owner !== actor) return []
  const zone = s.players[actor].fleet
  if (zone === null || control(s, zone, true) !== actor) return []
  return map.land.filter(
    (r) => r.coast && sector(r) === zone && r.id !== from && s.cells[r.id].owner !== actor,
  )
}
export function resolveTheaters(s, map, log) {
  // Resolve against pre-combat force levels so player order cannot decide a tie.
  const losses = []
  for (const [id, p] of s.players.entries()) {
    for (const naval of [true, false]) {
      const zone = naval ? p.fleet : p.air?.target
      if (zone == null) continue
      const enemy = Math.max(...s.players.map((_, i) => (i === id ? 0 : presence(s, i, zone, naval))))
      if (!enemy || s.day % 2) continue
      const own = presence(s, id, zone, naval)
      if (own <= enemy || s.day % 4 === 0) losses.push({ id, naval, zone })
    }
  }
  for (const { id, naval, zone } of losses) {
    const p = s.players[id]
    if (naval) {
      p.stock.escort--
      if (!p.stock.escort) p.fleet = null
      log(s, seas[zone] + '交战，损失 1 艘护航舰', id)
    } else {
      const fighter = p.stock.fighter > 0
      p.stock[fighter ? 'fighter' : 'bomber']--
      if (!p.stock.fighter && !p.stock.bomber) p.air = null
      log(s, map.land[zone].name + '空战，损失 1 架' + (fighter ? '战斗机' : '轰炸机'), id)
    }
  }
  if (s.day % 3) return
  for (const [id, p] of s.players.entries()) {
    if (p.air?.mode !== 'bomb' || !p.stock.bomber) continue
    const t = p.air.target,
      c = s.cells[t]
    if (c.owner === id || control(s, t, false) !== id) continue
    if (!c.factories && c.troops === 1) continue
    if (c.factories) c.factories--
    else {
      c.troops--
      c.units = detach(c, c.troops)
    }
    log(s, '轰炸命中' + map.land[t].name, id)
    log(s, map.land[t].name + '遭' + nations[id] + '轰炸', c.owner)
  }
}
