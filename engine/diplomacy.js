import { finish } from './reports.js'
import { nations } from './map.js'
import { check, integer, log, titleOk, halt } from './rules.js'
export const pair = (a, b) => (a < b ? a + '-' + b : b + '-' + a)
export const relation = (s, a, b) => s.relations[pair(a, b)] || { opinion: 0, until: 0, war: null }
export const war = (s, a, b) => relation(s, a, b).war
export const allied = (s, a, b) =>
  s.players[a].alliance !== null && s.players[a].alliance === s.players[b].alliance
export function victory(s, map, id) {
  let total = 0,
    held = 0
  for (const r of map.land)
    if (r.home === id) {
      total += r.vp
      if (s.cells[r.id].owner === id) held += r.vp
    }
  return Math.round((100 * held) / total)
}
export function score(s, map, id, target) {
  const w = war(s, id, target)
  if (!w) return 0
  let n = Math.trunc((w.loss[target] - w.loss[id]) / 500) + 2 * (w.kills[id] - w.kills[target])
  for (const [i, c] of s.cells.entries()) {
    const r = map.land[i]
    if (c.owner === id && r.home === target) n += r.vp * 2
    if (c.owner === target && r.home === id) n -= r.vp * 2
  }
  return Math.max(-100, Math.min(100, n))
}
function start(s, a, b) {
  const r = relation(s, a, b)
  check(!r.war && !allied(s, a, b) && s.day >= r.until, '已交战、同盟或停战保护中')
  r.war = {
    attacker: a,
    defender: b,
    since: s.day,
    occupied: [],
    loss: { [a]: 0, [b]: 0 },
    kills: { [a]: 0, [b]: 0 },
    offer: null,
  }
  r.opinion = -100
  s.relations[pair(a, b)] = r
  if (s.players[a].goal?.target === b) s.players[a].goal = null
  if (s.players[b].goal?.target === a) s.players[b].goal = null
  log(s, nations[a] + '向' + nations[b] + '宣战')
}
export const price = (map, claims, reparations) =>
  claims.reduce((n, i) => n + map.land[i].vp * 2, 0) + Math.ceil(reparations / 10)
function settle(s, map, a, b) {
  const r = relation(s, a, b),
    o = r.war.offer
  const other = o.by === a ? b : a
  for (const [i, c] of s.cells.entries()) {
    if (![a, b].includes(c.owner) || ![a, b].includes(map.land[i].home)) continue
    const home = map.land[i].home
    if (c.owner !== home && !o.claims.includes(i) && r.war.occupied.includes(i)) transfer(s, i, home)
  }
  const n = Math.min(s.players[other].supply, o.reparations)
  s.players[other].supply -= n
  s.players[o.by].supply += n
  r.war = null
  r.until = s.day + 30
  r.opinion = -30
  for (const u of s.divisions)
    if ([a, b].includes(u.owner)) {
      if (s.cells[u.at].owner !== u.owner) {
        const i = s.cells.findIndex((c) => c.owner === u.owner)
        if (i >= 0) u.at = i
        halt(u)
      }
      if (u.path.some((i) => s.cells[i].owner !== u.owner && !war(s, u.owner, s.cells[i].owner))) halt(u)
    }
  s.divisions = s.divisions.filter((u) => s.cells[u.at].owner === u.owner)
  for (const v of [...s.battles])
    if (v.defender !== s.cells[v.to].owner || !war(s, v.actor, v.defender)) finish(s, v, '停战')
  log(s, nations[a] + '与' + nations[b] + '停战 · 割让 ' + o.claims.length + ' 省，赔款 ' + n + ' 补给')
}
export function transfer(s, i, id) {
  const c = s.cells[i]
  c.owner = id
  c.resistance = 30
  c.compliance = 0
  s.orders = s.orders.filter((j) => j.from !== i)
}
export function diplomacy(s, map, id, o) {
  const p = s.players[id],
    b = o.target,
    q = s.players[b]
  if (o.type === 'found') {
    check(
      !p.alliance && titleOk(o.name) && !s.players.some((v) => v.alliance === o.name),
      '同盟名称无效或已加入同盟',
    )
    p.alliance = o.name
    p.invite = null
    log(s, nations[id] + '成立同盟 · ' + o.name)
    return
  }
  check(integer(b, 0, s.players.length - 1) && b !== id && !q.defeated, '请选择其他存续国家')
  const r = relation(s, id, b),
    w = r.war
  switch (o.type) {
    case 'improve':
      check(!w && p.supply >= 10, '交战中或补给不足')
      p.supply -= 10
      r.opinion = Math.min(100, r.opinion + 15)
      break
    case 'justify':
      check(!w && !allied(s, id, b) && !p.goal && r.until <= s.day, '无法准备战争目标')
      p.goal = { target: b, due: s.day + 5 }
      r.opinion = Math.max(-100, r.opinion - 30)
      log(s, nations[id] + '正在准备对' + nations[b] + '的战争目标')
      break
    case 'withdrawGoal':
      check(p.goal?.target === b, '没有该战争目标')
      p.goal = null
      break
    case 'declare':
      check(p.goal?.target === b && p.goal.due <= s.day, '先准备战争目标，需 5 天')
      start(s, id, b)
      return
    case 'invite':
      check(p.alliance && !q.alliance && !w, '需要先成立同盟，目标须独立且和平')
      q.invite = id
      log(s, nations[id] + '邀请你加入同盟', b)
      break
    case 'joinAlliance':
      check(
        p.invite === b &&
          q.alliance &&
          !p.alliance &&
          !s.players.some((v, i) => v.alliance === q.alliance && war(s, id, i)),
        '邀请失效或与成员交战中',
      )
      p.alliance = q.alliance
      p.invite = null
      r.opinion = 80
      for (const [i, v] of s.players.entries())
        if (allied(s, id, i)) {
          if (v.goal?.target === id) v.goal = null
          if (p.goal?.target === i) p.goal = null
        }
      log(s, nations[id] + '加入' + p.alliance)
      break
    case 'joinWar':
      check(
        p.alliance && s.players.some((v, i) => allied(s, id, i) && i !== id && war(s, i, b)),
        '没有盟友正在对该国作战',
      )
      start(s, id, b)
      return
    case 'offer': {
      check(w && !w.offer, '没有战争或已有议案')
      check(
        Array.isArray(o.claims) &&
          new Set(o.claims).size === o.claims.length &&
          o.claims.every(
            (i) =>
              integer(i, 0, s.cells.length - 1) &&
              s.cells[i].owner === id &&
              map.land[i].home === b &&
              w.occupied.includes(i),
          ),
        '只能索取本次占领的敌方核心省份',
      )
      check(
        integer(o.reparations, 0, 1000) &&
          price(map, o.claims, o.reparations) <= Math.max(0, score(s, map, id, b)),
        '战争分数不足',
      )
      w.offer = { by: id, claims: [...o.claims], reparations: o.reparations }
      log(s, nations[id] + '提出停战议案', b)
      break
    }
    case 'accept':
      check(
        w?.offer &&
          w.offer.by === b &&
          w.offer.claims.every((i) => s.cells[i].owner === b) &&
          price(map, w.offer.claims, w.offer.reparations) <= Math.max(0, score(s, map, b, id)),
        '议案无效或战况已变，请重新谈判',
      )
      settle(s, map, id, b)
      break
    case 'reject':
      check(w?.offer, '没有待处理议案')
      w.offer = null
      log(s, '停战提议已撤回或被拒绝', b)
      break
    default:
      check(false, '未知外交指令')
  }
  s.relations[pair(id, b)] = r
}
export function surrender(s, map, id, enemy) {
  const p = s.players[id]
  p.defeated = true
  p.air = null
  p.fleet = null
  p.goal = null
  p.queue = []
  p.armies = []
  p.research = null
  for (const [i, c] of s.cells.entries()) if (c.owner === id) transfer(s, i, enemy)
  for (const u of s.divisions) if (u.owner === id) p.dead += u.men
  s.divisions = s.divisions.filter((u) => u.owner !== id)
  for (const [j, v] of s.players.entries()) {
    if (v.goal?.target === id) v.goal = null
    if (v.invite === id) v.invite = null
    if (war(s, id, j)) relation(s, id, j).war = null
  }
  for (const b of [...s.battles]) if (b.actor === id || b.defender === id) finish(s, b, '投降')
  log(s, nations[id] + '丢失关键胜利点，向' + nations[enemy] + '投降')
}
