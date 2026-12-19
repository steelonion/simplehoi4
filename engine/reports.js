import { clock, log } from './rules.js'
import { tenth } from './forces.js'

export const outcomes = [
  '攻占',
  '守住',
  '撤攻',
  '回防',
  '停战',
  '投降',
  '战役结束',
  '海战',
  '空战',
  '轰炸',
  '失去制海权',
  '争夺中止',
]
export const side = (id) => ({ id, men: 0, lost: {}, loot: {} })
export function addGear(bag, key, n) {
  if (n > 0) bag[key] = tenth((bag[key] || 0) + n)
}
export function record(s, b, result) {
  s.reports.push({ ...b, end: clock(s), result })
}
export function finish(s, b, result) {
  const index = s.battles.indexOf(b)
  if (index < 0) return
  s.battles.splice(index, 1)
  record(s, b, result)
  for (const team of b.sides)
    log(s, '战斗结束 · ' + result + ' · 伤亡 ' + team.men + ' 人，详见战报', team.id)
}
