import { products, tenth, daily, gearKeys, design, tech, laws, sum } from '/engine/forces.js'
import { equipmentReport, readiness, supplyReport } from '/engine/mobilization.js'
import { costs, stats } from '/engine/game.js'
import { hasPort } from '/engine/theater.js'
import { icon } from './icons.js'

const number = (n) => Number(n.toFixed(1)).toLocaleString('zh-CN')
const signed = (n) => (n > 0 ? '+' : '') + number(n)
const label = (key) => products[key].name
function productionBlock(p, key, coast = true) {
  const item = products[key]
  if (item.requires && !p.tech.includes(item.requires)) return '需研究' + tech[item.requires].name
  if (item.naval && !coast) return '需要海岸'
  if (!p.lines[key]) return '未排产'
  return ''
}

export function kitDetails(p, u, d, paused = false) {
  const strength = readiness(u, d)
  const limits = []
  if (strength < 1 && u.men / d.people === strength) limits.push('兵员')
  const lines = gearKeys
    .filter((k) => d.needs[k] || u.gear[k])
    .map((k) => {
      const need = d.needs[k],
        have = u.gear[k],
        gap = tenth(need - have)
      const limiting = gap > 0 && have / need === strength
      if (limiting) limits.push(label(k))
      const status = gap > 0 ? '缺 ' + number(gap) : gap < 0 ? '待退 ' + number(-gap) : '齐备'
      const reason =
        gap <= 0
          ? ''
          : paused
            ? '已暂停'
            : gap > p.stock[k]
              ? productionBlock(p, k) || '库存不足'
              : '待发放'
      return `<span class="kitRow ${gap > 0 ? 'short' : ''}" data-gear="${k}"><span>${label(k)}</span><b>${number(have)} / ${need}</b><span>${status}${reason ? ' · ' + reason : ''}</span></span>`
    })
    .join('')
  const training =
    u.supply === undefined
      ? ''
      : `<span class="kitRow"><span>训练补给</span><b>${u.supply} / ${d.supply}</b><span>${u.supply < d.supply ? '尚需 ' + (d.supply - u.supply) : '齐备'}</span></span>`
  return `<span class="kit">${lines}${training}${limits.length ? `<span class="short bottleneck">强度受限 · ${limits.join('、')}</span>` : ''}</span>`
}
export function conversionPreview(s, id, ids, target) {
  const p = s.players[id],
    t = p.templates.find((t) => t.id === target)
  if (!t || !s.divisions.some((u) => ids.has(u.id) && u.template !== target)) return ''
  const d = design(t.counts)
  const report = equipmentReport(s, id, { ids, design: d })
  const shortages = report.rows
    .filter((r) => r.balance < 0 && d.needs[r.key])
    .map((r) => label(r.key) + ' ' + number(-r.balance))
  const zero = s.divisions.filter(
    (u) => ids.has(u.id) && u.template !== target && readiness(u, d) === 0,
  ).length
  return (
    (zero ? `<div class="short">转编后 ${zero} 个师强度暂为 0，需等装备发放。</div>` : '') +
    (shortages.length ? `<div class="short">预计全国赤字 · ${shortages.join('、')}</div>` : '')
  )
}

export function logistics(context) {
  return `<div class="stockReport">${stockTable(context)}</div>
    <div class="stockActions"><button data-panel="research">${icon('flask')}科技研究</button><button data-panel="production" class="primary">${icon('factory')}调整生产线</button></div>`
}
export function stockTable({ s, p, id, map }) {
  const report = equipmentReport(s, id),
    { industry } = stats(s, id),
    coast = hasPort(s, map, id)
  const deficits = report.rows.filter((r) => r.balance < 0)
  const supply = supplyReport(p, industry)
  const output = (k) => number((daily(p) * p.lines[k]) / products[k].cost)
  const status = (k) => productionBlock(p, k, coast) || p.lines[k] + ' 厂生产'
  const land = report.rows
    .map((r) => {
      const k = r.key
      return `<tr data-item="${k}"><th>${label(k)}</th><td>${number(r.stock)}</td><td>${number(r.field)}</td><td>${number(r.training)}</td><td class="${r.balance < 0 ? 'short' : 'surplus'}">${signed(r.balance)}</td><td>${number(r.returns)}</td><td>${output(k)}</td><td>${status(k)}</td></tr>`
    })
    .join('')
  const other = Object.keys(products)
    .filter((k) => !gearKeys.includes(k))
    .map(
      (k) =>
        `<div data-item="${k}"><strong>${label(k)}</strong><b>${number(p.stock[k])}</b><small>日产 ${output(k)} · ${status(k)}</small></div>`,
    )
    .join('')
  return `<div class="stockSummary"><div>现役缺装 <b>${report.underEquipped} 师</b></div><div>在训 <b>${report.training} 师</b></div><div class="${deficits.length ? 'short' : 'surplus'}">${deficits.length ? '赤字　' + deficits.map((r) => label(r.key) + ' ' + number(-r.balance)).join(' · ') : '库存可满足当前需求'}</div></div>
    <h3>陆军装备</h3>
    <table><thead><tr><th>装备</th><th>库存</th><th>现役缺装</th><th>在训缺装</th><th>余缺</th><th>待退库</th><th>日产</th><th>生产状态</th></tr></thead><tbody>${land}</tbody></table>
    <p>余缺 = 库存 − 现役缺装 − 在训缺装。负数表示赤字。只计当前批次，${report.paused ? '已暂停的 ' + report.paused + ' 个师和' : ''}后续批次不计入。待退装备实际入库后才计入库存。</p>
    <p>每天零点先生产，再按优先级发放。每师每天最多领取每种编制需求的四分之一，向上取整。日产按当前产线折算，每 0.1 单位入库一次。</p>
    <h3>海空装备</h3><div class="reserveGrid">${other}</div>
    <h3>全国补给</h3><div class="stockSummary"><div>库存 <b>${p.supply}</b></div><div>每日产出 <b>+${supply.income}</b></div><div>${supply.draw < 0 ? '训练退回' : '训练领取'} <b>${Math.abs(supply.draw)}</b></div><div>下个零点预计 <b>${supply.after}</b></div></div>
    <p>补给用于行动、建设和训练。驻军不按日消耗补给。预测按当前工厂和在训队列计算，不含行军、新命令及赔款。</p>`
}

// Keep the hover and keyboard focus targets mounted across multiplayer snapshots.
export function renderResources(root, p, pool, army) {
  const supply = supplyReport(p, army.industry)
  const law = laws[p.law]
  const allocated = sum(p.lines)
  const entries = [
    [
      'reserve',
      'users',
      '预备役',
      number(pool.available),
      [
        ['征兵法案', law.name + ' · ' + law.rate + '%'],
        ['已动员 / 上限', number(pool.pool) + ' / ' + number(pool.limit)],
        ['现役 / 训练 / 驻军', [pool.field, pool.training, pool.garrison].map(number).join(' / ')],
      ],
      '已动员人口扣除现役、训练和驻军后，剩余人员可用于补员和征募。动员在每天零点逐步完成。',
    ],
    [
      'army',
      'army',
      '陆军',
      army.army + ' 师',
      [
        ['现役 / 上限', army.army + ' / 120 师'],
        ['现役兵员', number(pool.field) + ' 人'],
        ['训练队列', p.queue.length + ' / 10'],
      ],
      '强度取兵员和每种必需装备到位率中的最低值。选中部队可查缺装，打开「后勤」可看全国赤字。',
    ],
    [
      'industry',
      'factory',
      '工厂',
      army.industry,
      [
        ['生产中 / 空闲', allocated + ' / ' + (army.industry - allocated)],
        ['每厂日产能', number(daily(p))],
        ['工厂每日提供补给', '+' + army.industry * 2],
      ],
      '在「生产」中分配工厂。工厂即使闲置也提供补给。每座新工厂消耗 ' +
        costs.factory.supply +
        ' 补给，工期 ' +
        costs.factory.days +
        ' 天。',
    ],
    [
      'supply',
      'supply',
      '补给',
      number(p.supply),
      [
        ['每日产出 · 基础 2 + 每厂 2', '+' + supply.income],
        [supply.draw < 0 ? '下个零点训练退回' : '下个零点训练领取', number(Math.abs(supply.draw))],
        ['下个零点预计库存', number(supply.after)],
        ['当前批次尚需补给', number(supply.remaining)],
      ],
      '补给全国共用。每天零点先入库再分配给训练队列，驻军不按日消耗。取消训练会退还已领取的补给。预测不含行军、新命令和赔款。',
      '行军逐段领取，每师每格 2，登陆每师 4。缺补给时仅以 20% 速度前进。其余行动下令时扣除，空军任务 8，舰队巡逻 10，改善关系 10，建厂 ' +
        costs.factory.supply +
        '，筑防 ' +
        costs.fort.supply +
        '。',
    ],
    [
      'xp',
      'star',
      '陆军经验',
      p.xp,
      [
        ['当前 / 上限', p.xp + ' / 500'],
        ['自然增长', '每 5 天 +1'],
        ['战斗结算', '每场每次 +1'],
      ],
      '新建或复制模板消耗 5 点。增减或替换一个作战营消耗 1 点，一个支援连消耗 2 点。改名和调整装备优先级免费。',
    ],
  ]
  if (!root.children.length) {
    root.innerHTML = entries
      .map(
        ([key, sym, title]) =>
          `<div class="resource" data-resource="${key}" tabindex="0" aria-label="${title}" aria-describedby="hint-${key}">${icon(sym)}<small>${title}</small><output></output><div id="hint-${key}" role="tooltip" class="resourceHint"></div></div>`,
      )
      .join('')
  }
  entries.forEach(([, , title, value, rows, ...notes], i) => {
    const el = root.children[i]
    el.querySelector('output').textContent = value
    el.querySelector('.resourceHint').innerHTML =
      `<strong>${title}　${value}</strong>` +
      rows.map(([label, n]) => `<div>${label}<b>${n}</b></div>`).join('') +
      notes.map((text) => `<p>${text}</p>`).join('')
  })
}
