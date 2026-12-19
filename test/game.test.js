import { test } from 'node:test'
import assert from 'node:assert/strict'
import { generate } from '../engine/map.js'
import { newGame, command, advance } from '../engine/game.js'
import { decide } from '../controllers/strategist.js'
import { stepRoom, createRooms } from '../server/rooms.js'
import { loadSave, SAVE_VERSION } from '../server/saves.js'

test('种子复现地图，每省双向相邻，每个阵营的领土连通', () => {
  for (const n of [2, 3, 5, 7, 12, 32]) {
    const map = generate('远山', n)
    const { land, water, continents } = map
    assert.deepEqual(map, generate('远山', n))
    assert.equal(land.length + water.length, n > 16 ? 2016 : 1320)
    assert.ok(water.length >= (land.length + water.length) * 0.22)
    const ocean = new Set([water[0]])
    for (const tile of ocean) {
      for (const i of tile.links) {
        assert.ok(water[i].links.includes(tile.id))
        ocean.add(water[i])
      }
      for (const i of tile.shores) assert.ok(land[i].waters.includes(tile.id))
    }
    assert.equal(ocean.size, water.length)
    const seen = new Set()
    let masses = 0
    for (const tile of land) {
      if (seen.has(tile)) continue
      masses++
      const group = new Set([tile])
      for (const p of group) {
        assert.equal(p.continent, tile.continent)
        seen.add(p)
        for (const i of p.links) group.add(land[i])
      }
    }
    assert.ok(masses >= 2)
    assert.equal(masses, continents)
    assert.notDeepEqual(land[0], generate('群岛', n).land[0])
    for (const p of land) {
      assert.equal(p.coast, p.waters.length > 0)
      assert.equal(land[p.state].home, p.home)
      assert.ok(p.population > 0 && p.vp > 0)
      for (const j of p.rivers) assert.ok(p.links.includes(j) && land[j].rivers.includes(p.id))
      for (const i of p.waters) assert.ok(water[i].shores.includes(p.id))
      assert.ok(p.name && !p.name.includes('undefined'))
      for (const i of p.links) assert.ok(land[i].links.includes(p.id))
    }
    for (let i = 0; i < n; i++) {
      const capital = land.find((p) => p.capital === i)
      assert.ok(capital.coast)
      const group = new Set([capital])
      for (const p of group) for (const j of p.links) if (land[j].home === i) group.add(land[j])
      assert.equal(group.size, land.filter((p) => p.home === i).length)
    }
  }
  for (const n of [1, 33, 2.1]) assert.throws(() => generate('seed', n))
})

test('32 阵营全 AI 通过公共指令接口完成战役，终局冻结', () => {
  const game = newGame('full', 32)
  const room = { game, seats: Array(32).fill(null), speed: 4, revision: 1 }
  for (let hour = 0; hour < 365 * 24 && game.state.winner === null; hour++) {
    stepRoom(room)
    if (hour % 960 === 0)
      assert.deepEqual(loadSave({ version: SAVE_VERSION, seat: 0, state: game.state }).state, game.state)
  }
  assert.ok(game.state.players.some((p) => p.defeated))
  assert.ok(Number.isInteger(game.state.winner))
  assert.equal(room.speed, 0)
  const previous = structuredClone(game.state)
  advance(game)
  assert.deepEqual(game.state, previous)
})

test('联机断线重入保留席位，主动离开交接房主', () => {
  const { handle, tick } = createRooms()
  const { code } = handle('create', 'a', { count: 32 })
  assert.equal(handle('join', 'b', { code, seat: 16 }).seat, 16)
  assert.equal(handle('join', 'b', { code }).seat, 16)
  assert.throws(() => handle('join', 'c', { code, seat: 16 }))
  handle('speed', 'a', { code, speed: 4 })
  tick(Date.now() + 1000)
  assert.equal(handle('poll', 'b', { code }).state.hour, 1)
  handle('leave', 'a', { code })
  const result = handle('poll', 'b', { code })
  assert.equal(result.host, 'b')
  assert.equal(result.speed, 0)
  assert.equal(result.seats[0], null)
})

test('AI 使用统一指令发起两栖行动，编组、训练、科研和设计模板，存档可续玩', () => {
  const game = newGame('登陆', 2),
    room = { game, seats: [null, null], speed: 2, revision: 1 }
  const { state: s, map } = game
  const before = structuredClone(s)
  decide(game, 0)
  assert.deepEqual(before, s)
  const landed = new Set()
  for (let h = 0; h < 24 * 26; h++) {
    stepRoom(room)
    for (const u of s.divisions) if (u.sea.length) landed.add(u.owner)
    if (h % 120 === 0) assert.deepEqual(loadSave({ version: SAVE_VERSION, state: s, seat: 0 }), game)
  }
  assert.equal(landed.size, 2)
  assert.ok(s.cells.some((c, i) => map.land[i].home !== c.owner))
  assert.ok(
    s.players.every((p) => p.templates.length > 3 && p.armies.length && p.tech.length && p.serial > 15),
  )
  assert.ok(Object.isFrozen(room.observationMap.land[0].links))
  assert.notEqual(room.observationMap, map)
})
test('选中多个独立师，排队行军、停止、跨国越权校验和存档', () => {
  const g = newGame('五月', 7),
    s = g.state,
    from = s.divisions[0].at
  const ids = s.divisions.slice(0, 3).map((u) => u.id)
  const to = g.map.land.find((r) => r.home === 0 && r.id !== from && !r.links.includes(from)).id
  const send = (o) => command(g, 0, o)
  const before = structuredClone(s)
  for (const o of [
    { type: 'move', ids: [ids[0], ids[0]], to },
    { type: 'move', ids: [...ids, s.divisions.at(-1).id], to },
    { type: 'move', ids, to: s.cells.findIndex((c) => c.owner !== 0) },
    { type: 'move', ids, to: 99999 },
    { type: 'factory', from },
    { type: 'toString' },
  ])
    assert.throws(() => send(o))
  assert.deepEqual(s, before)
  send({ type: 'army', ids, name: '东线' })
  assert.ok(s.divisions.slice(0, 3).every((u) => u.army === s.players[0].armies[0].id))
  send({ type: 'move', ids, to })
  assert.ok(s.divisions[0].path.length > 1)
  send({ type: 'move', ids, to: from, append: true })
  send({ type: 'stop', ids: [ids[0]] })
  assert.deepEqual(s.divisions[0].path, [])
  assert.equal(s.divisions[1].path.at(-1), from)
  const restored = loadSave({ version: SAVE_VERSION, state: s, seat: 0 })
  for (let i = 0; i < 120; i++) {
    advance(g)
    advance(restored)
  }
  assert.deepEqual(restored, g)
})
