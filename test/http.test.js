import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { makeServer } from '../server/index.js'

test('真实 HTTP 会话：管理员发放账号，32 人同局，第 33 人被拒，重置后旧会话失效', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'cunkou-test-'))
  const server = await makeServer(dir, 'test-admin-password')
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  t.after(async () => {
    await new Promise((resolve) => server.close(resolve))
    await rm(dir, { recursive: true, force: true })
  })
  const base = 'http://127.0.0.1:' + server.address().port
  function client() {
    let cookie = ''
    return async (action, data = {}, status = 200) => {
      const res = await fetch(base + '/api/' + action, {
        method: 'POST',
        body: JSON.stringify(data),
        headers: { 'Content-Type': 'application/json', cookie },
      })
      const json = await res.json()
      assert.equal(res.status, status, JSON.stringify(json.error))
      if (res.headers.has('set-cookie')) cookie = res.headers.get('set-cookie').split(';')[0]
      return json
    }
  }
  const admin = client()
  await admin('create', {}, 401)
  await admin('login', { name: 'admin', password: 'test-admin-password' })
  const { code } = await admin('create', { count: 32 })
  const clients = [admin],
    issued = []
  for (let i = 1; i <= 32; i++) {
    const c = client()
    const credentials = await admin('issue', { name: '指挥官' + i })
    issued.push(credentials)
    await c('login', credentials)
    const view = await c('join', { code }, i === 32 ? 400 : 200)
    if (i < 32) {
      clients.push(c)
      assert.equal(view.seat, i)
    }
  }
  await admin('issue', { name: '指挥官1' }, 400)
  await clients[1]('issue', { name: '越权' }, 400)
  await clients[1]('speed', { code, speed: 1 }, 400)
  const views = await Promise.all(clients.map((c) => c('poll', { code })))
  assert.equal(views.length, 32)
  for (const [i, v] of views.entries()) {
    assert.ok(v.seats.every(Boolean))
    assert.equal(i, v.seat)
  }
  assert.deepEqual(await admin('poll', { code, revision: views[0].revision }), {})
  const from = views[0].state.cells.findIndex((c) => c.owner === 0)
  await clients[1](
    'order',
    {
      code,
      actor: 0,
      order: { type: 'train', template: 1, at: from, parallel: 1, batches: 1, auto: true, priority: 1 },
    },
    400,
  )
  await admin('order', {
    code,
    order: { type: 'train', template: 1, at: from, parallel: 1, batches: 1, auto: true, priority: 1 },
  })
  const save = await clients[1]('save', { code })
  assert.equal(save.state.players[0].queue.length, 1)
  assert.equal(save.seat, 1)
  assert.ok(!JSON.stringify(save).includes('指挥官'))
  await clients[1]('create', { save: { ...save, version: save.version - 1 } }, 400)
  await clients[1]('create', { save: null }, 400)
  const loaded = await clients[1]('create', { save })
  assert.equal(loaded.seat, 1)
  const { reports, ...live } = save.state
  assert.deepEqual(loaded.state, live)
  assert.deepEqual((await clients[1]('save', { code: loaded.code })).state, save.state)
  assert.deepEqual((await clients[1]('reports', { code: loaded.code })).items, reports)
  await clients[1]('reports', { code: loaded.code, before: -1 }, 400)
  assert.notEqual(loaded.code, code)
  const credential = await admin('reset', { name: '指挥官1' })
  await clients[1]('poll', { code }, 401)
  await clients[1]('login', issued[0], 400)
  await clients[1]('login', credential)
  await clients[1]('password', { password: credential.password, next: 'another-password' })
  await clients[1]('poll', { code }, 401)
  await clients[1]('login', { name: '指挥官1', password: 'another-password' })
  const disk = await readFile(join(dir, 'accounts.json'), 'utf8')
  assert.ok(!disk.includes('another-password') && !disk.includes(issued[1].password))
  assert.equal((await fetch(base + '/data/accounts.json')).status, 404)
})
