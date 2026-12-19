import { test } from 'node:test'
import assert from 'node:assert/strict'
import { newGame, command, advance, stats } from '../engine/game.js'
import { design } from '../engine/forces.js'
import { equipmentReport, supplyReport, readiness, spec } from '../engine/mobilization.js'

function setup() {
  const game = newGame('仓库', 3)
  const s = game.state,
    p = s.players[0]
  const at = game.map.land.find((c) => c.capital === 0).id
  const send = (o) => command(game, 0, o)
  const train = (template, n = 1) =>
    send({ type: 'train', at, template, parallel: n, batches: 3, priority: 1, auto: false })
  const next = () => {
    for (let i = 0; i < 24; i++) advance(game)
  }
  return { s, p, send, train, next }
}
test('转换编制前后的赤字一致，缺坦克时强度为零，装备按日补发和退库', () => {
  const { s, p, send, next } = setup()
  const u = s.divisions.find((u) => u.owner === 0 && u.template === 1)
  const counts = { T: 2, I: 1 }
  send({ type: 'template', counts, name: '换装', priority: 1 })
  const before = structuredClone(s)
  const preview = equipmentReport(s, 0, { ids: new Set([u.id]), design: design(counts) })
  assert.deepEqual(s, before)
  send({ type: 'convert', ids: [u.id], template: p.templates.at(-1).id })
  assert.deepEqual(equipmentReport(s, 0), preview)
  assert.equal(preview.underEquipped, 1)
  const row = (k) => equipmentReport(s, 0).rows.find((r) => r.key === k)
  assert.equal(row('rifle').returns, 2)
  assert.equal(row('rifle').balance, p.stock.rifle)
  assert.equal(row('tank').balance, -2)
  assert.equal(readiness(u, spec(s, u)), 0)
  p.stock.tank = 2
  next()
  assert.equal(row('tank').balance, 0)
  assert.equal(row('tank').field, 1)
  assert.equal(row('tank').stock, 1)
  assert.equal(row('rifle').returns, 0)
  assert.equal(readiness(u, spec(s, u)), 0.5)
  next()
  assert.equal(readiness(u, spec(s, u)), 1)
  assert.equal(equipmentReport(s, 0).underEquipped, 0)
})
test('全国余缺按当前批次和实际缺装计算，排除他国、暂停训练和未开训的批次', () => {
  const { s, p, send, train } = setup()
  train(2, 2)
  train(1, 3)
  send({ type: 'queue', id: p.queue[1].id, action: 'pause' })
  s.divisions.find((u) => u.owner === 1).gear.rifle = 0
  const u = s.divisions.find((u) => u.owner === 0 && u.template === 1)
  u.gear.rifle = 2.875
  p.queue[0].recruits[0].gear.rifle = 1
  p.stock.rifle = 4
  const report = equipmentReport(s, 0)
  assert.equal(report.training, 2)
  assert.equal(report.paused, 3)
  assert.deepEqual(report.rows[0], {
    key: 'rifle',
    stock: 4,
    field: 0.125,
    training: 5,
    returns: 0,
    balance: -1.125,
  })
  assert.equal(report.rows[1].training, 4)
  send({ type: 'queue', id: p.queue[0].id, action: 'cancel' })
  assert.equal(equipmentReport(s, 0).rows[0].balance, 4.875)
})
test('补给预测与零点结算一致，计入训练上限、暂停、库存不足和撤销返还', () => {
  const { s, p, send, train, next } = setup()
  const forecast = () => supplyReport(p, stats(s, 0).industry)
  assert.deepEqual(forecast(), { income: 14, draw: 0, remaining: 0, after: 374 })
  train(1, 2)
  train(1, 8)
  const action = (action) => send({ type: 'queue', id: p.queue[1].id, action })
  action('pause')
  assert.deepEqual(forecast(), { income: 14, draw: 6, remaining: 24, after: 368 })
  const check = () => {
    const { after } = forecast()
    next()
    assert.equal(p.supply, after)
  }
  check()
  p.supply = 1
  action('pause')
  assert.equal(forecast().draw, 15)
  check()
  assert.equal(p.supply, 0)
  action('cancel')
  assert.equal(p.supply, 9)
  check()
})
