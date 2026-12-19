import { test } from 'node:test'
import assert from 'node:assert/strict'
import { newGame, advance, command, attackValue, stats, strength } from '../engine/game.js'
import { cohorts, ledger, sum, tech, basic, artillery, armor, layout, design } from '../engine/forces.js'
import { control, landingTargets, crossingDays } from '../engine/theater.js'
import { loadSave, SAVE_VERSION } from '../server/saves.js'
import { stepRoom } from '../server/rooms.js'

const tick = (game, n) => {
  for (let i = 0; i < n; i++) advance(game)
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
  assert.throws(() => send(g, { type: 'template', template: armor }))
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
  send(g, { type: 'template', template: armor })
  assert.equal(s.players[0].template, armor)
})

test('锁定征兵时的模板，消耗装备，混编师独立行军且改变实际战力', () => {
  const { g, p, s, capital, from } = setup()
  const to = capital.links.find((i) => s.cells[i].owner === 0)
  const before = s.cells[to].troops
  send(g, { type: 'template', template: artillery })
  send(g, { type: 'recruit', from })
  assert.equal(p.stock.gun, 3)
  assert.equal(p.stock.rifle, 27)
  const resources = structuredClone(p)
  assert.throws(() => send(g, { type: 'recruit', from: to }))
  assert.deepEqual(p, resources)
  send(g, { type: 'template', template: basic })
  tick(g, 2)
  assert.deepEqual(cohorts(s.cells[from]), { [basic]: 12, [artillery]: 3 })
  assert.throws(() => send(g, { type: 'move', from, to, template: artillery, amount: 4 }))
  send(g, { type: 'move', from, to, template: artillery, amount: 2 })
  assert.equal(attackValue(s, s.orders[0], g.map.land[to]), 4.2)
  assert.deepEqual(cohorts(s.cells[from]), { [basic]: 12, [artillery]: 1 })
  const clone = loadSave(serialize(g))
  tick(g, 3)
  tick(clone, 3)
  assert.deepEqual(g, clone)
  assert.deepEqual(cohorts(s.cells[to]), { [basic]: before, [artillery]: 2 })
  assert.ok(strength(s.cells[to], g.map.land[to], s) > before + 2)
})

test('航空支援、争夺制空、战略轰炸与失去产能', () => {
  const { g, p, s } = setup()
  const t = g.map.land.find((r) => r.capital === 1)
  const c = s.cells[t.id],
    foe = s.players[1]
  const attack = { actor: 0, amount: 5, to: t.id, units: {} }
  send(g, { type: 'air', to: t.id, mode: 'support' })
  assert.equal(attackValue(s, attack, t), 6)
  command(g, 1, { type: 'air', to: t.id, mode: 'support' })
  assert.equal(control(s, t.id, false), null)
  assert.equal(attackValue(s, attack, t), 5)
  tick(g, 2)
  assert.equal(p.stock.fighter, 3)
  assert.equal(foe.stock.fighter, 3)
  command(g, 1, { type: 'air', to: null })
  const industry = stats(s, 1).industry
  command(g, 1, { type: 'production', lines: { ...empty(), rifle: industry } })
  send(g, { type: 'air', to: t.id, mode: 'bomb' })
  tick(g, 1)
  assert.equal(c.factories, 2)
  assert.equal(sum(foe.lines), industry - 1)
  assert.throws(() => send(g, { type: 'air', to: 99999, mode: 'bomb' }))
})

test('登陆受制海权与运输船限制，海战失去优势则折返', () => {
  const g = newGame('登陆', 2),
    { map, state: s } = g,
    p = s.players[0]
  const coasts = map.land.filter((r) => r.coast)
  const a = coasts.find((r) => r.home === 0),
    b = coasts.find((r) => r.home === 1 && !r.links.includes(a.id))
  const from = a.id,
    to = b.id,
    zone = b.waters[0]
  s.cells[from].troops = 15
  s.cells[to].troops = 1
  const move = { type: 'move', from, to, amount: 6, landing: true }
  assert.throws(() => send(g, move))
  send(g, { type: 'fleet', zone })
  assert.ok(landingTargets(s, map, 0, from).some((r) => r.id === to))
  assert.throws(() => send(g, { ...move, amount: 9 }))
  send(g, move)
  assert.equal(p.stock.transport, 1)
  const clone = loadSave(serialize(g))
  const route = s.orders[0].route
  assert.ok(a.waters.includes(route[0]))
  assert.equal(route.at(-1), zone)
  for (let i = 1; i < route.length; i++) assert.ok(map.water[route[i - 1]].links.includes(route[i]))
  const corrupted = serialize(g)
  corrupted.state.orders[0].route.splice(1, 0, route[0])
  assert.throws(() => loadSave(corrupted))
  const days = crossingDays(route)
  assert.equal(days, 4 + Math.floor((route.length - 1) / 6))
  assert.equal(days, s.orders[0].due)
  tick(clone, days)
  assert.equal(clone.state.cells[to].owner, 0)
  command(g, 1, { type: 'fleet', zone })
  tick(g, 4)
  assert.equal(p.stock.escort, 1)
  tick(g, days - 4)
  assert.equal(s.cells[from].troops, 15)
  assert.equal(s.cells[to].owner, 1)
})

test('只接受当前存档格式，拒绝缺失或不匹配的版本号', () => {
  const file = serialize(setup().g)
  for (const version of [undefined, SAVE_VERSION - 1, SAVE_VERSION + 1, String(SAVE_VERSION)]) {
    assert.throws(() => loadSave({ ...file, version }), /存档版本/)
  }
})

test('存档必须包含完整的编制、科技、任务与装备数据', () => {
  const { g, from, capital } = setup()
  send(g, { type: 'recruit', from })
  send(g, { type: 'move', from, to: capital.links[0], amount: 3 })
  assert.deepEqual(loadSave(serialize(g)), g)
  for (const mutate of [
    (s) => delete s.players[0].tech,
    (s) => delete s.cells[from].units,
    (s) => delete s.orders[0].template,
    (s) => delete s.orders[1].units,
    (s) => delete s.orders[1].landing,
    (s) => (s.cells[from].units = { [artillery]: 1000 }),
    (s) => (s.players[0].stock.rifle = -1),
    (s) => (s.players[0].tech = ['armor']),
    (s) => (s.players[0].air = { target: 5000, mode: 'bomb' }),
    (s) => (s.orders[1].units = { [armor]: 1 }),
    (s) => (s.players[0].lines.gun = 200),
  ]) {
    const invalid = serialize(g)
    mutate(invalid.state)
    assert.throws(() => loadSave(invalid))
  }
})

test('32 席混合对局中 AI 使用独立生产、科研、空军与舰队指令，存档可继续推进', () => {
  const game = newGame('远征', 32),
    room = { game, seats: Array(32).fill(null), speed: 1, revision: 1 }
  room.seats[0] = '真人'
  for (let i = 0; i < 12; i++) {
    stepRoom(room)
    assert.deepEqual(loadSave(serialize(game)), game)
  }
  const ai = game.state.players.slice(1)
  assert.ok(ai.some((p) => p.tech.length))
  assert.ok(ai.some((p) => p.air !== null))
  assert.ok(ai.some((p) => p.fleet !== null))
  assert.ok(ai.some((p) => p.stock.gun !== 9))
  assert.ok(ai.some((p) => p.template === artillery))
  assert.deepEqual(game.state.players[0].tech, [])
})

test('编制槽位限制、支援连效果、训练周期与山地作战加成', () => {
  const { g, s, p, from } = setup()
  for (const template of [
    layout('II'),
    layout('AAA'),
    layout('III', 'EE'),
    layout('IIE'),
    layout('III', 'I'),
    layout('I'.repeat(26)),
    layout('IIT'),
  ]) {
    assert.throws(() => send(g, { type: 'template', template }))
  }
  assert.equal(p.template, basic)
  const full = layout('I'.repeat(25), 'ERLHG')
  send(g, { type: 'template', template: full })
  const d = design(full)
  assert.equal(d.count, 25)
  assert.equal(d.support, 5)
  assert.equal(d.width, 50)
  assert.equal(d.days, 6)
  assert.equal(d.people, 65)
  assert.equal(d.supply, 199)
  assert.deepEqual(d.needs, { rifle: 90, gun: 3, tank: 0 })
  assert.throws(() => send(g, { type: 'recruit', from }))
  p.stock.rifle = 90
  send(g, { type: 'recruit', from })
  assert.equal(p.people, 128 - d.people)
  assert.equal(p.supply, 360 - d.supply)
  assert.equal(p.stock.rifle, 0)
  send(g, { type: 'template', template: basic })
  const copy = loadSave(serialize(g))
  tick(copy, 5)
  assert.equal(copy.state.cells[from].troops, 12)
  tick(copy, 1)
  assert.equal(cohorts(copy.state.cells[from])[full], 3)
  const units = { [layout('MMM')]: 3 }
  const order = { amount: 3, actor: 0, to: from, units }
  assert.ok(
    Math.abs(attackValue(s, order, { type: 2 }) - attackValue(s, order, { type: 0 }) - 1.5) < 1e-8,
  )
})
