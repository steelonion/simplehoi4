const interval = [Infinity, 1200, 600, 300, 150, 75]
import { randomBytes } from 'node:crypto'
import { check, command, newGame, advance, RuleError } from '../engine/game.js'
import { decide } from '../controllers/strategist.js'
import { loadSave, SAVE_VERSION } from './saves.js'

// Completed reports are paged separately. Never resend the archive on each hourly tick.
function liveState(s) {
  const { reports, ...state } = s
  return state
}

// Terrain and sea links never change. Reuse one detached, read-only copy per room.
function freezeMap(node) {
  if (node && typeof node === 'object') {
    for (const child of Object.values(node)) freezeMap(child)
    Object.freeze(node)
  }
  return node
}

export function stepRoom(room) {
  const { game, seats } = room
  // Give policies a detached observation. Neither map nor state is shared with
  // the live engine. Every controller goes through command(), including bots.
  let snapshot
  for (const [id, name] of seats.entries())
    if (!name && game.state.hour === 0 && !game.state.players[id].defeated) {
      room.observationMap ??= freezeMap(structuredClone(game.map))
      snapshot ??= { map: room.observationMap, state: structuredClone(liveState(game.state)) }
      for (const order of decide(snapshot, id)) {
        // A prior fleet deployment may have changed control after observation.
        // Reject stale orders exactly as we do for remote clients.
        try {
          command(game, id, order)
        } catch (error) {
          if (!(error instanceof RuleError)) throw error
        }
      }
    }
  advance(game)
  if (game.state.winner !== null) room.speed = 0
  room.revision++
}
export function createRooms() {
  const rooms = new Map()
  function create(host, { save, count = 7, seed }) {
    check(rooms.size < 200, '房间已满')
    const game =
      save === undefined ? newGame(seed || randomBytes(4).toString('hex'), count) : loadSave(save)
    const seats = game.state.players.map(() => null)
    seats[save ? save.seat : 0] = host
    let code
    do {
      code = randomBytes(3).toString('hex').toUpperCase()
    } while (rooms.has(code))
    const room = { code, game, seats, host, speed: 0, revision: 1, seen: Date.now(), next: 0 }
    rooms.set(code, room)
    return view(room, host)
  }
  function view(room, user) {
    const { code, host, seats, speed, revision, game } = room
    const seat = seats.indexOf(user)
    check(seat >= 0, '你未加入该房间')
    if (room.current?.revision !== revision) room.current = { revision, state: liveState(game.state) }
    return { code, host, seats, speed, revision, seat, state: room.current.state }
  }
  function handle(action, user, data) {
    if (action === 'create') return create(user, data)
    const room = rooms.get(data.code)
    check(room, '房间不存在或已关闭')
    const { game, seats } = room
    if (action === 'seats') {
      const available = seats.flatMap((name, id) =>
        !name && game.state.cells.some((c) => c.owner === id) ? [id] : [],
      )
      return { joined: seats.includes(user), available }
    }
    let actor = seats.indexOf(user)
    if (action === 'join' && actor < 0) {
      const available = (i) => !seats[i] && game.state.cells.some((c) => c.owner === i)
      actor = data.seat ?? seats.findIndex((_, i) => available(i))
      check(
        Number.isInteger(actor) && actor >= 0 && actor < seats.length && available(actor),
        '没有可用的阵营席位',
      )
      seats[actor] = user
      room.revision++
    }
    check(actor >= 0, '你未加入该房间')
    room.seen = Date.now()
    switch (action) {
      case 'join':
        break
      case 'poll':
        if (room.revision === data.revision) return {}
        break
      case 'order':
        command(game, actor, data.order)
        room.revision++
        break
      case 'speed':
        check(user === room.host, '仅房主可控制时间')
        check([0, 1, 2, 3, 4, 5].includes(data.speed) && game.state.winner === null, '无法调整速度')
        room.speed = data.speed
        room.next = Date.now() + interval[room.speed]
        room.revision++
        break
      case 'leave':
        seats[actor] = null
        if (user === room.host) {
          room.host = seats.find(Boolean)
          room.speed = 0
          if (!room.host) rooms.delete(room.code)
        }
        room.revision++
        return {}
      case 'reports': {
        const archive = game.state.reports
        const start = data.before ?? archive.length
        check(Number.isSafeInteger(start) && start >= 0 && start <= archive.length, '无效战报页')
        const items = []
        let i = start
        while (i > 0 && items.length < 20) {
          const r = archive[--i]
          if (r.sides.some((v) => v.id === actor)) items.push(r)
        }
        return { items, before: i }
      }
      case 'save':
        return { version: SAVE_VERSION, seat: actor, state: game.state }
      default:
        throw Error('未知操作')
    }
    return view(room, user)
  }
  function tick(now) {
    for (const [code, r] of rooms) {
      if (now - r.seen > 3600000) {
        rooms.delete(code)
        continue
      }
      if (now - r.seen > 15000 && r.speed) {
        r.speed = 0
        r.revision++
      }
      if (!r.speed || now < r.next) continue
      stepRoom(r)
      r.next = now + interval[r.speed]
    }
  }
  return { handle, tick }
}
