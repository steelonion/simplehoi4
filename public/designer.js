import { divisionSymbol, symbolSVG } from './symbols.js'
import {
  battalions,
  companies,
  maxBattalions,
  maxCompanies,
  design,
  templateError,
  products,
} from '/engine/forces.js'
import { population, templateCost, trainingDays } from '/engine/mobilization.js'
import { icon } from './icons.js'

function roster(group, size, title, limit) {
  const rows = Object.entries(group)
    .map(([code, d]) => {
      const hint = d.hint || '软攻 ' + d.attack + ' · 防御 ' + d.defense
      return `<div class="countRow" data-code="${code}">${symbolSVG(code, size)}
      <label for="count-${code}">${d.name}<small>${hint}</small></label>
      <div class="quantity">
        <button type="button" data-less="${code}" aria-label="减少${d.name}">${icon('minus')}</button>
        <input type="number" id="count-${code}" data-count="${code}" aria-label="${d.name}数量" min="0" max="${limit}" step="1" inputmode="numeric">
        <button type="button" data-more="${code}" aria-label="增加${d.name}">${icon('plus')}</button>
      </div>
    </div>`
    })
    .join('')
  return `<section class="rosterList"><h3>${title}<small><b id="${size}Total"></b> / ${limit}</small></h3>${rows}</section>`
}
export function designer() {
  return `<div class="division">
    <div id="library"><select id="templateId" aria-label="模板库"></select><input id="designation" maxlength="20" placeholder="师模板名称"><select id="priority" aria-label="装备优先级" title="装备优先级"><option>装备 · 低</option><option>装备 · 中</option><option>装备 · 高</option></select><button data-clone>复制</button><button data-new>新建</button><button data-delete>删除</button></div>
    <div class="symbolPreview"><div id="platePreview" aria-live="polite"></div><div><strong id="mix"></strong><small>兵牌由作战营数量决定，仅用于显示</small></div><button data-reset>${icon('back')}还原</button></div>
    <div class="sheet">
      <div class="rosterLists">
        ${roster(battalions, 'battalion', '作战营', maxBattalions)}
        ${roster(companies, 'company', '支援连', maxCompanies)}
      </div>
      <section class="data">
        <h3>师级数据 <small>与原模板比较</small></h3>
        <div id="comparison"></div>
        <h3>征募预算 <small>每个师</small></h3>
        <div id="bill"></div>
        <details><summary id="local"></summary><div id="cohorts"></div></details>
      </section>
    </div>
    <div class="commit"><small id="advice"></small><button type="button" class="primary" id="adopt">保存模板</button></div>
  </div>`
}

export function editDivision(root, room, map, selected, dispatch) {
  const $ = (id) => root.querySelector('#' + id)
  const id = room.seat
  const fields = [...root.querySelectorAll('[data-count]')]
  let p = room.state.players[id],
    base = p.templates[0],
    pool = 0,
    draft = {}
  function setCounts(counts) {
    for (const input of fields) input.value = counts[input.dataset.count] || 0
    readCounts()
  }
  function readCounts() {
    draft = {}
    for (const input of fields) {
      if (input.validity.valid && input.valueAsNumber > 0)
        draft[input.dataset.count] = input.valueAsNumber
    }
    refresh()
  }
  const load = (t, name, counts) => {
    base = t
    $('templateId').innerHTML =
      p.templates.map((v) => '<option value="' + v.id + '">' + v.name + '</option>').join('') +
      (!t ? '<option value="">新模板</option>' : '')
    $('templateId').value = t?.id || ''
    $('designation').value = name
    $('priority').selectedIndex = t?.priority ?? 1
    root.querySelector('[data-delete]').disabled = !t
    setCounts(counts)
  }
  $('templateId').onchange = (e) => {
    const t = p.templates.find((v) => v.id === +e.target.value)
    if (t) load(t, t.name, t.counts)
  }
  function refresh() {
    const next = design(draft),
      current = design(base?.counts || {})
    const invalid = fields.find((input) => !input.validity.valid)
    const error = invalid ? '请输入 0 到 ' + invalid.max + ' 之间的整数' : templateError(draft)
    const cost = templateCost(base?.counts, draft)
    $('battalionTotal').textContent = next.count
    $('companyTotal').textContent = next.support
    for (const input of fields) {
      const code = input.dataset.count,
        n = draft[code] || 0
      const full = Object.hasOwn(battalions, code)
        ? next.count >= maxBattalions
        : next.support >= maxCompanies
      input.closest('.countRow').classList.toggle('included', n > 0)
      input.previousElementSibling.disabled = !n && input.validity.valid
      input.nextElementSibling.disabled = full
    }
    $('adopt').disabled = !!error || cost > p.xp
    $('platePreview').innerHTML = symbolSVG(divisionSymbol(draft), 'division', 'own', id)
    $('mix').textContent = next.detail || '空白编制'
    $('advice').classList.toggle('loss', !!error || cost > p.xp)
    const advice =
      cost > p.xp
        ? '经验不足'
        : next.needs.tank && !p.tech.includes('armor')
          ? '可先保存，研究装甲车辆后才能生产坦克。'
          : base && cost
            ? '同模板部队将逐步换装。'
            : ''
    $('advice').textContent = error || '陆军经验 ' + p.xp + ' · 消耗 ' + cost + '　' + advice
    $('comparison').innerHTML = [
      ['作战营', 'count'],
      ['支援连', 'support'],
      ['软攻', 'attack'],
      ['硬攻', 'hard'],
      ['组织度', 'org'],
      ['突破', 'breakthrough'],
      ['装甲', 'armor'],
      ['穿甲', 'pierce'],
      ['速度', 'speed'],
      ['耐久', 'hp'],
      ['防御', 'defense'],
      ['山地加成', 'mountain'],
      ['战斗宽度', 'width'],
    ]
      .map(([title, key]) => {
        const delta = Number((next[key] - current[key]).toFixed(2))
        return `<div><span>${title}</span><b>${+next[key].toFixed(2)}</b><em class="${delta < 0 ? 'loss' : ''}">${delta ? (delta > 0 ? '+' : '') + delta : '—'}</em></div>`
      })
      .join('')
    $('bill').innerHTML =
      `<div><span>训练周期</span><b>${trainingDays(p, next)} 天</b><small>库存</small></div>` +
      Object.entries({ people: next.people, supply: next.supply, ...next.needs })
        .map(([k, v]) => {
          const have = k === 'people' ? pool : Math.floor(p.stock[k] ?? p[k])
          return `<div class="${have < v ? 'loss' : ''}"><span>${products[k]?.name || (k === 'people' ? '人力' : '补给')}</span><b>${v}</b><small>${have}</small></div>`
        })
        .join('')
  }
  for (const input of fields) {
    input.oninput = readCounts
    input.onfocus = () => input.select()
    input.onblur = () => {
      if (input.value === '' && !input.validity.badInput) input.value = 0
    }
  }
  root.onclick = (e) => {
    const b = e.target.closest('button')
    if (!b || b.disabled || b.dataset.panel) return
    const d = b.dataset,
      code = d.more || d.less
    if (code) {
      const input = $('count-' + code)
      input.value = Math.max(0, (draft[code] || 0) + (d.more ? 1 : -1))
      readCounts()
    } else if (d.clone !== undefined) load(null, $('designation').value.slice(0, 17) + '副本', draft)
    else if (d.new !== undefined) load(null, '新编制', {})
    else if (d.delete !== undefined && base)
      return dispatch({ type: 'deleteTemplate', template: base.id })
    else if (d.reset !== undefined) setCounts(base?.counts || {})
    else if (b.id === 'adopt')
      return dispatch({
        type: 'template',
        template: base?.id,
        counts: draft,
        name: $('designation').value.trim(),
        priority: $('priority').selectedIndex,
      })
  }
  root.refresh = (latest) => {
    const s = latest.state
    p = s.players[id]
    root.querySelector('fieldset').disabled = s.winner !== null || !s.cells.some((v) => v.owner === id)
    pool = population(s, map, id).available
    const local = s.divisions.filter((u) => u.at === selected)
    $('local').textContent = map.land[selected].name + ' · 驻军 ' + local.length + ' 师'
    $('cohorts').textContent = local.map((u) => u.name).join('、')
    refresh()
  }
  load(base, base.name, base.counts)
  root.refresh(room)
}
