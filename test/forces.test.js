import { test } from 'node:test'
import assert from 'node:assert/strict'
import { newGame, advance, command } from '../engine/game.js'
import { ledger, tech, design } from '../engine/forces.js'
import { control, landingTargets, crossingDays } from '../engine/theater.js'
import { loadSave, SAVE_VERSION } from '../server/saves.js'
import { population, spec, templateCost } from '../engine/mobilization.js'
import { war, score, relation } from '../engine/diplomacy.js'
import { battleInfo } from '../engine/combat.js'

const tick = (game, n) => {
  for (let i = 0; i < n * 24; i++) advance(game)
}
const serialize = (game) =>
  JSON.parse(JSON.stringify({ version: SAVE_VERSION, seat: 0, state: game.state }))
const send = (game, order) => command(game, 0, order)
const empty = () => ledger(() => 0)
const setup = () => {
  const g = newGame('军演', 7)
  const capital = g.map.land.find((r) => r.capital === 0)
  return { g, s: g.state, capital, p: g.state.players[0], from: capital.id }
}
test('工厂不能超配，产能保留余数，前置科技和研究槽生效', () => {
  const { g, p, s } = setup()
  const before = structuredClone(p)
  for (const lines of [
    { ...empty(), rifle: 99 },
    { ...empty(), gun: -1 },
    { ...empty(), tank: 1 },
    { ...empty(), gun: 0.2 },
  ]) {
    assert.throws(() => send(g, { type: 'production', lines }))
  }
  assert.throws(() => send(g, { type: 'research', project: 'armor' }))
  assert.deepEqual(p, before)
  send(g, { type: 'production', lines: { ...empty(), gun: 1 } })
  send(g, { type: 'research', project: 'tools' })
  assert.throws(() => send(g, { type: 'research', project: 'drill' }))
  tick(g, 1)
  assert.equal(p.progress.gun, 4)
  assert.equal(p.stock.gun, 9)
  tick(g, 5)
  assert.equal(p.stock.gun, 14)
  assert.equal(p.progress.gun, 0)
  send(g, { type: 'research', project: 'armor' })
  tick(g, tech.armor.days)
  send(g, { type: 'production', lines: { ...empty(), tank: 2 } })
  tick(g, 6)
  assert.equal(p.stock.tank, 6)
  const armor = { I: 2, T: 2, A: 1, E: 1 }
  send(g, { type: 'template', counts: armor, name: '装甲师', priority: 1 })
  assert.deepEqual(s.players[0].templates.at(-1).counts, armor)
})

test('只接受当前存档格式，拒绝缺失或不匹配的版本号', () => {
  const file = serialize(setup().g)
  for (const version of [undefined, SAVE_VERSION - 1, SAVE_VERSION + 1, String(SAVE_VERSION)]) {
    assert.throws(() => loadSave({ ...file, version }), /存档版本/)
  }
})

test('征兵上限由地块人口决定，逐日动员、自然增长、伤亡及非核心折算', () => {
  const { g, p, s, from } = setup()
  const pop = () => population(s, g.map, 0)
  const before = pop(),
    n = s.cells[from].population
  assert.equal(before.limit, Math.floor(before.total * 0.025))
  send(g, { type: 'law', law: 4 })
  assert.equal(pop().pool, before.pool)
  tick(g, 1)
  assert.ok(s.cells[from].population > n)
  assert.ok(pop().pool > before.pool && pop().pool < pop().limit)
  const limit = pop().limit
  p.dead += 1000
  assert.equal(pop().limit, limit - 1000)
  const c = s.cells.find((c) => c.owner === 1),
    was = pop().limit
  c.owner = 0
  assert.ok(pop().limit - was < c.population * 0.01)
  tick(g, 1)
  assert.ok(c.compliance > 0 && pop().garrison > 0)
})
test('不同模板并行训练、暂停、提前部署、优先级、撤销返还和自动重复', () => {
  const { g, s, p, from } = setup()
  const train = (template, auto) =>
    send(g, { type: 'train', at: from, template, parallel: 2, batches: 2, priority: 1, auto })
  train(1, true)
  train(2, false)
  const [a, b] = p.queue
  const action = (q, action) => send(g, { type: 'queue', id: q.id, action })
  assert.throws(() => action(a, 'deploy'))
  action(a, 'pause')
  action(b, 'priority')
  assert.equal(b.priority, 2)
  tick(g, 4)
  assert.equal(a.recruits[0].men, 0)
  assert.ok(b.recruits[0].progress >= 20)
  action(b, 'deploy')
  assert.equal(s.divisions.at(-1).template, 2)
  assert.ok(s.divisions.at(-1).org < 100)
  action(a, 'pause')
  tick(g, 4)
  const before = p.stock.gun,
    men = population(s, g.map, 0).available
  action(b, 'cancel')
  assert.equal(p.stock.gun, before + 4)
  assert.ok(population(s, g.map, 0).available > men)
  tick(g, 18)
  assert.equal(p.queue.length, 0)
  assert.equal(p.serial, 21)
  assert.deepEqual(loadSave(serialize(g)), g)
})
test('自由混编、单营成师和重复支援连按实际内容计算', () => {
  const { g, p } = setup()
  const mixed = { A: 1, I: 1, C: 1, O: 1, T: 1, E: 2, L: 2, H: 1 }
  for (const counts of [{ A: 1 }, { T: 1 }, mixed]) {
    send(g, { type: 'template', counts, name: '测试 ' + p.templates.length, priority: 1 })
    assert.deepEqual(p.templates.at(-1).counts, counts)
  }
  const d = design(mixed)
  assert.deepEqual(d, design(Object.fromEntries(Object.entries(mixed).reverse())))
  assert.equal(d.count, 5)
  assert.equal(d.support, 5)
  assert.equal(d.people, 6500)
  assert.equal(d.width, 12)
  assert.equal(d.supply, 17)
  assert.equal(d.speed, 4)
  assert.equal(d.casualtyFactor, 0.8)
  assert.deepEqual(d.needs, { rifle: 11, gun: 1, tank: 1 })
  assert.ok(Math.abs(d.defense - 7.25) < 1e-8)
  assert.deepEqual(loadSave(serialize(g)), g)
})
test('未研发装甲车辆时可以设计和排队，缺少坦克时训练无法推进', () => {
  const { g, p, from } = setup()
  send(g, { type: 'template', counts: { T: 1 }, name: '试验编制', priority: 1 })
  send(g, {
    type: 'train',
    template: p.templates.at(-1).id,
    at: from,
    parallel: 1,
    batches: 1,
    priority: 1,
    auto: false,
  })
  tick(g, 4)
  assert.equal(p.queue[0].recruits[0].progress, 0)
  assert.deepEqual(loadSave(serialize(g)), g)
  p.stock.tank = 1
  tick(g, 1)
  assert.ok(p.queue[0].recruits[0].progress > 0)
})
test('数量不变时改名和改优先级不损失经验、组织度或训练进度', () => {
  const { g, s, p, from } = setup()
  send(g, { type: 'train', template: 1, at: from, parallel: 1, batches: 1, priority: 1, auto: false })
  tick(g, 8)
  const before = structuredClone([s.divisions, p.xp, p.queue])
  assert.ok(p.queue[0].recruits[0].progress > 50)
  send(g, { type: 'template', template: 1, counts: { I: 3 }, priority: 2, name: '随意命名' })
  assert.deepEqual([s.divisions, p.xp, p.queue], before)
  assert.deepEqual(p.templates[0].counts, { I: 3 })
  assert.deepEqual(loadSave(serialize(g)), g)
})
test('拒绝无效数量、未知营连、旧字符串和超编存档', () => {
  const { g, p } = setup()
  for (const counts of [
    undefined,
    null,
    [],
    {},
    'III',
    { I: 0 },
    { O: -1 },
    { I: 1.5 },
    { I: '1' },
    { I: true },
    { E: 1 },
    { I: 1, J: 1 },
    { I: 1, E: 6 },
    { I: 20, T: 6 },
    { I: 1, L: 3, E: 3 },
  ]) {
    assert.throws(() => send(g, { type: 'template', name: '新师', counts, priority: 1 }))
  }
  const counts = { I: 25, E: 5 }
  send(g, { type: 'template', name: '满编', counts, priority: 1 })
  counts.I++
  assert.equal(p.templates.at(-1).counts.I, 25)
  assert.deepEqual(loadSave(serialize(g)), g)
  const file = serialize(g)
  file.state.players[0].templates[0].counts = counts
  assert.throws(() => loadSave(file))
})
test('按增减或替换的营连数消耗经验，现役换装和转编', () => {
  const { g, s, p } = setup()
  assert.equal(templateCost({ I: 3, E: 2 }, { I: 2, T: 1, E: 1, H: 1 }), 3)
  assert.equal(templateCost({ I: 3, E: 2 }, { I: 1 }), 6)
  send(g, { type: 'template', template: 1, name: '新步兵师', priority: 2, counts: { I: 4, E: 1 } })
  assert.equal(p.xp, 27)
  const u = s.divisions[0]
  assert.ok(u.men < spec(s, u).people)
  tick(g, 5)
  assert.equal(u.men, spec(s, u).people)
  send(g, { type: 'convert', template: 2, ids: [u.id] })
  assert.equal(u.template, 2)
  assert.throws(() => send(g, { type: 'deleteTemplate', template: 2 }))
  send(g, { type: 'deleteTemplate', template: 3 })
  assert.equal(p.templates.length, 2)
})
test('外交目标、同盟参战、空战、轰炸、停战保护和撤销攻击', () => {
  const { g, s, p } = setup()
  const t = g.map.land.find((r) => r.capital === 1)
  const attack = { type: 'air', mode: 'bomb', to: t.id }
  assert.throws(() => send(g, attack))
  assert.throws(() => send(g, { type: 'declare', target: 1 }))
  send(g, { type: 'found', name: '北境' })
  send(g, { type: 'invite', target: 2 })
  command(g, 2, { type: 'joinAlliance', target: 0 })
  assert.throws(() => send(g, { type: 'justify', target: 2 }))
  send(g, { type: 'justify', target: 1 })
  tick(g, 5)
  send(g, { type: 'declare', target: 1 })
  command(g, 2, { type: 'joinWar', target: 1 })
  send(g, attack)
  tick(g, 1)
  assert.equal(s.cells[t.id].factories, 2)
  command(g, 1, { type: 'air', mode: 'support', to: t.id })
  assert.equal(control(s, t.id, false), null)
  tick(g, 2)
  assert.equal(p.stock.fighter, 3)
  const offer = { type: 'offer', target: 1, claims: [], reparations: 0 }
  assert.throws(() => send(g, { ...offer, reparations: 100 }))
  send(g, offer)
  command(g, 1, { type: 'reject', target: 0 })
  send(g, offer)
  assert.throws(() => send(g, { type: 'accept', target: 1 }))
  command(g, 1, { type: 'accept', target: 0 })
  assert.equal(war(s, 0, 1), null)
  assert.ok(war(s, 2, 1))
  assert.equal(p.air, null)
  assert.throws(() => send(g, { type: 'justify', target: 1 }))
  assert.equal(relation(s, 0, 1).until, s.day + 30)
})
test('海格寻路、运输船与登陆制海权、存档拒绝伪造航线', () => {
  const g = newGame('登陆', 2),
    s = g.state,
    p = s.players[0],
    u = s.divisions[0]
  const t = g.map.land.find((r) => r.home === 1 && r.coast),
    zone = t.waters[0]
  send(g, { type: 'justify', target: 1 })
  tick(g, 5)
  send(g, { type: 'declare', target: 1 })
  const move = { type: 'move', to: t.id, ids: [u.id], landing: true }
  assert.throws(() => send(g, move))
  send(g, { type: 'fleet', zone })
  assert.ok(landingTargets(s, g.map, 0, u.at).includes(t))
  send(g, move)
  assert.equal(p.stock.transport, 3)
  assert.equal(u.sea.at(-1), zone)
  const days = crossingDays(u.sea)
  const clone = loadSave(serialize(g))
  tick(clone, days)
  assert.equal(clone.state.divisions[0].at, t.id)
  const file = serialize(g)
  file.state.divisions[0].sea.push(zone)
  assert.throws(() => loadSave(file))
  command(g, 1, { type: 'fleet', zone })
  tick(g, days)
  assert.equal(u.path.length, 0)
  assert.notEqual(u.at, t.id)
})
test('战宽限制、预备队、持续伤亡、占领与会议赔款', () => {
  const { g, s } = setup()
  const a = g.map.land.find((r) => r.links.some((i) => s.cells[i].owner !== r.home))
  const to = a.links.find((i) => s.cells[i].owner !== a.home)
  const id = a.home,
    target = s.cells[to].owner
  const cmd = (o) => command(g, id, o)
  cmd({ type: 'justify', target })
  tick(g, 5)
  cmd({ type: 'declare', target })
  const units = s.divisions.filter((u) => u.owner === id)
  for (const u of units) u.at = a.id
  const defender = s.divisions.find((u) => u.owner === target)
  defender.at = to
  cmd({ type: 'move', ids: units.map((u) => u.id), to })
  for (let i = 0; i < 48 && !s.battles.length; i++) advance(g)
  const b = s.battles[0],
    info = battleInfo(s, g.map, b)
  assert.ok(info.attack.reserve.length > 0 && info.attack.used <= info.width)
  assert.deepEqual(loadSave(serialize(g)), g)
  tick(g, 5)
  assert.ok(s.players[target].dead > 0)
  assert.equal(s.cells[to].owner, id)
  assert.ok(score(s, g.map, id, target) > 0)
  cmd({ type: 'offer', target, claims: [to], reparations: 0 })
  command(g, target, { type: 'accept', target: id })
  assert.equal(s.cells[to].owner, id)
  assert.equal(war(s, id, target), null)
})
test('拒绝不完整的训练队列、装备、科研、外交和重复番号 ID', () => {
  const { g, from } = setup()
  send(g, { type: 'train', template: 1, at: from, parallel: 1, batches: 1, auto: true, priority: 1 })
  for (const mutate of [
    (s) => delete s.players[0].tech,
    (s) => (s.divisions[0].id = s.divisions[1].id),
    (s) => (s.divisions[0].gear.gun = -1),
    (s) => (s.players[0].lines.rifle = 100),
    (s) => (s.players[0].queue[0].template = 999),
    (s) => (s.players[0].tech = ['armor']),
    (s) => delete s.relations,
    (s) => (s.players[0].air = { mode: 'bomb', target: 99999 }),
  ]) {
    const file = serialize(g)
    mutate(file.state)
    assert.throws(() => loadSave(file))
  }
})

test('两个方向的进攻增加战宽，失去退路的守军覆灭，和平会议实际返还领土并支付赔款', () => {
  const { g, s, p } = setup()
  send(g, { type: 'justify', target: 1 })
  tick(g, 5)
  send(g, { type: 'declare', target: 1 })
  const r = g.map.land.find(
    (r) =>
      r.home === 1 &&
      r.links.length >= 2 &&
      r.links.every((i) => s.cells[i].owner === 1) &&
      !s.divisions.some((u) => r.links.includes(u.at) || u.at === r.id),
  )
  for (const i of r.links) s.cells[i].owner = 0
  const attackers = s.divisions.filter((u) => u.owner === 0).slice(0, 4)
  attackers.forEach((u, i) => (u.at = r.links[i % 2]))
  const foe = s.divisions.find((u) => u.owner === 1)
  foe.at = r.id
  send(g, { type: 'move', to: r.id, ids: attackers.map((u) => u.id) })
  for (const u of attackers) u.eta = 24 * s.day + 1
  advance(g)
  const info = battleInfo(s, g.map, s.battles[0])
  assert.equal(info.directions, 2)
  assert.equal(info.width, [36, 28, 20, 26][r.type] + 10)
  foe.org = 1
  for (let i = 0; i < 6; i++) advance(g)
  assert.ok(!s.divisions.includes(foe))
  assert.equal(war(s, 0, 1).kills[0], 1)
  assert.equal(s.cells[r.id].owner, 0)
  const supply = p.supply
  send(g, { type: 'offer', target: 1, claims: [], reparations: 10 })
  assert.deepEqual(loadSave(serialize(g)), g)
  command(g, 1, { type: 'accept', target: 0 })
  assert.equal(p.supply, supply + 10)
  assert.equal(s.cells[r.id].owner, 1)
  assert.ok(s.divisions.every((u) => s.cells[u.at].owner === u.owner))
  assert.deepEqual(loadSave(serialize(g)), g)
})

test('缺装时高优先级训练优先领取，暂停与取消不会丢失或复制装备和补给', () => {
  const { g, s, p, from } = setup()
  send(g, { type: 'production', lines: empty() })
  p.stock.rifle = 1
  for (const priority of [0, 2])
    send(g, { type: 'train', template: 1, at: from, parallel: 1, batches: 1, auto: false, priority })
  const supply = p.supply
  tick(g, 1)
  assert.deepEqual(
    p.queue.map((q) => q.recruits[0].gear.rifle),
    [0, 1],
  )
  assert.equal(p.queue[0].recruits[0].progress, 0)
  for (const q of [...p.queue]) send(g, { type: 'queue', id: q.id, action: 'cancel' })
  assert.equal(p.stock.rifle, 1)
  assert.equal(p.supply, supply + 14)
  assert.equal(population(s, g.map, 0).training, 0)
})

test('置于停战保护的双方无法继续陆战和空袭，30 天后可重新准备目标', () => {
  const { g, s } = setup()
  const r = g.map.land.find((r) => r.links.some((i) => s.cells[i].owner !== r.home))
  const id = r.home,
    to = r.links.find((i) => s.cells[i].owner !== id),
    target = s.cells[to].owner
  const u = s.divisions.find((u) => u.owner === id)
  u.at = r.id
  const cmd = (o) => command(g, id, o)
  cmd({ type: 'justify', target })
  tick(g, 5)
  cmd({ type: 'declare', target })
  cmd({ type: 'move', to, ids: [u.id] })
  cmd({ type: 'air', mode: 'bomb', to })
  cmd({ type: 'offer', target, claims: [], reparations: 0 })
  command(g, target, { type: 'accept', target: id })
  assert.deepEqual(u.path, [])
  assert.equal(s.players[id].air, null)
  assert.throws(() => cmd({ type: 'move', to, ids: [u.id] }))
  tick(g, 30)
  cmd({ type: 'justify', target })
  assert.equal(s.players[id].goal.target, target)
})
