// Five columns of five line battalions, followed by five independent support slots.
// The compact layout is the immutable identity of a cohort, including its empty slots.
export const layout = (line, support = '') => line.padEnd(25, '-') + support.padEnd(5, '-')
export const basic = layout('III')
export const artillery = layout('III--AA')
export const armor = layout('II---TT---A', 'E')
export const presets = {
  [basic]: '步兵师',
  [artillery]: '炮兵师',
  [armor]: '装甲师',
  [layout('IIII', 'E')]: '工兵师',
  [layout('MMM--II', 'RL')]: '山地师',
}
export const battalions = {
  I: { name: '步兵营', short: '步', attack: 1, defense: 1, rifle: 1, width: 2 },
  A: { name: '炮兵营', short: '炮', attack: 1.65, defense: 1.1, gun: 1, width: 3 },
  T: { name: '装甲营', short: '装', attack: 2.2, defense: 1.4, tank: 1, width: 3, requires: 'armor' },
  M: {
    name: '山地营',
    short: '山',
    attack: 1.05,
    defense: 1.15,
    rifle: 2,
    width: 2,
    hint: '山地作战额外战力',
  },
  C: { name: '骑兵营', short: '骑', attack: 1.25, defense: 0.85, rifle: 2, width: 2 },
}
export const companies = {
  E: { name: '工兵连', short: '工', defense: 0.9, rifle: 1, hint: '增强防御' },
  R: { name: '侦察连', short: '侦', attack: 0.6, rifle: 1, hint: '增强进攻' },
  L: { name: '后勤连', short: '勤', rifle: 1, hint: '征募补给减少 25%' },
  H: { name: '医疗连', short: '医', rifle: 2, hint: '征募人力减少 20%' },
  G: { name: '支援炮兵连', short: '援', attack: 0.8, defense: 0.3, gun: 1, hint: '增加攻防，不占宽度' },
}
const roster = { ...battalions, ...companies }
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
export function templateError(key, p) {
  if (typeof key !== 'string' || key.length !== 30 || !/^[-IATMC]{25}[-ERLHG]{5}$/.test(key))
    return '编制槽位无效'
  const line = key.slice(0, 25).replaceAll('-', '')
  const support = key.slice(25).replaceAll('-', '')
  if (line.length < 3 || !/[IMC]/.test(line)) return '至少编入 3 个营，且包含步兵、山地或骑兵'
  if (new Set(support).size !== support.length) return '同一种支援连只能编入一次'
  if (line.includes('T') && !p.tech.includes('armor')) return '需先研究装甲车辆'
  return ''
}
export const validTemplate = (key, p) => !templateError(key, p)
export function design(key) {
  let width = 0,
    attack = 0,
    defense = 0,
    count = 0,
    mountain = 0
  const needs = { rifle: 0, gun: 0, tank: 0 },
    counts = {}
  for (const code of key) {
    if (code === '-') continue
    const unit = roster[code]
    counts[code] = (counts[code] || 0) + 1
    if (unit.width) {
      count++
      width += unit.width
    }
    attack += unit.attack || 0
    defense += unit.defense || 0
    if (code === 'M') mountain += 0.5
    for (const k of Object.keys(needs)) needs[k] += 3 * (unit[k] || 0)
  }
  const support = sum(counts) - count
  const people = Math.ceil((1 + 3 * count + support) * (counts.H ? 0.8 : 1))
  const supply = Math.ceil((width * 5 + support * 3) * (counts.L ? 0.75 : 1))
  const days = 1 + Math.ceil(count / 5)
  const detail = Object.entries(counts)
    .map(([k, n]) => roster[k].short + '×' + n)
    .join(' ')
  return {
    name: presets[key] || '混编师',
    detail,
    attack: attack / 3,
    defense: defense / 3,
    mountain: mountain / 3,
    width,
    count,
    support,
    needs,
    people,
    supply,
    days,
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
export function power(troops, units, stat, mountain = false) {
  let value = troops
  for (const [key, n] of Object.entries(units)) {
    const d = design(key)
    value += n * (d[stat] + (mountain ? d.mountain : 0) - 1)
  }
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
