import {
  battalions,
  companies,
  design,
  cohorts,
  templateError,
  presets,
  products,
} from '/engine/forces.js'
import { icon } from './icons.js'

const catalog = { ...battalions, ...companies }
export function designer() {
  return `<div class="division">
    <div id="patterns"></div>
    <div class="sheet">
      <section>
        <div class="matrixHead"><span>支援连</span><span>作战营　·　每列一个团</span></div>
        <div id="matrix"></div>
        <div id="palette"></div>
      </section>
      <section class="data">
        <h3>师级数据 <small>与现役模板比较</small></h3>
        <div id="comparison"></div>
        <h3>征募预算 <small>每批 3 个师</small></h3>
        <div id="bill"></div>
        <details><summary id="local"></summary><div id="cohorts"></div></details>
      </section>
    </div>
    <div class="commit"><small id="advice"></small><button type="button" class="primary" id="adopt">采用编制</button></div>
  </div>`
}

export function editDivision(root, room, map, selected, dispatch) {
  const $ = (id) => root.querySelector('#' + id)
  const id = room.seat
  let p = room.state.players[id],
    draft = p.template,
    slot = 0
  const options = (group) =>
    Object.entries(group)
      .map(([code, d]) => {
        const locked = d.requires && !p.tech.includes(d.requires)
        const duplicate = slot >= 25 && draft.includes(code) && draft[slot] !== code
        const hint = locked
          ? '需要装甲车辆科技'
          : duplicate
            ? '已编入'
            : d.hint || '攻 ' + (d.attack / 3).toFixed(2) + ' · 防 ' + (d.defense / 3).toFixed(2)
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
      current = design(p.template)
    const error = templateError(draft, p)
    $('adopt').disabled = !!error || draft === p.template
    $('advice').textContent = error || '只影响后续征募，已有部队和训练队列保持原编制。'
    $('comparison').innerHTML = [
      ['作战营', 'count'],
      ['支援连', 'support'],
      ['进攻', 'attack'],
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
      `<div><span>训练周期</span><b>${next.days} 天</b><small>库存</small></div>` +
      Object.entries({ people: next.people, supply: next.supply, ...next.needs })
        .map(([k, v]) => {
          const have = p.stock[k] ?? p[k]
          return `<div class="${have < v ? 'loss' : ''}"><span>${products[k]?.name || (k === 'people' ? '人力 (K)' : '补给')}</span><b>${v}</b><small>${have}</small></div>`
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
    else if (d.reset !== undefined) draft = p.template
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
    } else if (b.id === 'adopt') return dispatch({ type: 'template', template: draft })
    else return
    draw()
  }
  root.refresh = (latest) => {
    const s = latest.state,
      c = s.cells[selected]
    p = s.players[id]
    root.querySelector('fieldset').disabled = s.winner !== null || !s.cells.some((v) => v.owner === id)
    $('local').textContent = map.land[selected].name + ' · 驻军 ' + c.troops + ' 师'
    $('cohorts').innerHTML = Object.entries(cohorts(c))
      .map(([k, n]) => '<p>' + design(k).detail + '　' + n + ' 师</p>')
      .join('')
    draw()
  }
  root.refresh(room)
}
