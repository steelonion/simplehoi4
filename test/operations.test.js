import { test } from 'node:test'
import assert from 'node:assert/strict'
import { newGame, advance, command } from '../engine/game.js'
import { loadSave, SAVE_VERSION } from '../server/saves.js'
import { createRooms } from '../server/rooms.js'
import { battleInfo } from '../engine/combat.js'
import { war } from '../engine/diplomacy.js'

const save = (g) => ({ version: SAVE_VERSION, state: g.state, seat: 0 })
function run(g, n) {
  for (let i = 0; i < n; i++) advance(g)
}
function campaign() {
  const g = newGame('三面战场', 4),
    s = g.state
  const issue = (id, o) => command(g, id, o)
  for (const [a, b] of [
    [0, 1],
    [2, 0],
    [3, 1],
  ])
    issue(a, { type: 'justify', target: b })
  run(g, 120)
  for (const [a, b] of [
    [0, 1],
    [2, 0],
    [3, 1],
  ])
    issue(a, { type: 'declare', target: b })
  const a = g.map.land.find(
    (p) =>
      p.home === 0 &&
      p.links.length >= 4 &&
      [p.id, ...p.links].every((i) => s.cells[i].owner === 0 && !s.cells[i].factories),
  )
  const b = g.map.land[a.links[0]],
    c = g.map.land[a.links[1]]
  s.cells[b.id].owner = 1
  s.cells[c.id].owner = 2
  const [A, B, C, D] = [0, 1, 2, 3].map((id) => s.divisions.find((u) => u.owner === id))
  A.at = a.id
  B.at = b.id
  C.at = c.id
  const move = (u, to) => {
    issue(u.owner, { type: 'move', ids: [u.id], to })
    u.remaining = 5
  }
  return { g, s, a, b, c, A, B, C, D, issue, move }
}
test('行军逐段领取，不预付追加路线，缺补给每小时只走五分之一，途中补足恢复', () => {
  const { g, s, a, A, issue } = campaign(),
    p = s.players[0]
  const to = a.links[2],
    ids = [A.id]
  p.supply = 0
  const order = { type: 'move', ids, to }
  issue(0, order)
  issue(0, { ...order, append: true, to: a.id })
  const full = A.remaining
  run(g, 5)
  assert.equal(A.remaining, full - 5)
  assert.equal(A.supplied, false)
  p.supply = 5
  advance(g)
  assert.equal(A.remaining, full - 10)
  assert.equal(p.supply, 3)
  issue(0, order)
  assert.equal(A.remaining, full - 10)
  issue(0, { ...order, append: true, to: a.id })
  const restored = loadSave(save(g))
  for (const game of [restored, g]) {
    const u = game.state.divisions.find((u) => u.id === A.id)
    while (u.at === a.id) advance(game)
    assert.equal(u.at, to)
    assert.equal(u.supplied, false)
    const before = game.state.players[0].supply
    advance(game)
    assert.equal(game.state.players[0].supply, before - 2)
  }
  assert.deepEqual(restored, g)
  issue(0, { type: 'stop', ids })
  const before = p.supply
  issue(0, { ...order, to: a.id })
  issue(0, { type: 'stop', ids })
  advance(g)
  assert.equal(p.supply, before)
})
test('进攻途中被第三方攻击，优先回防，原目标不受第二场伤害，师和战斗顺序不影响结果', () => {
  const { g, s, a, b, A, B, C, move } = campaign()
  move(A, b.id)
  run(g, 6)
  const first = s.battles[0].sides.map((v) => v.men)
  assert.ok(first.every((n) => n > 0))
  const old = B.men
  move(C, a.id)
  const other = structuredClone(g)
  other.state.divisions.reverse()
  run(g, 6)
  run(other, 6)
  assert.equal(s.battles.length, 1)
  assert.equal(s.battles[0].actor, 2)
  assert.equal(A.path.length, 0)
  assert.equal(B.men, old)
  assert.ok(s.reports.some((r) => r.result === '回防' && r.sides[0].men === first[0]))
  other.state.divisions.reverse()
  assert.deepEqual(s, other.state)
  assert.deepEqual(loadSave(save(g)), g)
})
test('同时互攻只产生一个战场，撤攻和停战都留存简报', () => {
  const { g, s, a, b, A, B, move, issue } = campaign()
  move(A, b.id)
  move(B, a.id)
  advance(g)
  assert.equal(s.battles.length, 1)
  assert.equal(B.path.length, 0)
  issue(0, { type: 'stop', ids: [A.id] })
  assert.equal(s.reports.at(-1).result, '撤攻')
  move(A, b.id)
  run(g, 6)
  issue(0, { type: 'offer', target: 1, claims: [], reparations: 0 })
  issue(1, { type: 'accept', target: 0 })
  assert.equal(s.reports.at(-1).result, '停战')
  assert.equal(s.battles.length, 0)
  assert.deepEqual(loadSave(save(g)), g)
})
test('多国争抢同一地块不重复结算，包围歼灭时装备损失与缴获入库守恒', () => {
  const { g, s, b, A, B, D, move } = campaign()
  for (const i of b.links) if (s.cells[i].owner === 1) s.cells[i].owner = 0
  D.at = b.links.find((i) => i !== A.at && !s.cells[i].factories)
  s.cells[D.at].owner = 3
  move(A, b.id)
  move(D, b.id)
  B.org = 1
  const before = B.gear.rifle,
    stock = s.players[0].stock.rifle,
    men = B.men
  advance(g)
  assert.equal(s.battles.length, 1)
  assert.equal(battleInfo(s, g.map, s.battles[0]).attack.line.length, 1)
  assert.equal(D.path.length, 0)
  run(g, 5)
  const r = s.reports.at(-1)
  assert.equal(r.result, '攻占')
  assert.equal(r.sides[1].men, men)
  assert.equal(r.sides[1].lost.rifle, before)
  assert.ok(r.sides[0].loot.rifle > 0 && r.sides[0].loot.rifle <= before)
  assert.equal(s.players[0].stock.rifle, stock + r.sides[0].loot.rifle)
  assert.equal(war(s, 0, 1).loss[1], men)
  assert.equal(s.cells[b.id].owner, 0)
  assert.deepEqual(loadSave(save(g)), g)
  const { handle } = createRooms()
  const { code } = handle('create', '甲', { save: save(g) })
  assert.deepEqual(handle('reports', '甲', { code }).items[0], r)
  assert.throws(() => handle('reports', '乙', { code }))
})
test('集团军战线按地块均分，支持重画和撤销，不接受越权、不相邻或敌占的地块', () => {
  const { g, s, a, b, issue } = campaign()
  const units = s.divisions.filter((u) => u.owner === 0).slice(0, 6)
  units.forEach((u) => (u.at = a.id))
  issue(0, { type: 'army', ids: units.map((u) => u.id), name: '北线' })
  const army = units[0].army,
    line = [a.links[2], a.id, a.links[3]]
  const draw = (line, id = 0) => issue(id, { type: 'frontline', line, army })
  for (const bad of [[b.id], [a.id, a.id], [a.id, 999999], [a.id, s.divisions[1].at, a.id]])
    assert.throws(() => draw(bad))
  assert.throws(() => draw(line, 1))
  draw(line)
  for (const i of line) assert.equal(units.filter((u) => (u.path.at(-1) ?? u.at) === i).length, 2)
  assert.deepEqual(loadSave(save(g)), g)
  draw([a.links[3]])
  assert.ok(units.every((u) => u.path.at(-1) === a.links[3]))
  draw([])
  assert.ok(units.every((u) => !u.path.length))
})
test('所有库存和师装备强制使用 0.1 单位，拒绝非法精度和战报', () => {
  const { g, s, A } = campaign()
  A.gear.rifle = 2.9
  s.players[0].stock.escort = 2.4
  assert.deepEqual(loadSave(save(g)), g)
  for (const mutate of [
    (state) => (state.divisions[0].gear.rifle = 2.99),
    (state) => (state.players[0].stock.escort = 0.04),
    (state) => state.reports.push({ to: 1, start: 0, end: 0, result: '伪造', sides: [] }),
  ]) {
    const file = structuredClone(save(g))
    mutate(file.state)
    assert.throws(() => loadSave(file))
  }
})
test('多路进攻时仅遭袭方向回防，其余方向继续进攻', () => {
  const { g, s, a, b, A, C, move } = campaign()
  const E = s.divisions.find((u) => u.owner === 0 && u !== A)
  E.at = b.links.find((i) => i !== a.id && s.cells[i].owner === 0)
  move(A, b.id)
  move(E, b.id)
  advance(g)
  assert.equal(battleInfo(s, g.map, s.battles[0]).directions, 2)
  move(C, a.id)
  run(g, 5)
  assert.equal(s.battles.length, 2)
  assert.equal(A.path.length, 0)
  const info = battleInfo(
    s,
    g.map,
    s.battles.find((v) => v.to === b.id),
  )
  assert.equal(info.directions, 1)
  assert.deepEqual(info.attack.line, [E])
  assert.equal(s.reports.length, 0)
  assert.deepEqual(loadSave(save(g)), g)
})
test('清除战线保留手动行军，布防点失守不会变为进攻', () => {
  const { g, s, a, A, issue } = campaign()
  const to = a.links[2],
    ids = [A.id]
  issue(0, { type: 'army', ids, name: '南线' })
  const draw = (line) => issue(0, { type: 'frontline', army: A.army, line })
  draw([to])
  issue(0, { type: 'move', ids, to })
  draw([])
  assert.deepEqual(A.path, [to])
  draw([to])
  s.cells[to].owner = 1
  advance(g)
  assert.equal(A.path.length, 0)
  assert.equal(A.deployment, false)
  assert.deepEqual(loadSave(save(g)), g)
})
test('海空简报计入整舰整机损失，无整架战斗机掩护的轰炸机仍有战报', () => {
  const { g, s, a, issue } = campaign()
  for (const id of [0, 1]) {
    issue(id, { type: 'air', mode: 'support', to: a.id })
    issue(id, { type: 'fleet', zone: 0 })
  }
  const p = s.players[1]
  p.stock.fighter = 0.4
  const bombers = p.stock.bomber
  run(g, 24)
  const air = s.reports.find((r) => r.result === '空战')
  assert.equal(air.sides.length, 2)
  assert.deepEqual(air.sides[1].lost, { bomber: 1 })
  assert.equal(p.stock.bomber, bombers - 1)
  assert.equal(p.stock.fighter, 0.4)
  const sea = s.reports.find((r) => r.result === '海战')
  assert.deepEqual(
    sea.sides.map((t) => t.lost.escort),
    [1, 1],
  )
  assert.deepEqual(loadSave(save(g)), g)
})
test('简报分页按本国筛选，不受日志上限影响，多次读取不会重复入库', () => {
  const { g, s, b, A, move, issue } = campaign()
  for (let i = 0; i < 32; i++) {
    move(A, b.id)
    advance(g)
    issue(0, { type: 'stop', ids: [A.id] })
  }
  const { handle } = createRooms()
  const { code, state } = handle('create', '甲', { save: save(g) })
  assert.ok(!Object.hasOwn(state, 'reports'))
  assert.equal(s.logs.length, 60)
  const latest = handle('reports', '甲', { code })
  assert.equal(latest.items.length, 20)
  const rest = handle('reports', '甲', { code, before: latest.before })
  assert.equal(rest.before, 0)
  assert.deepEqual([...latest.items, ...rest.items], [...s.reports].reverse())
  handle('join', '丙', { code, seat: 2 })
  assert.deepEqual(handle('reports', '丙', { code }).items, [])
  assert.deepEqual(handle('save', '甲', { code }).state, s)
})
