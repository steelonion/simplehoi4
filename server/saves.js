import { check, costs, newGame } from '../engine/game.js'

const integer = (v, upper, lower = 0) => Number.isInteger(v) && v >= lower && v <= upper
export function loadSave(save) {
  check(save?.version === 1, '不支持此存档版本')
  const { seed, players, cells, day, orders, logs, winner } = save.state
  check(Array.isArray(players) && Array.isArray(cells) && integer(day, 365))
  const game = newGame(seed, players.length)
  const player = (v) => integer(v, players.length - 1)
  check(player(save.seat) && cells.length === game.map.land.length)
  check(winner === null ? day < 365 : player(winner))
  check(
    Array.isArray(orders) &&
      orders.length <= cells.length * 2 &&
      Array.isArray(logs) &&
      logs.length <= 60,
  )
  const occupied = new Set()
  game.state = {
    seed,
    day,
    winner,
    players: players.map(({ people, supply }) => {
      check(integer(people, 1000000) && integer(supply, 10000000))
      return { people, supply }
    }),
    cells: cells.map(({ owner, troops, factories, fort }) => {
      check(player(owner) && integer(troops, 1000000, 1) && integer(factories, 3) && integer(fort, 3))
      return { owner, troops, factories, fort }
    }),
    orders: orders.map(({ actor, from, type, due, to, amount }) => {
      check(player(actor) && integer(from, cells.length - 1) && integer(due, day + 5, day + 1))
      const key = from + ':' + (type === 'move')
      check(!occupied.has(key))
      occupied.add(key)
      if (type === 'move') {
        check(game.map.land[from].links.includes(to) && integer(amount, 1000000, 1))
        return { actor, type, from, to, amount, due }
      }
      check(typeof type === 'string' && Object.hasOwn(costs, type) && actor === cells[from].owner)
      check(type === 'recruit' || cells[from][costs[type].field] < 3)
      return { actor, type, from, due }
    }),
    logs: logs.map(({ day: d, text, who }) => {
      check(
        integer(d, day) &&
          typeof text === 'string' &&
          text.length <= 160 &&
          (who === null || player(who)),
      )
      return { day: d, text, who }
    }),
  }
  return game
}
