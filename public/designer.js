import {
  battalions,
  companies,
  design,
  family,
  templateError,
  presets,
  products,
} from '/engine/forces.js'
import { population, templateCost, trainingDays } from '/engine/mobilization.js'
import { icon } from './icons.js'

const catalog = { ...battalions, ...companies }
export function designer() {
  return `<div class="division">
    <div id="library"><select id="templateId" aria-label="模板库"></select><input id="designation" maxlength="20" placeholder="师模板名称"><select id="priority" aria-label="装备优先级"><option>预备役</option><option>常规</option><option>精锐</option></select><button data-clone>复制</button><button data-new>新建</button><button data-delete>删除</button></div>
    <div id="patterns"></div>
    <div class="sheet">
      <section>
        <div class="matrixHead"><span>支援连</span><span>作战营　·　每列一个团</span></div>
        <div id="matrix"></div>
        <div id="palette"></div>
      </section>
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
  let p = room.state.players[id],
    base = p.templates[0],
    draft = base.key,
    slot = 0
  let pool = 0
  const load = (t, name, key) => {
    base = t
    draft = key
    slot = 0
    $('templateId').innerHTML =
      p.templates.map((v) => '<option value="' + v.id + '">' + v.name + '</option>').join('') +
      (!t ? '<option value="">新模板</option>' : '')
    $('templateId').value = t?.id || ''
    $('designation').value = name
    $('priority').selectedIndex = t?.priority ?? 1
    root.querySelector('[data-delete]').disabled = !t
    draw()
  }
  $('templateId').onchange = (e) => {
    const t = p.templates.find((v) => v.id === +e.target.value)
    if (t) load(t, t.name, t.key)
  }
  const options = (group) =>
    Object.entries(group)
      .map(([code, d]) => {
        const locked = d.requires && !p.tech.includes(d.requires)
        const duplicate = slot >= 25 && draft.includes(code) && draft[slot] !== code
        const hint = locked
          ? '需要装甲车辆科技'
          : duplicate
            ? '已编入'
            : d.hint || family(code) + ' · 攻 ' + d.attack + ' 防 ' + d.defense
        return `<button type="button" data-unit="${code}" ${locked || duplicate ? 'disabled' : ''}>
      <i class="mark ${code}">${d.short}</i><span>${d.name}<small>${hint}</small></span></button>`
      })
      .join('')
  const tile = (i) => {
    const code = draft[i],
      unit = catalog[code]
    const label =
      i >= 25 ? '支援连 ' + (i - 24) : '第 ' + (Math.floor(i / 5) + 1) + ' 团第 ' + ((i % 5) + 1) + ' 营'
    return `<button type="button" data-slot="${i}" class="${i === slot ? 'chosen' : ''} ${unit ? 'filled' : 'empty'}" aria-label="${label} · ${unit?.name || '空位'}" title="${label} · ${unit?.name || '空位'}">
      ${unit ? '<i class="mark ' + code + '">' + unit.short + '</i><span>' + unit.name + '</span>' : icon('plus')}</button>`
  }
  function refresh() {
    const next = design(draft),
      current = design(base?.key || '-'.repeat(30))
    const error = templateError(draft, p)
    const cost = templateCost(base?.key, draft)
    $('adopt').disabled = !!error || cost > p.xp
    $('advice').textContent =
      error || '陆军经验 ' + p.xp + ' · 消耗 ' + cost + '　修改后同模板部队将逐步换装。'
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
  function draw() {
    $('patterns').innerHTML =
      Object.entries(presets)
        .map(
          ([key, name]) =>
            `<button data-preset="${key}" class="${draft === key ? 'active' : ''}" ${templateError(key, p) ? 'disabled' : ''}>${name}</button>`,
        )
        .join('') +
      '<button data-reset>' +
      icon('back') +
      '还原</button>'
    $('matrix').innerHTML = Array.from(
      { length: 5 },
      (_, y) => tile(25 + y) + Array.from({ length: 5 }, (_, x) => tile(x * 5 + y)).join(''),
    ).join('')
    $('palette').innerHTML =
      options(slot >= 25 ? companies : battalions) +
      '<button data-unit="-" ' +
      (draft[slot] === '-' ? 'disabled' : '') +
      '>' +
      icon('minus') +
      '移除</button>'
    refresh()
  }
  root.onclick = (e) => {
    const b = e.target.closest('button')
    if (!b || b.disabled || b.dataset.panel) return
    const d = b.dataset
    if (d.slot !== undefined) slot = Number(d.slot)
    else if (d.preset) draft = d.preset
    else if (d.clone !== undefined)
      return load(null, $('designation').value.slice(0, 17) + '副本', draft)
    else if (d.new !== undefined) return load(null, '新编制', '-'.repeat(30))
    else if (d.delete !== undefined && base)
      return dispatch({ type: 'deleteTemplate', template: base.id })
    else if (d.reset !== undefined) draft = base?.key || '-'.repeat(30)
    else if (d.unit) {
      draft = draft.slice(0, slot) + d.unit + draft.slice(slot + 1)
      if (d.unit !== '-') {
        const start = slot < 25 ? 0 : 25,
          end = slot < 25 ? 25 : 30
        const empty = draft.indexOf('-', slot + 1)
        const first = draft.indexOf('-', start)
        if (empty >= start && empty < end) slot = empty
        else if (first >= start && first < end) slot = first
      }
    } else if (b.id === 'adopt')
      return dispatch({
        type: 'template',
        template: base?.id,
        key: draft,
        name: $('designation').value.trim(),
        priority: $('priority').selectedIndex,
      })
    else return
    draw()
  }
  root.refresh = (latest) => {
    const s = latest.state,
      c = s.cells[selected]
    p = s.players[id]
    root.querySelector('fieldset').disabled = s.winner !== null || !s.cells.some((v) => v.owner === id)
    pool = population(s, map, id).available
    const local = s.divisions.filter((u) => u.at === selected)
    $('local').textContent = map.land[selected].name + ' · 驻军 ' + local.length + ' 师'
    $('cohorts').textContent = local.map((u) => u.name).join('、')
    refresh()
  }
  load(base, base.name, base.key)
  root.refresh(room)
}
