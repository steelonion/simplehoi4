import { gzipSync } from 'node:zlib'
import http from 'node:http'
import { fileURLToPath } from 'node:url'
import { readFile } from 'node:fs/promises'
import { accounts } from './accounts.js'
import { createRooms } from './rooms.js'
import { check } from '../engine/game.js'

const root = fileURLToPath(new URL('../', import.meta.url))
const types = {
  html: 'text/html; charset=utf-8',
  js: 'text/javascript; charset=utf-8',
  css: 'text/css',
}
export async function makeServer(dir = root + 'data', initial = process.env.ADMIN_PASSWORD) {
  const users = await accounts(dir, initial)
  const rooms = createRooms()
  const attempts = new Map()
  const snapshots = new WeakMap()
  const timer = setInterval(() => rooms.tick(Date.now()), 35)
  timer.unref()
  const server = http.createServer(async (req, res) => {
    res.setHeader('X-Content-Type-Options', 'nosniff')
    res.setHeader(
      'Content-Security-Policy',
      "default-src 'self'; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'",
    )
    res.setHeader('Cache-Control', 'no-store')
    const json = (obj, status = 200) => {
      res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' })
      res.end(JSON.stringify(obj))
    }
    try {
      const path = req.url.split('?')[0]
      if (req.method === 'GET') {
        if (path === '/favicon.ico') return res.writeHead(204).end()
        const file = path === '/' ? '/index.html' : path
        if (
          !/^\/(?:[a-z]+\.(?:js|html|css)|engine\/(?:map|game|forces|theater|rules|mobilization|combat|diplomacy|reports)\.js)$/.test(
            file,
          )
        )
          return json({}, 404)
        const body = await readFile(root + (file.startsWith('/engine/') ? '' : 'public') + file).catch(
          () => null,
        )
        if (!body) return json({}, 404)
        res.writeHead(200, { 'Content-Type': types[file.split('.').pop()] })
        return res.end(body)
      }
      check(
        req.method === 'POST' &&
          path.startsWith('/api/') &&
          req.headers['content-type'] === 'application/json' &&
          req.headers['sec-fetch-site'] !== 'cross-site',
        '请求无效',
      )
      const action = path.slice(5)
      let raw = ''
      req.setEncoding('utf8')
      for await (const chunk of req) {
        raw += chunk
        check(raw.length <= 12000000, '请求内容过大')
      }
      const data = JSON.parse(raw)
      const token = req.headers.cookie?.match(/(?:^|;\s*)ember=([a-f0-9]{64})(?:;|$)/)?.[1]
      const name = users.current(token)
      const cookie = (value) =>
        res.setHeader(
          'Set-Cookie',
          'ember=' +
            value +
            '; HttpOnly; Path=/; SameSite=Strict; Max-Age=' +
            (value ? 86400 : 0) +
            (process.env.SECURE_COOKIE === '1' ? '; Secure' : ''),
        )
      if (action === 'me') return json({ name })
      if (action === 'login') {
        check(typeof data.name === 'string' && data.name.length <= 20, '账号或密码错误')
        const loginKey = req.socket.remoteAddress + '|' + data.name
        const now = Date.now()
        for (const [key, a] of attempts) if (now > a.until) attempts.delete(key)
        const attempt = attempts.get(loginKey) || { count: 0, until: now + 60000 }
        check(attempt.count < 12, '尝试次数过多，请稍后再试')
        attempt.count++
        attempts.set(loginKey, attempt)
        const key = await users.login(data)
        attempt.count--
        cookie(key)
        return json({ name: data.name })
      }
      if (!name) return json({ error: '请先登录' }, 401)
      if (action === 'logout') {
        users.logout(token)
        cookie('')
        return json({})
      }
      if (action === 'password') {
        await users.change(name, data)
        cookie('')
        return json({})
      }
      if (['users', 'issue', 'reset'].includes(action)) {
        check(name === 'admin', '仅管理员可操作')
        return json(action === 'users' ? users.list() : await users.issue(data.name, action === 'reset'))
      }
      const result = rooms.handle(action, name, data)
      // Serialize the shared world once per revision. Seat metadata stays request-specific.
      if (action === 'poll' && result.state) {
        const { state, ...meta } = result
        let cached = snapshots.get(state)
        if (cached?.revision !== meta.revision) {
          cached = { revision: meta.revision, body: JSON.stringify(state) }
          snapshots.set(state, cached)
        }
        const body = JSON.stringify(meta).slice(0, -1) + ',"state":' + cached.body + '}'
        const compressed = /\bgzip\b/.test(req.headers['accept-encoding'] || '')
        if (compressed) res.setHeader('Content-Encoding', 'gzip')
        res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' })
        return res.end(compressed ? gzipSync(body, { level: 1 }) : body)
      }
      return json(result)
    } catch (e) {
      if (e.code || e instanceof TypeError || e instanceof SyntaxError)
        return json({ error: '请求或存档数据无效' }, 400)
      return json({ error: e.message }, 400)
    }
  })
  server.on('close', () => clearInterval(timer))
  return server
}
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const server = await makeServer()
  const port = Number(process.env.PORT || 3000)
  server.listen(port, process.env.HOST || '0.0.0.0', () => console.log('村口雄心已启动，端口 ' + port))
}
