import { check, costs, newGame } from '../engine/game.js'
import {
  basic,
  initialForces,
  validTemplate,
  tech,
  linesAllowed,
  ledger,
  products,
  sum,
} from '../engine/forces.js'
import { hasPort, seas } from '../engine/theater.js'

const integer = (v, upper, lower = 0) => Number.isInteger(v) && v >= lower && v <= upper
const known = (key) => typeof key === 'string' && Object.hasOwn(tech, key)
function readPlayer(data, industry, coast, day, count, legacy) {
  const { people, supply } = data
  check(integer(people, 1000000) && integer(supply, 10000000))
  if (legacy) return { people, supply, ...initialForces(industry) }
  const { lines, template, research, air, fleet } = data
  check(Array.isArray(data.tech) && data.tech.length <= Object.keys(tech).length)
  const done = []
  for (const key of data.tech) {
    check(
      known(key) && !done.includes(key) && (!tech[key].requires || done.includes(tech[key].requires)),
    )
    done.push(key)
  }
  check(validTemplate(template, data) && linesAllowed(data, lines, industry, coast))
  const p = {
    people,
    supply,
    lines: { ...lines },
    template,
    tech: done,
    air: null,
    fleet,
    research: null,
    stock: ledger((k) => {
      check(integer(data.stock[k], 10000000))
      return data.stock[k]
    }),
    progress: ledger((k) => {
      check(integer(data.progress[k], products[k].cost - 1))
      return data.progress[k]
    }),
  }
  if (research !== null) {
    const { key, due } = research
    check(known(key) && !done.includes(key) && integer(due, day + tech[key].days, day + 1))
    check(!tech[key].requires || done.includes(tech[key].requires))
    p.research = { key, due }
  }
  if (air !== null) {
    const { target, mode } = air
    check(
      integer(target, count - 1) &&
        ['bomb', 'support'].includes(mode) &&
        p.stock.bomber + p.stock.fighter > 0,
    )
    p.air = { target, mode }
  }
  check(fleet === null || (coast && integer(fleet, seas.length - 1) && p.stock.escort > 0))
  return p
}
function readUnits(units, total, p, legacy) {
  if (legacy) return {}
  check(units && typeof units === 'object' && !Array.isArray(units))
  for (const [key, n] of Object.entries(units))
    check(key !== basic && validTemplate(key, p) && integer(n, total, 1))
  check(sum(units) <= total)
  return { ...units }
}
export function loadSave(save) {
  check([1, 2].includes(save?.version), '不支持此存档版本')
  const legacy = save.version === 1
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
  const industry = players.map(() => 0)
  for (const { owner, factories } of cells) {
    check(player(owner) && integer(factories, 3))
    industry[owner] += factories
  }
  const countries = players.map((data, id) =>
    readPlayer(data, industry[id], hasPort({ cells }, game.map, id), day, cells.length, legacy),
  )
  game.state = {
    seed,
    day,
    winner,
    players: countries,
    cells: cells.map(({ owner, troops, factories, fort, units }) => {
      check(integer(troops, 1000000, 1) && integer(fort, 3))
      return {
        owner,
        troops,
        factories,
        fort,
        units: readUnits(units, troops, countries[owner], legacy),
      }
    }),
    orders: orders.map(({ actor, from, type, due, to, amount, template, units, landing }) => {
      check(player(actor) && integer(from, cells.length - 1) && integer(due, day + 5, day + 1))
      const key = from + ':' + (type === 'move')
      check(!occupied.has(key))
      occupied.add(key)
      if (type === 'move') {
        if (legacy) landing = false
        check(
          typeof landing === 'boolean' && integer(amount, 1000000, 1) && integer(to, cells.length - 1),
        )
        check(
          landing
            ? from !== to && game.map.land[from].coast && game.map.land[to].coast
            : game.map.land[from].links.includes(to),
        )
        return {
          actor,
          type,
          from,
          to,
          amount,
          due,
          landing,
          units: readUnits(units, amount, countries[actor], legacy),
        }
      }
      check(typeof type === 'string' && Object.hasOwn(costs, type) && actor === cells[from].owner)
      if (type === 'recruit') {
        if (legacy) template = basic
        check(validTemplate(template, countries[actor]))
        return { actor, type, from, due, template }
      }
      check(cells[from][costs[type].field] < 3)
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
