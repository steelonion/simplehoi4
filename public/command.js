import { stats } from '/engine/game.js'
import { nations } from '/engine/map.js'
import {
  design,
  cohorts,
  validTemplate,
  presets,
  tech,
  ledger,
  products,
  daily,
  sum,
} from '/engine/forces.js'
import { seas, sector, control, hasPort, landingTargets, presence } from '/engine/theater.js'
import { icon } from './icons.js'

const tabs = {
  production: ['factory', '生产', '军工生产'],
  template: ['army', '编制', '陆军编制'],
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
      <strong data-stock="${key}">${p.stock[key]}</strong><small data-progress="${key}">${p.progress[key]} / ${item.cost}</small>
      ${counter(key, item.name, p.lines[key], 0, industry, blocked)}</div>`
     })
     .join('')}
   <p>产能达到成本后自动入库，剩余进度保留。沿海阵营可将工厂分配给造船线。</p>
   <button class="primary">应用生产计划</button></form>`
}
function template({ p, s, selected, map }) {
  const c = s.cells[selected]
  return `<form id="plan">
    <h3>${map.land[selected].name} · 驻军</h3>
    <div id="cohorts">${Object.entries(cohorts(c))
      .map(([k, n]) => row(design(k).name + ' <small>' + design(k).detail + '</small>', n + ' 师'))
      .join('')}</div>
    <h3>征募模板　<small>3 至 6 个营，可附加工兵连</small></h3>
    <div class="presets">${Object.entries(presets)
      .map(
        ([k, n]) =>
          `<button type="button" class="${p.template === k ? 'active' : ''}" data-preset="${k}" ${lock(!validTemplate(k, p))}>${n}</button>`,
      )
      .join('')}</div>
    <div class="designer">${['步兵营', '炮兵营', '装甲营', '工兵连'].map((v, i) => row(v, counter('b' + i, v, p.template[i], i === 0 ? 1 : 0, [6, 3, 3, 1][i], i === 2 && !p.tech.includes('armor')))).join('')}</div>
    <div id="preview"></div><p>只影响后续征募。已有部队和在训部队保留原编制。</p>
    <button class="primary">采用编制</button></form>`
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
function air({ p, s, id, map, selected }) {
  const target = map.land[selected]
  const busy = p.air,
    block = !p.stock.fighter || p.supply < 8
  return `<div class="brief"><span>战斗机　<b>${p.stock.fighter}</b></span><span>轰炸机　<b>${p.stock.bomber}</b></span></div>
   ${row('当前任务', busy ? map.land[busy.target].name + ' · ' + (busy.mode === 'bomb' ? '战略轰炸' : '地面支援') : '待命')}
   ${row('目标省份', target.name + ' · ' + nations[s.cells[selected].owner])}
   ${row('制空权', controlName(s, selected, false))}
   ${s.players.map((v, i) => (v.air?.target === selected ? row(nations[i], presence(s, i, selected, false) + ' 制空战力') : '')).join('')}
   <p>在地图上选择目标省份再指派任务。航空队整体出动，消耗 8 补给。每两天结算一次空战，制空战力必须领先才能发挥效果。</p>
   <button data-air="support" class="wide" ${lock(block)}>地面支援 · 进攻或防御 +${Math.min(p.tech.includes('dive') ? 50 : 30, p.stock.bomber * 10)}%</button>
   <button data-air="bomb" class="wide" ${lock(block || !p.stock.bomber || s.cells[selected].owner === id)}>战略轰炸 · 每 3 天破坏敌方工厂或驻军</button>
   ${busy ? '<button data-air="recall" class="wide">召回航空队</button>' : ''}`
}
function fleet({ p, s, id, map, selected }) {
  const c = s.cells[selected],
    r = map.land[selected],
    port = hasPort(s, map, id)
  const targets = landingTargets(s, map, id, selected)
  const reason = !port
    ? '需要先占领一个沿海省份'
    : !r.coast || c.owner !== id
      ? '请在地图上选择己方沿海出发省份'
      : !targets.length
        ? '先派舰队控制有敌方海岸的海区'
        : c.troops < 2
          ? '出发省份至少需要 2 个师'
          : !p.stock.transport
            ? '运输船不足'
            : s.orders.some((o) => o.type === 'move' && o.from === selected)
              ? '该省已派出部队'
              : ''
  return `<div class="brief"><span>护航舰　<b>${p.stock.escort}</b></span><span>运输船　<b>${p.stock.transport}</b></span></div>
  ${row('选中省份', r.name + ' · ' + (r.coast ? seas[sector(r)] : '内陆'))}
  <h3>巡逻海区　<small>每次部署消耗 10 补给</small></h3>
  <div class="branches">${seas
    .map(
      (
        name,
        i,
      ) => `<button class="${p.fleet === i ? 'active' : ''}" data-zone="${i}" ${lock(!port || !p.stock.escort || p.supply < 10 || p.fleet === i)}>
    <span>${name}<small>${p.fleet === i ? '巡逻中' : '派遣'}</small></span><small>制海权 · ${controlName(s, i, true)}</small></button>`,
    )
    .join('')}</div>
  ${p.fleet !== null ? '<button class="wide" data-zone="-1">召回舰队</button>' : ''}
  <h3>跨海登陆</h3><p>从己方海岸向控制海区投送部队，耗时 4 天，每 2 师消耗 1 艘运输船。若抵达时失去制海权，部队将尝试折返。</p>
  <button class="primary" data-land ${lock(reason)}>${reason || '在地图选择登陆点 · ' + targets.length + ' 处'}</button>`
}
const pages = { production, template, research, air, fleet }
export function openPanel(key, { room, map, selected, show, close, order, land, message }) {
  let { state: s, seat: id } = room,
    p = s.players[id]
  const disabled = s.winner !== null || !s.cells.some((c) => c.owner === id)
  show(
    tabs[key][2],
    `<div id="command" data-tab="${key}"><nav class="bar">${toolbar(key)}</nav>
  <fieldset ${lock(disabled)}>${pages[key]({ p, s, id, map, selected })}</fieldset></div>`,
  )
  const root = document.getElementById('command'),
    form = root.querySelector('form')
  const dispatch = (payload) => order(payload).catch((err) => message(err.message))
  const input = (i) => form.elements.namedItem('b' + i)
  const templateKey = () => [0, 1, 2, 3].map((i) => input(i).value).join('')
  const lines = () => ledger((k) => form.elements.namedItem(k).valueAsNumber)
  function update() {
    const submit = form.querySelector('.primary')
    if (key === 'production') {
      const left = stats(s, id).industry - sum(lines())
      root.querySelector('#spare').textContent = left
      submit.disabled = !(left >= 0)
      submit.textContent = left < 0 ? '超出 ' + -left + ' 座工厂' : '应用生产计划'
    } else {
      const k = templateKey(),
        valid = validTemplate(k, p)
      submit.disabled = !valid
      root
        .querySelectorAll('[data-preset]')
        .forEach((b) => b.classList.toggle('active', k === b.dataset.preset))
      if (!valid) {
        root.querySelector('#preview').textContent = '请保持 3 至 6 个营，装甲营需要装甲车辆科技'
        return
      }
      const d = design(k)
      root.querySelector('#preview').innerHTML =
        `<div>每师进攻 ${d.attack.toFixed(2)}　防御 ${d.defense.toFixed(2)}</div>
      <small>征募 3 师消耗　${Object.entries(d.needs)
        .filter(([, v]) => v)
        .map(([k, v]) => products[k].name + ' ' + v + '（库存 ' + p.stock[k] + '）')
        .join('　')}</small>`
    }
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
        openPanel(key, { room: latest, map, selected, show, close, order, land, message })
        return
      }
      if (key === 'production') {
        for (const k of Object.keys(products)) {
          form.querySelector('[data-stock="' + k + '"]').textContent = p.stock[k]
          form.querySelector('[data-progress="' + k + '"]').textContent =
            p.progress[k] + ' / ' + products[k].cost
        }
      } else {
        const fresh = cohorts(s.cells[selected])
        form.querySelector('#cohorts').innerHTML = Object.entries(fresh)
          .map(([k, n]) => row(design(k).name + ' <small>' + design(k).detail + '</small>', n + ' 师'))
          .join('')
      }
      update()
    }
    form.oninput = update
    form.onsubmit = (e) => {
      e.preventDefault()
      dispatch(
        key === 'production' ? { type: key, lines: lines() } : { type: key, template: templateKey() },
      )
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
    } else if (d.preset) {
      for (let i = 0; i < 4; i++) input(i).value = d.preset[i]
      update()
    } else if (d.project) dispatch({ type: key, project: d.project })
    else if (d.air) dispatch({ type: key, mode: d.air, to: d.air === 'recall' ? null : selected })
    else if (d.zone) dispatch({ type: key, zone: +d.zone === -1 ? null : +d.zone })
    else if ('land' in d) {
      close()
      land()
    }
  }
}
