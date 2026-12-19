import { test } from 'node:test'
import assert from 'node:assert/strict'
import { generate } from '../engine/map.js'
import { newGame, command, advance, strength } from '../engine/game.js'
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

test('玩家与策略控制器都不能越权、透支或跨省跳跃，拒绝的指令无副作用', () => {
  const game = newGame('steel', 7)
  const p = game.map.land.find((p) => p.capital === 0)
  const from = p.id,
    to = p.links[0]
  const original = structuredClone(game)
  decide(game, 0)
  assert.deepEqual(original, game)
  assert.throws(() => command(game, 1, { type: 'recruit', from, actor: 0 }))
  for (const order of [
    { type: 'move', from, to: from, amount: 1 },
    { type: 'move', from, to, amount: 12 },
    { type: 'move', from, to, amount: -2 },
    { type: 'factory', from },
    { type: 'toString', from },
  ]) {
    assert.throws(() => command(game, 0, order))
  }
  assert.deepEqual(original, game)
  command(game, 0, { type: 'recruit', from })
  assert.throws(() => command(game, 0, { type: 'recruit', from }))
  assert.equal(game.state.players[0].people, 118)
  assert.equal(game.state.players[0].supply, 330)
  advance(game)
  advance(game)
  assert.equal(game.state.cells[from].troops, 15)
  game.state.players[0].supply = 0
  assert.throws(() => command(game, 0, { type: 'fort', from }))
})

test('行军、攻占、取消敌方生产、文件恢复与确定性推进', () => {
  const game = newGame('attack', 7)
  const p = game.map.land.find((p) => p.links.some((i) => game.state.cells[i].owner !== p.home))
  const to = p.links.find((i) => game.state.cells[i].owner !== p.home)
  const cell = game.state.cells[to]
  cell.factories = 0
  command(game, cell.owner, { type: 'factory', from: to })
  const amount = Math.floor(strength(cell, game.map.land[to], game.state)) + 1
  game.state.cells[p.id].troops = amount + 1
  command(game, p.home, { type: 'move', from: p.id, to, amount })
  const file = JSON.parse(JSON.stringify({ version: SAVE_VERSION, state: game.state, seat: p.home }))
  const restored = loadSave(file)
  assert.deepEqual(game, restored)
  for (let i = 0; i < 6; i++) {
    advance(game)
    advance(restored)
  }
  assert.deepEqual(game, restored)
  assert.equal(cell.owner, p.home)
  assert.equal(cell.factories, 0)
  file.state.orders[1].to = p.id
  assert.throws(() => loadSave(file))
})

test('32 阵营全 AI 通过公共指令接口完成战役，终局冻结', () => {
  const game = newGame('full', 32)
  const room = { game, seats: Array(32).fill(null), speed: 4, revision: 1 }
  for (let day = 0; day < 365 && game.state.winner === null; day++) stepRoom(room)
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
  assert.equal(handle('poll', 'b', { code }).state.day, 1)
  handle('leave', 'a', { code })
  const result = handle('poll', 'b', { code })
  assert.equal(result.host, 'b')
  assert.equal(result.speed, 0)
  assert.equal(result.seats[0], null)
})

test('两方没有陆地边界时，双方 AI 都能组织跨海登陆', () => {
  const game = newGame('登陆', 2),
    room = { game, seats: [null, null], speed: 1, revision: 1 }
  const { map, state } = game
  assert.ok(map.land.every((p) => p.links.every((i) => map.land[i].home === p.home)))
  const actors = new Set()
  for (let day = 0; day < 12; day++) {
    stepRoom(room)
    for (const order of state.orders)
      if (order.landing) {
        actors.add(order.actor)
        assert.notEqual(map.land[order.from].continent, map.land[order.to].continent)
      }
  }
  assert.equal(actors.size, 2)
  assert.ok(state.cells.some((c, i) => map.land[i].home !== c.owner))
})
