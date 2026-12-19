export class RuleError extends Error {}
export function check(valid, msg = '存档格式无效') {
  if (!valid) throw new RuleError(msg)
}
export function log(s, text, who = null) {
  s.logs.unshift({ day: s.day, text, who })
  if (s.logs.length > 60) s.logs.pop()
}
export const integer = (n, min, max) => Number.isSafeInteger(n) && n >= min && n <= max
export const titleOk = (v) =>
  typeof v === 'string' && v.trim() === v && /^[\p{L}\p{N} ·_-]{1,20}$/u.test(v)
export const clock = (s) => s.day * 24 + s.hour
export function halt(u) {
  u.path = []
  u.sea = []
  u.remaining = 0
  u.supplied = false
  u.deployment = false
}
export function selectedUnits(s, id, ids) {
  check(Array.isArray(ids) && ids.length > 0 && ids.length <= 120, '请选择 1 至 120 个师')
  const set = new Set(ids),
    units = s.divisions.filter((u) => u.owner === id && set.has(u.id))
  check(units.length === ids.length, '所选部队已变更或无权指挥')
  return units
}
