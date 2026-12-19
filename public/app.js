import { date, openReports } from './briefs.js'
import { renderResources, conversionPreview } from './logistics.js'
import { openPanel, toolbar } from './command.js'
import { drawer, requirements } from './hq.js'
import { war } from '/engine/diplomacy.js'
import { population } from '/engine/mobilization.js'
import { landingTargets } from '/engine/theater.js'
import { generate, nations } from '/engine/map.js'
import { stats, costs } from '/engine/game.js'
import { createAtlas } from './atlas.js'
import { flag } from './symbols.js'
import { icon } from './icons.js'

const $ = (id) => document.getElementById(id)
const escapeHTML = (s) =>
  String(s)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
const modal = $('modal')
const btn = (act, symbol, title, cls = '', extra = '') =>
  `<button type="button" class="${cls}" data-act="${act}" ${extra}>${icon(symbol)}${title}</button>`
let ids = new Set(),
  country,
  view,
  groups = {}
let user,
  room,
  map,
  selected,
  water = null,
  moving = false,
  drawing = null,
  polling = false,
  messageTimer,
  epoch = 0
let invite = new URLSearchParams(location.search).get('room')?.toUpperCase()
$('departments').innerHTML = toolbar()
function panel(key) {
  if (key === 'air' && water !== null) return message('请先选择航空任务的目标省份')
  openPanel(key, {
    room,
    map,
    selected,
    water,
    pick: () => {
      moving = false
      document.querySelector('[data-layer="3"]').click()
      atlas.center()
      message('选择海格查看巡逻与登陆目标')
    },
    show,
    close,
    order,
    message,
    land: () => {
      water = null
      const p = room.state.players[room.seat]
      ids = new Set(
        room.state.divisions
          .filter((u) => u.at === selected && u.owner === room.seat && (!ids.size || ids.has(u.id)))
          .slice(0, Math.floor(p.stock.transport) * 2)
          .map((u) => u.id),
      )
      moving = 'landing'
      if (document.querySelector('[data-layer="3"]').classList.contains('active'))
        document.querySelector('[data-layer="0"]').click()
      atlas.focus(map.water[room.state.players[room.seat].fleet])
      render()
    },
  })
}
const atlas = createAtlas($('map'), select, selectBox, async (line, error) => {
  if (error) return message(error)
  const army = drawing
  drawing = null
  render()
  if (line && army !== null) {
    try {
      await order({ type: 'frontline', army, line })
    } catch (e) {
      message(e.message)
    }
  }
})
function message(text) {
  clearTimeout(messageTimer)
  const tip = $('toast')
  if (modal.open) modal.append(tip)
  else document.body.append(tip)
  tip.textContent = text
  tip.hidden = false
  messageTimer = setTimeout(() => (tip.hidden = true), 3600)
}
function close() {
  document.body.append($('toast'))
  $('toast').hidden = true
  modal.close()
}
modal.oncancel = (e) => {
  e.preventDefault()
  close()
}
function show(title, body) {
  close()
  modal.innerHTML = `<div class="title"><h2>${title}</h2>${btn('close', 'close', '', 'flat', 'aria-label="关闭"')}</div><section>${body}</section>`
  modal.showModal()
}
async function api(action, data = {}) {
  let res
  try {
    res = await fetch('/api/' + action, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    })
  } catch {
    throw Error('无法连接服务器，正在等待重连')
  }
  if (res.status === 401) signOut()
  const json = await res.json()
  if (!res.ok) throw Error(json.error || '请求失败')
  return json
}
function signOut() {
  close()
  epoch++
  user = null
  room = null
  $('game').hidden = true
  $('login').hidden = false
  $('loginForm').reset()
  if ($('loginForm').password.type === 'text') actions.eye(document.querySelector('[data-act="eye"]'))
}
const lastRoom = () => 'ember-room:' + user
async function enter(name) {
  user = name
  const code = invite || localStorage.getItem(lastRoom())
  if (code) {
    try {
      return openGame(await api('join', { code }))
    } catch (e) {
      if (invite) message(e.message)
    }
  }
  openGame(await api('create'))
}
function home() {
  const own = (p) => room.state.cells[p.id].owner === room.seat
  return map.land.find((p) => p.capital === room.seat && own(p)) || map.land.find(own) || map.land[0]
}
function openGame(data) {
  epoch++
  close()
  room = data
  $('drawer').replaceChildren()
  ids.clear()
  view = null
  groups = {}
  drawing = null
  country = room.seat === 0 ? 1 : 0
  moving = false
  localStorage.setItem(lastRoom(), room.code)
  invite = null
  history.replaceState({}, '', location.pathname)
  map = generate(room.state.seed, room.seats.length)
  water = null
  selected = home().id
  $('loginForm').reset()
  $('game').hidden = false
  $('login').hidden = true
  atlas.setMap(map, home())
  render()
}
function accept(data) {
  if (data.code === room?.code && data.revision > room.revision) {
    const refreshLobby =
      modal.open &&
      modal.querySelector('.roster') &&
      modal.querySelector('[data-act="leave"]') &&
      data.seats.join('|') !== room.seats.join('|')
    room = data
    render()
    if (refreshLobby) lobby()
    if (modal.open) $('command')?.refresh?.(data)
    const tab = $('command')?.dataset.tab
    if (modal.open && ['research', 'air', 'fleet'].includes(tab)) {
      const y = modal.scrollTop
      panel(tab)
      modal.scrollTop = y
    }
  }
}
setInterval(async () => {
  if (!room || polling) return
  polling = true
  const generation = epoch
  try {
    const update = await api('poll', { code: room.code, revision: room.revision })
    if (generation === epoch) accept(update)
  } catch (e) {
    if (generation === epoch) {
      message(e.message)
      if (e.message.includes('房间')) {
        localStorage.removeItem(lastRoom())
        location.reload()
      }
    }
  } finally {
    polling = false
  }
}, 600)
function render() {
  const { seat: id, state: s, host, speed: rate, code } = room,
    p = s.players[id],
    own = host === user
  const pool = population(s, map, id),
    army = stats(s, id)
  const units = s.divisions.filter((u) => u.owner === id)
  ids = new Set(units.filter((u) => ids.has(u.id)).map((u) => u.id))
  $('nation').innerHTML = flag(id) + nations[id]
  renderResources($('economy'), p, pool, army)
  $('timer').innerHTML =
    '<strong>' +
    date(s.day) +
    '　' +
    String(s.hour).padStart(2, '0') +
    ':00</strong>' +
    btn('play', rate ? 'pause' : 'play', rate ? '' : '暂停中', '', own ? '' : 'disabled') +
    [1, 2, 3, 4, 5]
      .map(
        (v) =>
          '<button data-speed="' +
          v +
          '" ' +
          (own ? '' : 'disabled') +
          ' class="' +
          (rate === v ? 'active' : '') +
          '">' +
          v +
          '</button>',
      )
      .join('')
  $('lobbyCode').innerHTML =
    icon('users') + code + ' ' + room.seats.filter(Boolean).length + '/' + room.seats.length
  const alerts = []
  const notify = (doIt, key, text) =>
    alerts.push('<button data-do="' + doIt + '" data-key="' + key + '">' + text + '</button>')
  for (const [i] of s.players.entries()) {
    const w = war(s, id, i)
    if (w) notify('foreignView', i, (w.offer?.by === i ? '停战提议 · ' : '交战 · ') + nations[i])
  }
  if (p.invite !== null) notify('foreignView', p.invite, '同盟邀请')
  if (p.goal)
    notify(
      'foreignView',
      p.goal.target,
      (s.day >= p.goal.due ? '可宣战 · ' : '准备战争 · ') + nations[p.goal.target],
    )
  for (const b of s.battles)
    if (b.actor === id || s.cells[b.to].owner === id)
      notify('battle', b.to, '交战 · ' + map.land[b.to].name)
  if (p.queue.some((q) => s.cells[q.at].owner !== id || q.recruits.some((u) => u.progress === 100)))
    notify('training', '', '检查部署队列')
  $('alerts').innerHTML = alerts.slice(0, 6).join('')
  $('armies').innerHTML =
    '<b>集团军</b><button data-do="all">全部 ' +
    army.army +
    ' 师</button>' +
    p.armies
      .map(
        (a) =>
          '<button title="单击选择，右键将已选师调入" data-do="group" data-key="' +
          a.id +
          '">' +
          a.name +
          ' · ' +
          units.filter((u) => u.army === a.id).length +
          '</button>',
      )
      .join('') +
    '<button data-do="army" ' +
    (ids.size ? '' : 'disabled') +
    '>＋ 新建集团军</button><span>左键框选　右键下令　中键平移</span>'
  const targets = moving === 'landing' ? landingTargets(s, map, id, selected).map((r) => r.id) : []
  const drawingArmy = p.armies.find((a) => a.id === drawing)
  if (!drawingArmy) drawing = null
  const notice = $('notice')
  notice.textContent =
    s.winner !== null
      ? nations[s.winner] + ' 赢得战役'
      : p.defeated
        ? '已投降 · 观战中'
        : drawingArmy
          ? drawingArmy.name + ' · 左键沿己方地块拖绘，松开布防，右键或 Esc 取消'
          : moving === 'landing'
            ? '选择高亮海岸登陆'
            : moving
              ? '点击目的地'
              : ids.size
                ? '已选 ' + ids.size + ' 师 · 右键移动或进攻'
                : !rate
                  ? '战局已暂停'
                  : ''
  notice.hidden = !notice.textContent
  const side = $('drawer')
  side.hidden = !view
  if (
    view &&
    (side.dataset.view !== view || !side.contains(document.activeElement?.closest('input,select')))
  ) {
    const values = [...side.querySelectorAll('input,select')].map((e) => [e.id, e.value, e.checked])
    const top = side.scrollTop,
      same = side.dataset.view === view
    side.innerHTML = drawer({ room, map, view, ids, selected, water, country })
    if (same)
      for (const [key, value, checked] of values) {
        const e = $(key)
        if (
          e &&
          key !== 'country' &&
          (e.tagName !== 'SELECT' || [...e.options].some((v) => v.value === value))
        ) {
          e.value = value
          e.checked = checked
        }
      }
    side.dataset.view = view
    side.scrollTop = same ? top : 0
    updateBudget()
  }
  atlas.update(s, selected, moving, targets, water, ids, id, drawing)
}
function updateBudget() {
  if ($('trainTemplate'))
    $('requirements').innerHTML = requirements(
      room.state.players[room.seat],
      +$('trainTemplate').value,
      room.seat,
    )
  if ($('convert'))
    $('conversionHint').innerHTML = conversionPreview(room.state, room.seat, ids, +$('convert').value)
}
function pickUnits(group, append = false) {
  drawing = null
  if (!append) ids.clear()
  for (const u of group) ids.add(u.id)
  water = null
  moving = false
  if (group.length) selected = group[0].at
  view = ids.size ? 'units' : null
  render()
}
function select(id, marine = false, shift = false, right = false) {
  const mine = room.state.divisions.filter((u) => u.at === id && u.owner === room.seat)
  if (!marine && (right || moving)) {
    if (!ids.size) return message('请先选择己方部队')
    return order({
      type: 'move',
      ids: [...ids],
      to: id,
      append: shift,
      landing: moving === 'landing',
    }).catch((e) => message(e.message))
  }
  if (right) return
  if (moving && marine) return message('请选择陆地目标或按 Esc 取消')
  if (!marine) {
    selected = id
    water = null
  }
  if (view === 'training' && !marine) {
    document.activeElement.blur()
    render()
    return
  }
  if (view === 'diplomacy' && !marine && room.state.cells[id].owner !== room.seat) {
    country = room.state.cells[id].owner
    document.activeElement.blur()
    render()
    return
  }
  if (!marine && mine.length) return pickUnits(mine, shift)
  ids.clear()
  water = marine ? id : null
  view = 'province'
  render()
}
function selectBox(regions, shift) {
  const set = new Set(regions)
  pickUnits(
    room.state.divisions.filter((u) => u.owner === room.seat && set.has(u.at)),
    shift,
  )
}
function toggle(v) {
  drawing = null
  view = view === v ? null : v
  if (view === 'diplomacy' && room.state.cells[selected].owner !== room.seat)
    country = room.state.cells[selected].owner
  render()
}
document.addEventListener('change', (e) => {
  if (e.target.id === 'country') {
    country = +e.target.value
    e.target.blur()
    render()
  }
  if (e.target.id === 'trainTemplate' || e.target.id === 'convert') updateBudget()
})
async function interact(b, e) {
  const action = b.dataset.do,
    k = b.dataset.key,
    id = room.seat,
    s = room.state,
    chosen = [...ids]
  const cmd = (type, extra = {}) => order({ type, ...extra })
  drawing = null
  switch (action) {
    case 'drawLine':
      moving = false
      drawing = +k
      break
    case 'deployLine':
    case 'clearLine':
      return cmd('frontline', {
        army: +k,
        line: action === 'clearLine' ? [] : s.players[id].armies.find((a) => a.id === +k).line,
      })
    case 'hide':
      ids.clear()
      moving = false
      view = null
      break
    case 'foreignView':
      country = +k
      view = 'diplomacy'
      break
    case 'foreign':
      return cmd(k, {
        target: country,
        name: $('allianceName')?.value.trim(),
        claims: [...document.querySelectorAll('[name=claim]:checked')].map((n) => +n.value),
        reparations: +($('reparations')?.value || 0),
      })
    case 'battle':
      selected = +k
      water = null
      view = 'battle'
      atlas.focus(map.land[selected])
      break
    case 'law':
      return cmd('law', { law: +k })
    case 'training':
      view = 'training'
      water = null
      break
    case 'train':
      return cmd('train', {
        template: +$('trainTemplate').value,
        parallel: +$('parallel').value,
        batches: +$('batches').value,
        priority: 1,
        at: selected,
        auto: $('auto').checked,
        name: $('trainName').value.trim(),
      })
    case 'queue': {
      const [job, action] = k.split('-')
      return cmd('queue', { id: +job, action, at: selected })
    }
    case 'convert':
      return cmd('convert', { ids: chosen, template: +$('convert').value })
    case 'army':
    case 'rename':
      if (!chosen.length) return message('请先框选部队')
      return form(
        action === 'army' ? '组建集团军' : '修改番号',
        '<label>名称<input required name="name" maxlength="20"></label>',
        '确定',
        (d) => cmd(action, { ids: chosen, name: d.name.trim() }),
      )
    case 'ungroup':
      return cmd('army', { ids: chosen, army: null })
    case 'unit':
      if (e.shiftKey) ids.delete(+k)
      else ids = new Set([+k])
      selected = s.divisions.find((u) => u.id === +k).at
      atlas.focus(map.land[selected])
      break
    case 'group':
    case 'all':
      return pickUnits(
        s.divisions.filter((u) => u.owner === id && (action === 'all' || u.army === +k)),
        e.shiftKey,
      )
    case 'stop':
      return cmd('stop', { ids: chosen })
    case 'target':
      moving = true
      break
    case 'patrol':
      return actions.patrol()
    case 'stateBuild': {
      const spot = map.land
        .filter(
          (r) =>
            r.state === map.land[selected].state &&
            s.cells[r.id].owner === id &&
            s.cells[r.id].factories < 3 &&
            !s.orders.some((o) => o.from === r.id),
        )
        .sort((a, b) => s.cells[a.id].factories - s.cells[b.id].factories)[0]
      if (!spot) return message('州内没有可用建设地点')
      return cmd('factory', { from: spot.id })
    }
    case 'factory':
    case 'fort':
      return cmd(action, { from: selected })
  }
  render()
}
$('armies').oncontextmenu = (e) => {
  const b = e.target.closest('[data-do=group]')
  if (!b) return
  e.preventDefault()
  order({ type: 'army', ids: [...ids], army: +b.dataset.key }).catch((e) => message(e.message))
}
document.addEventListener('keydown', (e) => {
  if (!room || modal.open || e.target.matches('input,select,textarea')) return
  const k = e.key.toLowerCase()
  if (/^[0-9]$/.test(k)) {
    e.preventDefault()
    if (e.ctrlKey) groups[k] = [...ids]
    else if (groups[k])
      pickUnits(room.state.divisions.filter((u) => groups[k].includes(u.id) && u.owner === room.seat))
  } else if (k === 'escape') {
    if (drawing !== null) {
      drawing = null
      render()
      return
    }
    ids.clear()
    view = null
    moving = false
    render()
  } else if (k === 'h' && ids.size)
    order({ type: 'stop', ids: [...ids] }).catch((e) => message(e.message))
  else if (k === ' ' && user === room.host) {
    e.preventDefault()
    if (!e.repeat) actions.play().catch((e) => message(e.message))
  } else if (['w', 'a', 's', 'd'].includes(k))
    atlas.pan((k === 'd') - (k === 'a'), (k === 's') - (k === 'w'))
})
function logs() {
  return room.state.logs
    .filter((l) => l.who === null || l.who === room.seat)
    .map((l) => `<div class="entry"><time>${date(l.day).slice(5)}</time>${escapeHTML(l.text)}</div>`)
}
async function order(order) {
  drawing = null
  const next = await api('order', { code: room.code, order })
  moving = false
  close()
  accept(next)
  message('指令已下达')
}
function menu() {
  show(
    '战局菜单',
    `<div class="identity">${icon('user')}${escapeHTML(user)} <small>${user === 'admin' ? '管理员' : '指挥官'}</small></div>
  <div class="grid">${btn('new', 'plus', '新建战局')}${btn('load', 'upload', '读取存档')}${room ? btn('save', 'save', '保存战局') + btn('lobby', 'users', '联机大厅') : btn('join', 'users', '加入房间')}
  ${btn('help', 'book', '作战手册')}${btn('password', 'lock', '修改密码')}${user === 'admin' ? btn('admin', 'users', '账号管理') : ''}${btn('logout', 'logout', '退出登录')}</div>
  ${room ? '<p>地图种子　' + escapeHTML(room.state.seed) + '</p>' : ''}`,
  )
}
function lobby() {
  const { seats, host, seat, state: s, code } = room
  show(
    '联机大厅',
    `<div class="row"><strong>房间码　${code}</strong>${btn('copy', 'copy', '复制房间码')}</div>
  <p>将房间码分享给已注册的指挥官。加入后接管一个 AI 阵营。</p>
  <div class="grid">${btn('new', 'plus', '新建战局')}${btn('join', 'users', '加入房间')}</div>
  <h3>真人 ${seats.filter(Boolean).length}　/　AI ${seats.filter((n) => !n).length}　/　共 ${seats.length} 席</h3>
  <div class="roster">${seats.map((name, id) => `<div class="row">${flag(id)}${nations[id]}<small>${stats(s, id).land} 省</small><span>${name ? escapeHTML(name) + (host === name ? ' · 房主' : '') : 'AI'}${id === seat ? ' (你)' : ''}</span></div>`).join('')}</div>
  ${btn('leave', 'logout', '离开当前房间', 'wide')}`,
  )
}
function form(title, content, submit, handler) {
  show(title, `<form id="action">${content}<button class="primary">${submit}</button></form>`)
  $('action').onsubmit = async (e) => {
    e.preventDefault()
    const button = e.target.querySelector('button')
    button.disabled = true
    try {
      await handler(Object.fromEntries(new FormData(e.target)))
    } catch (err) {
      message(err.message)
    } finally {
      button.disabled = false
    }
  }
}
function help() {
  show(
    '作战手册',
    `<h3>战役目标</h3><p>控制 60% 的陆地，或在第 365 天拥有最多省份。同分时依次比较师数和席位。房主可用空格暂停，1 至 5 档控制时间。</p>
 <h3>指挥</h3><p>左键点击或框选己方师，Shift 追加，右键移动或进攻。Shift 右键追加路径，H 停止，Esc 清空选择。中键拖动或 WASD 平移，滚轮缩放。Ctrl 加数字存组，数字键选组。右键底部集团军按钮可调入已选师。选择集团军后点击「绘制战线」，左键拖过相邻己方陆地，松开后全军分散布防。沿原路回拖可缩短，右键或 Esc 取消。</p>
 <h3>陆军兵牌</h3><p>兵牌左上角是所属国国旗。蓝色描边为己方，绿色为盟友，灰色为中立国，红色为交战国，金色外圈表示选中。师、营、连分别标注 XX、II、I。作战营最多的兵种决定军标，支援连只影响数值。多师驻扎时显示数量最多的军标，悬停可查看各兵种师数。</p>
 <h3>装备与补给</h3><p>选中部队查看实有装备与编制需求。强度取兵员与各类必需装备到位率中的最低值。打开「后勤」查看全国余缺，调整生产线补齐缺口。每天零点先补充全国补给和生产装备，再发放到部队与训练队列。每师开始走下一格时领取 2 点补给，登陆航程领取 4 点。缺补给时速度降至 20%，补足即恢复。鼠标悬停顶部资源可查看来源、用途与预测。</p>
 <h3>建设与动员</h3><p>点击省份建设工厂和工事。动员法案决定预备役上限，非核心人口按顺从度折算。驻军不足会增加抵抗。编制库可复制或修改模板，征募与部署页点选省份后加入队列。每国上限 120 师。</p>
 <h3>外交与战争</h3><p>准备战争目标 5 天后正式宣战。控制敌岸海格可在海军页发起登陆。战斗每 6 小时结算一次。出发地受到攻击时优先回防。战斗结束后在「战报」查看双方伤亡与装备损失、缴获。组织度耗尽将撤退，无路可退会被歼灭。核心胜利点剩余 25% 时投降。停战谈判可用战争分数索取领土和赔款。</p>
 <h3>联机</h3><p>管理员在账号管理创建用户。联机大厅可创建或加入 2 至 32 席战局，未认领席位由 AI 操作。保存后从菜单读档可建立新房间。</p>`,
  )
}
async function admin() {
  const names = await api('users')
  show(
    '账号管理',
    `<form id="issue"><label>新指挥官账号<input required name="name" minlength="2" maxlength="20" placeholder="输入用户名"></label><button class="primary">创建账号并生成初始密码</button></form>
  <h3>已有账号　${names.length}</h3><div class="roster">${names.map((n) => `<div class="row">${escapeHTML(n)}${n === 'admin' ? '<small>管理员</small>' : btn('reset', 'lock', '重置密码', 'flat', 'data-user="' + escapeHTML(n) + '"')}</div>`).join('')}</div>`,
  )
  $('issue').onsubmit = (e) => {
    e.preventDefault()
    issue('issue', e.target.elements.name.value).catch((err) => message(err.message))
  }
}
async function issue(type, name) {
  const result = await api(type, { name })
  show(
    '密码已生成',
    `<p>请安全地交给指挥官，此密码仅显示一次。</p><div class="secret">账号　${escapeHTML(name)}<br>密码　${result.password}</div>${btn('admin', 'back', '返回账号管理', 'wide')}`,
  )
}
async function save() {
  const data = await api('save', { code: room.code })
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob([JSON.stringify(data)], { type: 'application/json' }))
  a.download = '村口雄心-' + room.code + '-' + date(data.state.day) + '.json'
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 10000)
  message('战局存档已生成')
}
function load() {
  const input = document.createElement('input')
  input.type = 'file'
  input.accept = '.json'
  input.onchange = async () => {
    try {
      const file = input.files[0]
      if (file.size > 12000000) throw Error('存档过大')
      const save = JSON.parse(await file.text())
      if (!save?.version) throw Error('存档格式错误')
      openGame(await api('create', { save }))
    } catch (e) {
      message(e instanceof SyntaxError ? '存档格式错误' : e.message)
    }
  }
  input.click()
}
async function chooseSeat({ code }) {
  code = code.toUpperCase()
  const { joined, available } = await api('seats', { code })
  if (joined) return openGame(await api('join', { code }))
  if (!available.length) throw Error('没有可用的阵营席位')
  show(
    '选择阵营',
    available
      .map((id) =>
        btn(
          'seat',
          'army',
          flag(id) + nations[id],
          'wide',
          'data-code="' + escapeHTML(code) + '" data-id="' + id + '"',
        ),
      )
      .join(''),
  )
}
const speed = async (speed) => accept(await api('speed', { code: room.code, speed }))
const actions = {
  help,
  admin,
  save,
  load,
  menu,
  lobby,
  close,
  eye: (b) => {
    const pw = $('loginForm').password
    pw.type = pw.type === 'text' ? 'password' : 'text'
    b.innerHTML = icon(pw.type === 'text' ? 'hide' : 'eye')
    b.setAttribute('aria-label', pw.type === 'text' ? '隐藏密码' : '显示密码')
  },
  play: () => speed(room.speed ? 0 : 1),
  zoomIn: () => atlas.zoom(1.25),
  zoomOut: () => atlas.zoom(0.8),
  center: atlas.center,
  focus: () => {
    drawing = null
    moving = false
    water = null
    ids.clear()
    view = null
    selected = home().id
    atlas.focus(home())
    render()
  },
  logs: () => openReports({ room, map, api, show, logs, message }),
  patrol: () =>
    order({ type: 'fleet', zone: room.state.players[room.seat].fleet === water ? null : water }),
  copy: async () => {
    try {
      await navigator.clipboard.writeText(room.code)
      message('房间码已复制')
    } catch {
      message('房间码　' + room.code)
    }
  },
  join: () =>
    form(
      '加入房间',
      '<label>房间码<input required name="code" maxlength="6" minlength="6" placeholder="输入 6 位房间码"></label>',
      '选择阵营',
      chooseSeat,
    ),
  seat: async (b) => openGame(await api('join', { code: b.dataset.code, seat: +b.dataset.id })),
  new: () =>
    form(
      '新建战局',
      `<label>总阵营数（真人与 AI 合计）<input type="number" min="2" max="32" required value="7" name="count"></label>
    <label>地图种子<input name="seed" maxlength="48" placeholder="留空随机生成"></label>
    <p>你将成为房主，其他席位由 AI 暂时接管。原房间可凭房间码返回，无人访问 1 小时后关闭。</p>`,
      '创建战局',
      async (d) => openGame(await api('create', { seed: d.seed.trim(), count: Number(d.count) })),
    ),
  reset: (b) =>
    form(
      '重置密码',
      '<p>确认重置 ' + escapeHTML(b.dataset.user) + ' 的密码？该账号将在所有设备上退出登录。</p>',
      '生成新密码',
      () => issue('reset', b.dataset.user),
    ),
  leave: () =>
    form(
      '离开房间',
      '<p>你的席位将交给 AI。最后一人离开后战局会关闭，请先保存。</p>',
      '确认离开',
      async () => {
        await api('leave', { code: room.code })
        localStorage.removeItem(lastRoom())
        openGame(await api('create'))
      },
    ),
  password: () =>
    form(
      '修改密码',
      '<label>当前密码<input type="password" name="password" autocomplete="current-password" required></label><label>新密码<input type="password" name="next" required autocomplete="new-password" minlength="8" maxlength="128" placeholder="至少 8 位"></label>',
      '修改并重新登录',
      async (d) => {
        await api('password', d)
        signOut()
        message('密码已修改，请重新登录')
      },
    ),
  logout: async () => {
    await api('logout')
    signOut()
  },
}
document.addEventListener('click', async (e) => {
  const b = e.target.closest('button')
  if (!b) return
  const { act, layer, speed: v } = b.dataset
  try {
    if (b.dataset.view) return toggle(b.dataset.view)
    if (b.dataset.do) return await interact(b, e)
    if (b.dataset.panel) return panel(b.dataset.panel)
    if (layer !== undefined) {
      document.querySelectorAll('[data-layer]').forEach((el) => el.classList.toggle('active', el === b))
      atlas.layer(+layer)
    } else if (v !== undefined) await speed(+v)
    else if (Object.hasOwn(costs, act)) await order({ type: act, from: selected })
    else if (act) await actions[act](b)
  } catch (err) {
    message(err.message)
  }
})
$('loginForm').onsubmit = async (e) => {
  e.preventDefault()
  const btn = e.target.querySelector('.enter')
  btn.disabled = true
  try {
    const { name } = await api('login', Object.fromEntries(new FormData(e.target)))
    await enter(name)
  } catch (err) {
    message(err.message)
  } finally {
    btn.disabled = false
  }
}
api('me')
  .then(({ name }) => (name ? enter(name) : signOut()))
  .catch((err) => {
    signOut()
    message(err.message)
  })
