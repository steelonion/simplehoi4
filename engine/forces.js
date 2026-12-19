// A four-digit template encodes infantry, artillery, armor and an engineer company.
// Only non-standard cohorts are stored. The remainder of a garrison is line infantry.
export const basic = '3000'
export const presets = { 3000: '步兵师', 3200: '炮兵师', 2121: '装甲师', 4001: '工兵师' }
export const products = {
  rifle: { name: '步兵装备', cost: 2 },
  gun: { name: '火炮', cost: 5 },
  tank: { name: '坦克', cost: 10, requires: 'armor' },
  fighter: { name: '战斗机', cost: 14 },
  bomber: { name: '轰炸机', cost: 20 },
  escort: { name: '护航舰', cost: 24, naval: true },
  transport: { name: '运输船', cost: 10, naval: true },
}
export const tech = {
  tools: { name: '精密机床', days: 6, effect: '每厂日产能从 4 提升至 5' },
  armor: { name: '装甲车辆', days: 9, requires: 'tools', effect: '解锁坦克生产与装甲营' },
  drill: { name: '步兵操典', days: 5, effect: '陆军防御 +10%' },
  assault: { name: '协同突击', days: 10, requires: 'drill', effect: '陆军进攻 +15%' },
  radar: { name: '机载雷达', days: 7, effect: '制空战力 +50%' },
  dive: { name: '俯冲轰炸', days: 9, requires: 'radar', effect: '空中支援上限从 30% 提至 50%' },
  sonar: { name: '舰载声呐', days: 7, effect: '制海战力 +50%' },
  landing: { name: '两栖作战', days: 8, requires: 'sonar', effect: '取消登陆进攻的 25% 惩罚' },
}
export const ledger = (fn) => Object.fromEntries(Object.keys(products).map((k) => [k, fn(k)]))
export function initialForces(industry) {
  return {
    stock: { rifle: 36, gun: 9, tank: 0, fighter: 4, bomber: 2, escort: 3, transport: 4 },
    lines: {
      ...ledger(() => 0),
      rifle: Math.min(2, industry),
      gun: Math.min(1, Math.max(0, industry - 2)),
    },
    progress: ledger(() => 0),
    template: basic,
    tech: [],
    research: null,
    air: null,
    fleet: null,
  }
}
export const sum = (obj) => Object.values(obj).reduce((a, b) => a + b, 0)
export function validTemplate(key, p) {
  if (typeof key !== 'string' || !/^([1-6])([0-3])([0-3])([01])$/.test(key)) return false
  const [inf, gun, tank] = [...key].map(Number)
  return inf + gun + tank >= 3 && inf + gun + tank <= 6 && (!tank || p.tech.includes('armor'))
}
export function design(key) {
  const [inf, gun, tank, engineer] = [...key].map(Number)
  return {
    name: presets[key] || '混编师',
    detail: inf + ' 步 · ' + gun + ' 炮 · ' + tank + ' 装' + (engineer ? ' · 工兵连' : ''),
    attack: (inf + 1.65 * gun + 2.2 * tank) / 3,
    defense: (inf + 1.1 * gun + 1.4 * tank + 0.9 * engineer) / 3,
    needs: { rifle: 3 * (inf + engineer), gun: 3 * gun, tank: 3 * tank },
  }
}
export const equipped = (p, key) => Object.entries(design(key).needs).every(([k, v]) => p.stock[k] >= v)
export function cohorts(c) {
  const units = { ...c.units }
  const regular = c.troops - sum(units)
  if (regular) units[basic] = regular
  return units
}
export function merge(c, amount, units) {
  c.troops += amount
  for (const [key, n] of Object.entries(units)) {
    if (key === basic) continue
    c.units[key] = (c.units[key] || 0) + n
    if (!c.units[key]) delete c.units[key]
  }
}
// A selected cohort can be moved alone. Automatic dispatch prioritizes attack.
export function detach(c, amount, template) {
  const units = {}
  const types = Object.keys(c.units).sort(
    (a, b) => design(b).attack - design(a).attack || a.localeCompare(b),
  )
  for (const key of template ? [template] : types) {
    if (!amount || key === basic) break
    const take = Math.min(c.units[key] || 0, amount)
    if (take) units[key] = take
    amount -= take
  }
  return units
}
export function subtract(c, amount, units) {
  merge(c, -amount, Object.fromEntries(Object.entries(units).map(([k, v]) => [k, -v])))
}
export function power(troops, units, stat) {
  let value = troops
  for (const [key, n] of Object.entries(units)) value += n * (design(key)[stat] - 1)
  return value
}
export const daily = (p) => (p.tech.includes('tools') ? 5 : 4)
export function produce(p) {
  for (const [key, { cost }] of Object.entries(products)) {
    const available = p.progress[key] + p.lines[key] * daily(p)
    p.stock[key] += Math.floor(available / cost)
    p.progress[key] = available % cost
  }
}
export function linesAllowed(p, lines, industry, coast) {
  return (
    lines &&
    typeof lines === 'object' &&
    !Array.isArray(lines) &&
    Object.keys(lines).length === Object.keys(products).length &&
    Object.entries(products).every(
      ([k, item]) =>
        Number.isInteger(lines[k]) &&
        lines[k] >= 0 &&
        (!lines[k] || ((!item.requires || p.tech.includes(item.requires)) && (!item.naval || coast))),
    ) &&
    sum(lines) <= industry
  )
}
export function resizeIndustry(p, industry, coast) {
  for (const [key, item] of Object.entries(products)) {
    p.lines[key] = item.naval && !coast ? 0 : Math.min(industry, p.lines[key])
    industry -= p.lines[key]
  }
  if (!coast) p.fleet = null
}
