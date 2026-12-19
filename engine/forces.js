// Five columns of five line battalions, followed by five independent support slots.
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
  O: { name: '摩托化营', short: '摩', attack: 1.35, defense: 1.1, rifle: 2, speed: 12, width: 2 },
  K: {
    name: '机械化营',
    short: '机',
    attack: 1.6,
    defense: 1.6,
    rifle: 1,
    tank: 1,
    armor: 24,
    speed: 9,
    width: 2,
    requires: 'armor',
  },
  Z: {
    name: '重装甲营',
    short: '重',
    attack: 2.6,
    defense: 1.7,
    hard: 4,
    tank: 3,
    armor: 100,
    pierce: 72,
    speed: 5,
    width: 3,
    requires: 'armor',
  },
  B: {
    name: '反坦克营',
    short: '反',
    attack: 0.65,
    defense: 1.1,
    hard: 3.6,
    gun: 2,
    pierce: 90,
    width: 1,
  },
  X: {
    name: '防空营',
    short: '空',
    attack: 0.8,
    defense: 1.3,
    hard: 1.4,
    gun: 1,
    pierce: 30,
    width: 1,
    hint: '削弱敌方空中支援',
  },
  I: { name: '步兵营', short: '步', attack: 1, defense: 1, rifle: 1, width: 2 },
  A: { name: '炮兵营', short: '炮', attack: 1.65, defense: 1.1, gun: 1, width: 3 },
  T: {
    armor: 60,
    hard: 2.6,
    pierce: 48,
    speed: 8,
    name: '装甲营',
    short: '装',
    attack: 2.2,
    defense: 1.4,
    tank: 1,
    width: 3,
    requires: 'armor',
  },
  M: {
    name: '山地营',
    short: '山',
    attack: 1.05,
    defense: 1.15,
    rifle: 2,
    width: 2,
    hint: '山地作战额外战力',
  },
  C: { speed: 6, name: '骑兵营', short: '骑', attack: 1.25, defense: 0.85, rifle: 2, width: 2 },
}
export const companies = {
  S: { name: '通信连', short: '通', rifle: 1, hint: '优先进入战斗' },
  F: { name: '维修连', short: '修', rifle: 1, hint: '降低装备损失' },
  V: { name: '防空连', short: '防', gun: 1, hard: 0.6, hint: '削弱敌方空中支援' },
  W: { name: '反坦克连', short: '穿', gun: 1, hard: 2, pierce: 65, hint: '提高穿甲' },
  E: { name: '工兵连', short: '工', defense: 0.9, rifle: 1, hint: '增强防御' },
  R: { name: '侦察连', short: '侦', attack: 0.6, rifle: 1, hint: '增强进攻' },
  L: { name: '后勤连', short: '勤', rifle: 1, hint: '征募补给减少 25%' },
  H: { name: '医疗连', short: '医', rifle: 2, hint: '阵亡减少 20%' },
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
    templates: [
      { id: 1, name: '步兵师', key: basic, priority: 1 },
      { id: 2, name: '炮兵师', key: artillery, priority: 1 },
      { id: 3, name: '山地师', key: layout('MMM--II', 'RL'), priority: 1 },
    ],
    xp: 30,
    law: 2,
    mobilized: 0,
    dead: 0,
    queue: [],
    armies: [],
    serial: 0,
    defeated: false,
    alliance: null,
    invite: null,
    goal: null,
    tech: [],
    research: null,
    air: null,
    fleet: null,
  }
}
export const sum = (obj) => Object.values(obj).reduce((a, b) => a + b, 0)
export const laws = [
  '非军事化国家',
  '志愿兵役制',
  '有限征兵',
  '广泛征兵',
  '按需服役',
  '所有成人服役',
  '榨干他们',
].map((name, i) => ({
  name,
  rate: [1, 1.5, 2.5, 5, 10, 20, 25][i],
  penalty: [0, 0, 0, 5, 15, 25, 40][i],
}))
export function family(code) {
  return 'TZ'.includes(code) ? '装甲' : 'COK'.includes(code) ? '机动' : '步兵'
}
export function templateError(key, p) {
  if (typeof key !== 'string' || !/^[-IATMCOKZBX]{25}[-ERLHGSFVW]{5}$/.test(key)) return '编制槽位无效'
  const line = key.slice(0, 25).replaceAll('-', ''),
    support = key.slice(25).replaceAll('-', '')
  if (line.length < 3 || !/[IMCOK]/.test(line)) return '至少 3 个营，含步兵、山地或机动营'
  for (let i = 0; i < 25; i += 5)
    if (new Set([...key.slice(i, i + 5)].filter((c) => c !== '-').map(family)).size > 1)
      return '每列只能编入同类营（步兵、机动或装甲）'
  if (new Set(support).size !== support.length) return '同一种支援连只能编入一次'
  if (/[TZK]/.test(line) && !p.tech.includes('armor')) return '需先研究装甲车辆'
  return ''
}
export const validTemplate = (key, p) => !templateError(key, p)
export const gearKeys = ['rifle', 'gun', 'tank']
const cache = new Map()
export function design(key) {
  if (cache.has(key)) return cache.get(key)
  let width = 0,
    attack = 0,
    defense = 0,
    count = 0,
    mountain = 0,
    hard = 0,
    armor = 0,
    pierce = 0,
    speed = 12,
    org = 0,
    breakthrough = 0,
    hp = 0
  const needs = { rifle: 0, gun: 0, tank: 0 },
    counts = {}
  for (const code of key) {
    if (code === '-') continue
    const d = roster[code]
    counts[code] = (counts[code] || 0) + 1
    if (d.width) {
      width += d.width
      count++
      speed = Math.min(speed, d.speed || 4)
      org += d.armor ? 34 : d.gun ? 28 : 62
      hp += d.gun ? 14 : 25
    }
    armor += d.armor || 0
    pierce = Math.max(pierce, d.pierce || 0)
    attack += d.attack || 0
    defense += d.defense || 0
    breakthrough += d.armor ? 2.4 : (d.attack || 0) * 0.45
    hard += d.hard || 0.18 * (d.attack || 0)
    if (code === 'M') mountain += 0.5
    for (const k of gearKeys) needs[k] += d[k] || 0
  }
  const support = sum(counts) - count
  const people = 1000 * count + 300 * support
  const supply = Math.ceil((width * 2 + support) * (counts.L ? 0.75 : 1))
  const days = 4 + count * 2
  const detail = Object.entries(counts)
    .map(([k, n]) => roster[k].short + '×' + n)
    .join(' ')
  const result = Object.freeze({
    detail,
    attack,
    defense,
    mountain,
    width,
    count,
    support,
    needs: Object.freeze(needs),
    people,
    supply,
    days,
    hard,
    armor: Math.round(armor / Math.max(1, count)),
    pierce,
    speed,
    org: Math.round(org / Math.max(1, count)),
    breakthrough,
    hp,
    medical: !!counts.H,
    maintenance: !!counts.F,
    signals: !!counts.S,
    aa: !!(counts.X || counts.V),
  })
  if (cache.size > 512) cache.clear()
  cache.set(key, result)
  return result
}
export const daily = (p) => ((p.tech.includes('tools') ? 5 : 4) * (100 - laws[p.law].penalty)) / 100
export function produce(p) {
  for (const [key, { cost }] of Object.entries(products)) {
    const available = Math.round(100 * (p.progress[key] + p.lines[key] * daily(p)))
    p.stock[key] += Math.floor(available / (cost * 100))
    p.progress[key] = (available % (cost * 100)) / 100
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
