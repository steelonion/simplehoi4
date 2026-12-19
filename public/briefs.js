import { products } from '/engine/forces.js'
import { nations } from '/engine/map.js'
import { flag } from './symbols.js'

export const manifest = (bag) =>
  Object.entries(bag)
    .map(([key, n]) => products[key].name + ' ' + n.toFixed(1))
    .join('、') || '无'
export const date = (d) =>
  new Date(Date.UTC(1936, 0, 1 + d)).toISOString().slice(0, 10).replaceAll('-', '.')
const stamp = (hour) => date(Math.floor(hour / 24)) + ' ' + String(hour % 24).padStart(2, '0') + ':00'
function brief(b, map, seat) {
  const where = (b.result === '海战' ? map.water : map.land)[b.to]
  const duration = b.end - b.start
  const outcome =
    { 攻占: '进攻方占领', 守住: '守方击退进攻', 回防: '进攻方回防', 撤攻: '进攻方撤攻' }[b.result] ||
    b.result
  const rows = b.sides
    .map((v, i) => {
      const role =
        b.actor !== undefined ? (i ? '守' : '攻') : b.result === '轰炸' ? (i ? '目标' : '轰炸') : '参战'
      return `<tr class="${v.id === seat ? 'ourSide' : ''}"><th>${flag(v.id)}${nations[v.id]} <small>${role}</small></th><td>${v.men.toLocaleString()} 人</td><td>${manifest(v.lost)}</td><td>${manifest(v.loot)}</td></tr>`
    })
    .join('')
  return `<article class="afterAction"><header><strong>${where.name}</strong><b>${outcome}${b.effect ? ' · ' + b.effect : ''}</b><time>${stamp(b.start)}${duration ? '　持续 ' + duration + ' 小时' : ''}</time></header>
    <table><thead><tr><th>参战方</th><th>人员损失</th><th>装备损失</th><th>缴获入库</th></tr></thead><tbody>${rows}</tbody></table></article>`
}
export function openReports({ room, map, api, show, logs, message }) {
  show(
    '战报',
    `<div id="journal">
    <nav class="bar"><button class="active">战斗简报</button><button>战地日志</button></nav>
    <div class="archive"><small>本国参战记录，最新在前。损失包括被缴获的装备，缴获已计入库存。</small><div id="briefs"></div><button class="more">加载中…</button></div>
    <div class="events" hidden>${logs().join('') || '<p>暂无日志</p>'}</div></div>`,
  )
  const root = document.getElementById('journal'),
    more = root.querySelector('.more'),
    list = root.querySelector('#briefs')
  const tabs = [...root.querySelectorAll('nav button')]
  tabs.forEach(
    (button, i) =>
      (button.onclick = () => {
        tabs.forEach((t) => t.classList.toggle('active', button === t))
        root.querySelector('.archive').hidden = !!i
        root.querySelector('.events').hidden = !i
      }),
  )
  let before
  async function load() {
    more.disabled = true
    try {
      const page = await api('reports', { code: room.code, before })
      list.insertAdjacentHTML('beforeend', page.items.map((b) => brief(b, map, room.seat)).join(''))
      before = page.before
      if (!list.children.length)
        list.innerHTML = '<p>还没有结束的战斗。交战时可点击地图右上角的战斗通知。</p>'
      more.hidden = !before
      more.textContent = '加载更早的简报'
    } catch (e) {
      message(e.message)
      more.textContent = '重试'
    } finally {
      more.disabled = false
    }
  }
  more.onclick = load
  load()
}
