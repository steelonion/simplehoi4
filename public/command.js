import { logistics, stockTable } from './logistics.js'
import { stats } from '/engine/game.js'
import { nations } from '/engine/map.js'
import { designer, editDivision } from './designer.js'
import { tech, ledger, products, daily, sum } from '/engine/forces.js'
import { control, hasPort, landingTargets, presence } from '/engine/theater.js'
import { icon } from './icons.js'

const tabs = {
  production: ['factory', '生产', '军工生产'],
  logistics: ['supply', '后勤', '全国库存与装备赤字'],
  template: ['army', '编制', '师编制设计'],
  research: ['flask', '科技', '科技研究'],
  air: ['air', '空军', '空军指挥'],
  fleet: ['anchor', '海军', '海军指挥'],
}
export const toolbar = (active) =>
  Object.entries(tabs)
    .map(
      ([key, [symbol, label]]) =>
        `<button data-panel="${key}" class="flat ${active === key ? 'active' : ''}">${icon(symbol)}${label}</button>`,
    )
    .join('')
const lock = (v) => (v ? 'disabled' : '')
const row = (name, value) => `<div class="row">${name}<span>${value}</span></div>`
const controlName = (s, t, naval) => nations[control(s, t, naval)] || '无优势方'
const counter = (key, label, value, min, max, blocked = false) => `<div class="stepper">
  <button type="button" aria-label="减少${label}" data-step="-1" ${lock(blocked)}>${icon('minus')}</button>
  <input type="number" name="${key}" aria-label="${label}" value="${value}" min="${min}" max="${max}" ${lock(blocked)} required>
  <button type="button" aria-label="增加${label}" data-step="1" ${lock(blocked)}>${icon('plus')}</button>
</div>`
function production({ p, s, id, map }) {
  const { industry } = stats(s, id)
  const coast = hasPort(s, map, id)
  return `<form id="plan"><div class="brief"><span>可用工厂　<b id="spare"></b> / ${industry}</span><span>每厂每日 ${daily(p)} 产能</span></div>
   <div class="line head"><span>生产线</span><span>库存</span><span>进度</span><span>工厂分配</span></div>
   ${Object.entries(products)
     .map(([key, item]) => {
       const blocked = (item.requires && !p.tech.includes(item.requires)) || (item.naval && !coast)
       return `<div class="line"><span>${item.name}${blocked ? '<small>' + (item.naval ? '需要海岸' : '需要装甲车辆') + '</small>' : ''}</span>
      <strong data-stock="${key}">${Number(p.stock[key].toFixed(2))}</strong><small data-progress="${key}">${p.progress[key]} / ${item.cost / 10}</small>
      ${counter(key, item.name, p.lines[key], 0, industry, blocked)}</div>`
     })
     .join('')}
   <p>进度按 0.1 单位计算，剩余产能保留。海空任务按完整架、艘出动。沿海阵营可将工厂分配给造船线。</p>
   <button class="primary">应用生产计划</button></form>`
}
function research({ p, s }) {
  const current = p.research
  return `<div class="brief">${current ? tech[current.key].name + ' · 还需 ' + (current.due - s.day) + ' 天' : '研究槽空闲　·　选择一项科技开始研究'}</div>
   ${['工业与装备', '陆军学说', '航空技术', '海军技术']
     .map(
       (branch, i) => `<h3>${branch}</h3>
   <div class="branches">${Object.entries(tech)
     .slice(i * 2, i * 2 + 2)
     .map(([k, item]) => {
       const studied = p.tech.includes(k),
         missing = item.requires && !p.tech.includes(item.requires)
       const status = studied
         ? '已完成'
         : current?.key === k
           ? '研究中'
           : missing
             ? '需 ' + tech[item.requires].name
             : item.days + ' 天'
       return `<button class="${studied ? 'studied' : current?.key === k ? 'active' : ''}" data-project="${k}" ${lock(current || studied || missing)}>
       <span>${item.name}<small>${status}</small></span><small>${item.effect}</small></button>`
     })
     .join('')}</div>`,
     )
     .join('')}`
}
function air({ p, s, id, map, selected, water }) {
  const target = map.land[selected]
  const busy = p.air,
    block = p.stock.fighter < 1 || p.supply < 8
  return `<div class="brief"><span>战斗机　<b>${p.stock.fighter}</b></span><span>轰炸机　<b>${p.stock.bomber}</b></span></div>
   ${row('当前任务', busy ? map.land[busy.target].name + ' · ' + (busy.mode === 'bomb' ? '战略轰炸' : '地面支援') : '待命')}
   ${row('目标省份', target.name + ' · ' + nations[s.cells[selected].owner])}
   ${row('制空权', controlName(s, selected, false))}
   ${s.players.map((v, i) => (v.air?.target === selected ? row(nations[i], presence(s, i, selected, false) + ' 制空战力') : '')).join('')}
   <p>在地图上选择目标省份再指派任务。航空队整体出动，消耗 8 补给。每两天结算一次空战，制空战力必须领先才能发挥效果。</p>
   <button data-air="support" class="wide" ${lock(block)}>地面支援 · 进攻或防御 +${Math.min(p.tech.includes('dive') ? 50 : 30, Math.floor(p.stock.bomber) * 10)}%</button>
   <button data-air="bomb" class="wide" ${lock(block || p.stock.bomber < 1 || s.cells[selected].owner === id)}>战略轰炸 · 每 3 天破坏敌方工厂或削减驻军组织度</button>
   ${busy ? '<button data-air="recall" class="wide">召回航空队</button>' : ''}`
}
export function navalReport(s, map, zone) {
  const tile = map.water[zone]
  const ships = s.players.flatMap((p, id) =>
    p.fleet === zone
      ? [row(nations[id], p.stock.escort + ' 艘 · 战力 ' + presence(s, id, zone, true))]
      : [],
  )
  return (
    row('制海权', controlName(s, zone, true)) +
    ships.join('') +
    row('邻接海格', tile.links.length) +
    row('沿岸省份', tile.shores.map((i) => map.land[i].name).join('、') || '无')
  )
}
function fleet({ p, s, id, map, selected, water }) {
  const c = s.cells[selected],
    r = map.land[selected],
    port = hasPort(s, map, id)
  const targets = landingTargets(s, map, id, selected)
  const zone = water ?? p.fleet ?? r.waters[0]
  const reason = !port
    ? '需要先占领一个沿海省份'
    : !r.coast || c.owner !== id
      ? '请在地图上选择己方沿海出发省份'
      : !targets.length
        ? '先控制与敌方海岸接壤的海格'
        : !s.divisions.some((u) => u.at === selected)
          ? '请先选择沿海驻军'
          : p.stock.transport < 1
            ? '运输船不足'
            : ''
  return `<div class="brief"><span>护航舰　<b>${p.stock.escort}</b></span><span>运输船　<b>${p.stock.transport}</b></span></div>
  ${row('巡逻位置', map.water[p.fleet]?.name || '待命')}
  ${zone === undefined ? '' : '<h3>' + map.water[zone].name + '</h3>' + navalReport(s, map, zone)}
  <button class="wide" data-pick>在地图选择海格</button>
  ${zone !== undefined && p.fleet !== zone ? '<button class="wide" data-zone="' + zone + '" ' + lock(!port || p.stock.escort < 1 || p.supply < 10) + '>派遣舰队 · 10 补给</button>' : ''}
  ${p.fleet !== null ? '<button class="wide" data-zone="-1">召回舰队</button>' : ''}
  <h3>跨海行动 · ${r.name}</h3><p>控制敌方海岸外的海格，再选择己方沿海省份登陆。基础航程 4 天，之后每增加 6 个海格多航行 1 天。每 2 个师消耗 1 艘运输船。</p>
  <button class="primary" data-land ${lock(reason)}>${reason || '在地图选择登陆点 · ' + targets.length + ' 处'}</button>`
}
const pages = { production, logistics, template: designer, research, air, fleet }
export function openPanel(key, { room, map, selected, water, show, close, order, land, pick, message }) {
  let { state: s, seat: id } = room,
    p = s.players[id]
  const disabled = s.winner !== null || !s.cells.some((c) => c.owner === id)
  show(
    tabs[key][2],
    `<div id="command" data-tab="${key}"><nav class="bar">${toolbar(key)}</nav>
  <fieldset ${lock(disabled)}>${pages[key]({ p, s, id, map, selected, water })}</fieldset></div>`,
  )
  const root = document.getElementById('command'),
    form = root.querySelector('form')
  const dispatch = (payload) => order(payload).catch((err) => message(err.message))
  if (key === 'template') return editDivision(root, room, map, selected, dispatch)
  if (key === 'logistics') {
    root.refresh = ({ state }) => {
      root.querySelector('.stockReport').innerHTML = stockTable({
        s: state,
        p: state.players[id],
        id,
        map,
      })
    }
    return
  }
  const lines = () => ledger((k) => form.elements.namedItem(k).valueAsNumber)
  function update() {
    const submit = form.querySelector('.primary')
    const left = stats(s, id).industry - sum(lines())
    root.querySelector('#spare').textContent = left
    submit.disabled = !(left >= 0)
    submit.textContent = left < 0 ? '超出 ' + -left + ' 座工厂' : '应用生产计划'
  }
  if (form) {
    update()
    // Keep inventory live without throwing away a draft or focus on every tick.
    root.refresh = (latest) => {
      const old = p,
        oldIndustry = stats(s, id).industry
      s = latest.state
      p = s.players[id]
      if (
        oldIndustry !== stats(s, id).industry ||
        old.tech.length !== p.tech.length ||
        hasPort(latest.state, map, id) !== hasPort(room.state, map, id) ||
        s.winner !== null
      ) {
        openPanel(key, { room: latest, map, selected, water, show, close, order, land, pick, message })
        return
      }
      for (const k of Object.keys(products)) {
        form.querySelector('[data-stock="' + k + '"]').textContent = Number(p.stock[k].toFixed(2))
        form.querySelector('[data-progress="' + k + '"]').textContent =
          p.progress[k] + ' / ' + products[k].cost / 10
      }
      update()
    }
    form.oninput = update
    form.onsubmit = (e) => {
      e.preventDefault()
      dispatch({ type: key, lines: lines() })
    }
  }
  root.onclick = (e) => {
    const b = e.target.closest('button')
    if (!b) return
    const d = b.dataset
    if (d.step) {
      const field = b.parentElement.querySelector('input')
      if (+d.step > 0) field.stepUp()
      else field.stepDown()
      update()
    } else if ('pick' in d) {
      close()
      pick()
    } else if (d.project) dispatch({ type: key, project: d.project })
    else if (d.air) dispatch({ type: key, mode: d.air, to: d.air === 'recall' ? null : selected })
    else if (d.zone) dispatch({ type: key, zone: +d.zone === -1 ? null : +d.zone })
    else if ('land' in d) {
      close()
      land()
    }
  }
}
