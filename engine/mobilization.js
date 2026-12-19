import { battalions, companies, laws, design, gearKeys, tenth, templateError } from './forces.js'
import { check, halt, log, titleOk, integer, selectedUnits } from './rules.js'

export const templateOf = (p, u) => p.templates.find((t) => t.id === u.template)
export const spec = (s, u) => design(templateOf(s.players[u.owner], u).counts)
export const trainingDays = (p, d) => Math.ceil(d.days * (1 + laws[p.law].penalty / 100))
export const equipment = (u, d) =>
  Math.min(1, ...gearKeys.filter((k) => d.needs[k]).map((k) => u.gear[k] / d.needs[k]))
export const readiness = (u, d) => Math.min(1, u.men / d.people, equipment(u, d))

// Only the current, unpaused training batch competes for equipment at midnight.
// Returned kit is still carried by the unit until it is processed, not in the depot.
export function equipmentReport(s, id, conversion) {
  const p = s.players[id]
  const rows = gearKeys.map((key) => ({ key, stock: p.stock[key], field: 0, training: 0, returns: 0 }))
  let underEquipped = 0,
    training = 0,
    paused = 0
  function account(u, d, group) {
    for (const r of rows) {
      const gap = tenth(d.needs[r.key] - u.gear[r.key])
      if (gap > 0) r[group] = tenth(r[group] + gap)
      else r.returns = tenth(r.returns - gap)
    }
  }
  for (const u of s.divisions) {
    if (u.owner !== id) continue
    const d = conversion?.ids.has(u.id) ? conversion.design : spec(s, u)
    if (equipment(u, d) < 1) underEquipped++
    account(u, d, 'field')
  }
  for (const q of p.queue) {
    if (q.paused) {
      paused += q.recruits.length
      continue
    }
    const d = design(templateOf(p, q).counts)
    training += q.recruits.length
    for (const u of q.recruits) account(u, d, 'training')
  }
  for (const r of rows) {
    r.balance = tenth(r.stock - r.field - r.training)
  }
  return { rows, underEquipped, training, paused }
}

export const supplyIncome = (industry) => 2 + 2 * industry
function trainingDraw(stock, held, need) {
  return Math.min(stock, need - held, Math.ceil(need / 4))
}
// Project just the automatic midnight flows, in the same priority order as mobilize.
export function supplyReport(p, industry) {
  const income = p.defeated ? 0 : supplyIncome(industry)
  let after = p.supply + income,
    remaining = 0
  for (const q of [...p.queue].sort((a, b) => b.priority - a.priority)) {
    if (q.paused || p.defeated) continue
    const need = design(templateOf(p, q).counts).supply
    for (const u of q.recruits) {
      remaining += Math.max(0, need - u.supply)
      after -= trainingDraw(after, u.supply, need)
    }
  }
  return { income, after, remaining, draw: p.supply + income - after }
}
// A replacement counts once, even though it removes one unit and adds another.
export function templateCost(before, counts) {
  if (!before) return 5
  function changes(group) {
    let added = 0,
      removed = 0
    for (const code of Object.keys(group)) {
      const delta = (counts[code] || 0) - (before[code] || 0)
      if (delta > 0) added += delta
      else removed -= delta
    }
    return Math.max(added, removed)
  }
  return changes(battalions) + 2 * changes(companies)
}
export function population(s, map, id) {
  const p = s.players[id]
  let total = 0,
    eligible = 0,
    field = 0,
    training = 0,
    garrison = 0
  for (const [i, c] of s.cells.entries())
    if (c.owner === id) {
      total += c.population
      if (map.land[i].home === id) eligible += c.population
      else {
        eligible += c.population * (0.02 + (0.18 * c.compliance) / 100)
        garrison += 100 + c.resistance * 6
      }
    }
  for (const u of s.divisions) if (u.owner === id) field += u.men
  for (const q of p.queue) for (const u of q.recruits) training += u.men
  const limit = Math.max(0, Math.floor((eligible * laws[p.law].rate) / 100) - p.dead)
  const pool = Math.min(p.mobilized, limit)
  const available = Math.max(0, pool - training - field - garrison)
  return { total, limit, field, training, garrison, pool, available }
}
const recruit = () => ({ men: 0, supply: 0, gear: { rifle: 0, gun: 0, tank: 0 }, progress: 0 })
export function deploy(s, id, template, at, unit = null, label = '') {
  const p = s.players[id],
    d = design(p.templates.find((t) => t.id === template).counts)
  const serial = ++p.serial
  const u = {
    id: s.next++,
    owner: id,
    at,
    template,
    army: null,
    name: label || '第 ' + serial + ' 师',
    men: unit ? unit.men : d.people,
    gear: unit ? unit.gear : { ...d.needs },
    org: unit ? Math.min(100, unit.progress) : 100,
    path: [],
    sea: [],
    remaining: 0,
    supplied: false,
    deployment: false,
  }
  s.divisions.push(u)
  return u
}
export function military(s, map, id, o) {
  const p = s.players[id]
  const byId = (k) => p.templates.find((t) => t.id === k)
  const t = byId(o.template)
  const place = (i) => integer(i, 0, s.cells.length - 1) && s.cells[i].owner === id
  if (o.type === 'law') {
    check(integer(o.law, 0, laws.length - 1), '无效法案')
    p.law = o.law
    p.mobilized = Math.min(p.mobilized, population(s, map, id).limit)
    log(s, '通过征兵法案 · ' + laws[p.law].name, id)
  } else if (o.type === 'template') {
    check(o.template === undefined || t, '模板不存在')
    const error = templateError(o.counts)
    check(!error, error)
    check(titleOk(o.name) && !p.templates.some((v) => v !== t && v.name === o.name), '名称重复或无效')
    check(integer(o.priority, 0, 2), '优先级无效')
    const cost = templateCost(t?.counts, o.counts)
    check(p.xp >= cost, '陆军经验不足')
    check(t || p.templates.length < 24, '最多保存 24 个模板')
    const changes = { name: o.name, counts: { ...o.counts }, priority: o.priority }
    if (t) {
      if (cost > 0) {
        for (const u of s.divisions)
          if (u.owner === id && u.template === t.id) u.org = Math.min(60, u.org)
        for (const q of p.queue)
          if (q.template === t.id) for (const u of q.recruits) u.progress = Math.min(u.progress, 50)
      }
      Object.assign(t, changes)
    } else p.templates.push({ ...changes, id: s.next++ })
    p.xp -= cost
    log(s, '保存编制 · ' + o.name, id)
  } else if (o.type === 'deleteTemplate') {
    check(
      t &&
        p.templates.length > 1 &&
        !p.queue.some((q) => q.template === t.id) &&
        !s.divisions.some((u) => u.owner === id && u.template === t.id),
      '模板正在使用或仅剩一个模板',
    )
    p.templates.splice(p.templates.indexOf(t), 1)
  } else if (o.type === 'train') {
    check(t && place(o.at), '请选择有效模板和己方部署省份')
    check(
      p.queue.length < 10 &&
        integer(o.parallel, 1, 12) &&
        integer(o.batches, 1, 30) &&
        integer(o.priority, 0, 2) &&
        typeof o.auto === 'boolean',
      '训练参数无效或已达 10 条队列',
    )
    check(!o.name || titleOk(o.name), '番号无效')
    p.queue.push({
      id: s.next++,
      at: o.at,
      template: t.id,
      parallel: o.parallel,
      batches: o.batches,
      auto: o.auto,
      priority: o.priority,
      name: o.name || '',
      paused: false,
      recruits: Array.from({ length: o.parallel }, recruit),
    })
    log(s, t.name + '开始集训', id)
  } else if (o.type === 'queue') {
    const q = p.queue.find((v) => v.id === o.id)
    check(q, '队列不存在')
    switch (o.action) {
      case 'pause':
        q.paused = !q.paused
        break
      case 'auto':
        q.auto = !q.auto
        break
      case 'priority':
        q.priority = (q.priority + 1) % 3
        break
      case 'relocate':
        check(place(o.at), '需要己方省份')
        q.at = o.at
        break
      case 'cancel':
        for (const u of q.recruits) {
          p.supply += u.supply
          for (const k of gearKeys) p.stock[k] = tenth(p.stock[k] + u.gear[k])
        }
        p.queue.splice(p.queue.indexOf(q), 1)
        break
      case 'deploy':
        check(place(q.at), '部署地失守，请重新指定')
        check(
          q.recruits.some((u) => u.progress >= 20),
          '训练至少达到 20%',
        )
        release(s, id, q, 20)
        break
      default:
        check(false, '未知训练指令')
    }
  } else {
    const units = selectedUnits(s, id, o.ids)
    if (o.type === 'convert') {
      check(t, '模板不存在')
      for (const u of units)
        if (u.template !== t.id) {
          u.template = t.id
          u.org = Math.min(30, u.org)
        }
    } else if (o.type === 'rename') {
      check(units.length === 1 && titleOk(o.name), '请选择一个师并填写有效名称')
      units[0].name = o.name
    } else if (o.type === 'army') {
      let army = o.army
      if (army === undefined) {
        check(titleOk(o.name) && p.armies.length < 20, '集团军名称无效或已达上限')
        army = s.next++
        p.armies.push({ id: army, name: o.name, line: [] })
      }
      check(army === null || p.armies.some((a) => a.id === army), '集团军不存在')
      for (const u of units) {
        if (u.army !== army && u.deployment) halt(u)
        u.army = army
      }
      pruneArmies(s, id)
    } else check(false, '未知军事指令')
  }
}
export function pruneArmies(s, id) {
  const p = s.players[id],
    used = new Set(s.divisions.filter((u) => u.owner === id).map((u) => u.army))
  p.armies = p.armies.filter((a) => used.has(a.id))
}
function release(s, id, q, min) {
  const p = s.players[id],
    d = design(templateOf(p, q).counts)
  const slots = 120 - s.divisions.filter((u) => u.owner === id).length
  const ready = q.recruits
    .filter(
      (u) => u.progress >= min && readiness(u, d) >= min / 100 && u.supply >= (d.supply * min) / 100,
    )
    .slice(0, Math.max(0, slots))
  check(ready.length || min === 100, '兵员装备不足或已达 120 师上限')
  for (const u of ready) {
    const unit = deploy(s, id, q.template, q.at, u, q.name ? q.name + ' ' + (p.serial + 1) : '')
    log(s, unit.name + '已部署', id)
  }
  q.recruits = q.recruits.filter((u) => !ready.includes(u))
  if (!q.recruits.length) {
    if (--q.batches) q.recruits = Array.from({ length: q.parallel }, recruit)
    else p.queue.splice(p.queue.indexOf(q), 1)
  }
}
export function mobilize(s, map, id) {
  const p = s.players[id],
    pop = population(s, map, id)
  p.mobilized = Math.min(pop.limit, p.mobilized + Math.max(100, Math.ceil(pop.total * 0.001)))
  let available = Math.max(0, p.mobilized - pop.field - pop.training - pop.garrison)
  const unstaffed = pop.pool < pop.field + pop.training + pop.garrison
  for (const [i, c] of s.cells.entries())
    if (c.owner === id && map.land[i].home !== id) {
      c.compliance = Math.min(100, c.compliance + (unstaffed ? 0 : 1))
      c.resistance = Math.max(0, Math.min(100, c.resistance + (unstaffed ? 3 : -1)))
      if (c.resistance >= 70 && s.day % 7 === 0) c.factories = Math.max(0, c.factories - 1)
    }
  const tasks = []
  for (const u of s.divisions) if (u.owner === id) tasks.push({ u, priority: templateOf(p, u).priority })
  for (const q of p.queue) for (const u of q.recruits) tasks.push({ u, q, priority: q.priority })
  for (const { u, q } of tasks.sort((a, b) => b.priority - a.priority)) {
    const d = design(templateOf(p, q || u).counts)
    if (q?.paused) continue
    const change = Math.min(available, d.people - u.men, Math.ceil(d.people / (q ? 4 : 8)))
    u.men += change
    available -= change
    for (const k of gearKeys) {
      const n = Math.min(p.stock[k], d.needs[k] - u.gear[k], Math.ceil(d.needs[k] / 4))
      u.gear[k] = tenth(u.gear[k] + n)
      p.stock[k] = tenth(p.stock[k] - n)
    }
    if (q) {
      const supply = trainingDraw(p.supply, u.supply, d.supply)
      p.supply -= supply
      u.supply += supply
      u.progress = Math.min(
        100 * readiness(u, d),
        (100 * u.supply) / d.supply,
        u.progress + 100 / trainingDays(p, d) + 1e-8,
      )
    } else if (!u.path.length && !s.battles.some((b) => b.to === u.at)) u.org = Math.min(100, u.org + 18)
  }
  for (const q of [...p.queue])
    if (q.auto && !q.paused && s.cells[q.at].owner === id) release(s, id, q, 100)
}
