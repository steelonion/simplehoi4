import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto'
import { promisify } from 'node:util'
import { mkdirSync, existsSync, readFileSync, writeFileSync, renameSync } from 'node:fs'
import { join } from 'node:path'
import { check } from '../engine/game.js'

const derive = promisify(scrypt)
const generate = () => randomBytes(12).toString('base64url')
async function credential(name, password) {
  const salt = generate()
  const hash = (await derive(password, salt, 64)).toString('hex')
  return { name, salt, hash }
}
export async function accounts(dir, initial) {
  const file = join(dir, 'accounts.json')
  mkdirSync(dir, { recursive: true, mode: 0o700 })
  const users = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : []
  const sessions = new Map()
  function put(record) {
    const next = users.filter((u) => u.name !== record.name).concat(record)
    writeFileSync(file + '.tmp', JSON.stringify(next), { mode: 0o600 })
    renameSync(file + '.tmp', file)
    users.splice(0, users.length, ...next)
  }
  if (!users.length) {
    const password = initial || generate()
    check(password.length >= 8 && password.length <= 128, '管理员密码需要 8 至 128 位')
    put(await credential('admin', password))
    if (!initial) console.log('首次启动，请妥善保管并登录后修改管理员密码。\nadmin  ' + password)
  }
  const find = (name) => users.find((u) => u.name === name)
  const valid = async (u, pw) => {
    check(typeof pw === 'string' && pw.length <= 128, '账号或密码错误')
    const test = await derive(pw, u?.salt || 'unknown', 64)
    check(u && find(u.name) === u && timingSafeEqual(test, Buffer.from(u.hash, 'hex')), '账号或密码错误')
  }
  const expire = (name) => {
    for (const [key, s] of sessions) if (s.name === name) sessions.delete(key)
  }
  return {
    current(token) {
      const s = sessions.get(token)
      return s?.until > Date.now() ? s.name : null
    },
    logout(token) {
      sessions.delete(token)
    },
    async login({ name, password }) {
      await valid(find(name), password)
      const token = randomBytes(32).toString('hex')
      for (const [key, s] of sessions) if (s.until <= Date.now()) sessions.delete(key)
      sessions.set(token, { name, until: Date.now() + 86400000 })
      return token
    },
    async change(name, { password, next }) {
      const user = find(name)
      await valid(user, password)
      check(typeof next === 'string' && next.length >= 8 && next.length <= 128, '新密码需要 8 至 128 位')
      const record = await credential(name, next)
      check(user === find(name), '账号已更新，请重新登录')
      put(record)
      expire(name)
    },
    list() {
      return users.map((u) => u.name).sort()
    },
    async issue(name, reset) {
      check(
        typeof name === 'string' && /^[\p{L}\p{N}_-]{2,20}$/u.test(name) && name !== 'admin',
        '用户名需为 2 至 20 个中英文字符、数字、下划线或短横线，且不能为 admin',
      )
      const user = find(name)
      check(!!user === reset, reset ? '用户不存在' : '用户名已存在')
      const password = generate(),
        record = await credential(name, password)
      check(user === find(name), '账号已更新，请刷新')
      put(record)
      expire(name)
      return { name, password }
    },
  }
}
