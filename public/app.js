import { openPanel, toolbar, navalReport } from './command.js'
import { design, equipped, cohorts, detach, tech } from '/engine/forces.js'
import { landingTargets, seaRoute, crossingDays } from '/engine/theater.js'
import { generate, nations, terrain, defense } from '/engine/map.js'
import { stats, costs, strength, attackValue, jobCost } from '/engine/game.js'
import { createAtlas, color } from './atlas.js'
import { icon } from './icons.js'

const $ = (id) => document.getElementById(id)
const escapeHTML = (s) =>
  String(s)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
const modal = $('modal')
const date = (d) => new Date(Date.UTC(1936, 0, 1 + d)).toISOString().slice(0, 10).replaceAll('-', '.')
const flag = (id) => `<span class="flag" style="--color:${color(id)}">${icon('star')}</span>`
const btn = (act, symbol, title, cls = '', extra = '') =>
  `<button type="button" class="${cls}" data-act="${act}" ${extra}>${icon(symbol)}${title}</button>`
let user,
  room,
  map,
  selected,
  water = null,
  moving = false,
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
      moving = 'landing'
      if (document.querySelector('[data-layer="3"]').classList.contains('active'))
        document.querySelector('[data-layer="0"]').click()
      atlas.focus(map.water[room.state.players[room.seat].fleet])
      render()
    },
  })
}
const atlas = createAtlas($('map'), select)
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
  const { seat, seats, state: s, host, speed, code } = room
  const army = stats(s, seat),
    me = s.players[seat]
  const own = user === host
  if (s.cells[selected].owner !== seat || s.winner !== null) moving = false
  $('nation').innerHTML = flag(seat) + nations[seat]
  $('resources').innerHTML = [
    ['users', '人力', me.people + 'K', '+' + Math.ceil(army.land / 4) + 'K'],
    ['factory', '工业', army.industry, ''],
    ['supply', '补给', me.supply, army.land ? '+' + (army.industry * 2 + 2) : ''],
  ]
    .map(
      ([i, label, v, d]) =>
        `<div title="${label} ${d ? '每日 ' + d : ''}">${icon(i)}<span><small>${label}</small><strong>${v}</strong> <em>${d}</em></span></div>`,
    )
    .join('')
  const disable = own && s.winner === null ? '' : 'disabled'
  $('clock').innerHTML =
    `<div><strong>${date(s.day)}</strong><small>${s.winner !== null ? '已结束' : speed ? '第 ' + (s.day + 1) + ' 日' : '已暂停'}${own ? '' : ' · 房主控时'}</small></div>
  <div class="speed">${btn('play', speed ? 'pause' : 'play', '', '', disable + ' aria-label="' + (speed ? '暂停' : '开始') + '" title="' + (speed ? '暂停' : '开始推进') + '"')}${[1, 2, 4].map((v) => `<button data-speed="${v}" class="${(speed || 1) === v ? 'active' : ''}" ${disable}>${v}×</button>`).join('')}</div>`
  $('room').innerHTML =
    `<button data-act="lobby"><b class="online"></b> 房间 <strong>${code}</strong> <span>${icon('users')} ${seats.filter(Boolean).length}/${seats.length}</span></button>`
  const c = s.cells[selected],
    p = map.land[selected],
    mine = c.owner === seat
  const job = s.orders.find((o) => o.from === selected && o.type !== 'move')
  const march = s.orders.find((o) => o.from === selected && o.type === 'move')
  const air = s.players.flatMap((a, i) =>
    a.air?.target === selected ? [nations[i] + ' ' + (a.air.mode === 'bomb' ? '轰炸' : '支援')] : [],
  )
  const landing = moving === 'landing'
  const targets = landing ? landingTargets(s, map, seat, selected).map((r) => r.id) : []
  if (landing && !targets.length) moving = false
  const active = mine && s.winner === null
  const desc = job
    ? costs[job.type].title + '中 · 还需 ' + (job.due - s.day) + ' 天'
    : '征募 · ' + design(me.template).name
  $('info').innerHTML = `
   <div class="scene terrain-${p.type}" style="--tint:${color(c.owner)}"><div>${flag(c.owner)}<span>${nations[c.owner]}</span></div>
     <h2>${p.name} ${p.capital === undefined ? '' : '<small>' + icon('star') + ' 首都</small>'}</h2>
     ${air.length ? '<small class="airTag">' + icon('air') + air.slice(0, 2).join(' / ') + '</small>' : ''}<small>${p.coast ? '沿海 · ' : ''}${terrain[p.type]}　·　地形防御 +${defense[p.type]}%</small>
   </div>
   <div class="metrics">${[
     ['army', '驻军', c.troops + ' 师'],
     ['factory', '工厂', c.factories + ' 座'],
     ['fort', '工事', 'Lv.' + c.fort],
   ]
     .map(([i, t, v]) => `<div>${icon(i)}${t}<strong>${v}</strong></div>`)
     .join('')}</div>
   <div class="orders">
   ${
     active
       ? `<h3>${desc}</h3>
   ${Object.entries(costs)
     .map(([key]) => {
       const j = jobCost(key, me.template)
       const max = key !== 'recruit' && c[j.field] >= 3
       const lacks = key === 'recruit' && !equipped(me, me.template)
       const label = lacks
         ? '装备不足'
         : max
           ? '已满级'
           : (j.people ? j.people + 'K 人力 · ' : '') + j.supply + ' 补给'
       return btn(
         key,
         key,
         j.title + '<small>' + label + '</small>',
         'job',
         `title="需要 ${j.days} 天，增加 ${j.amount} ${key === 'recruit' ? '个师' : key === 'fort' ? '级工事' : '座工厂'}" ${job || max || lacks || me.people < j.people || me.supply < j.supply ? 'disabled' : ''}`,
       )
     })
     .join('')}
   ${moving ? btn('cancel', 'close', '取消调动', 'primary') : btn('move', 'move', march ? '行军中 · ' + (march.due - s.day) + ' 天后抵达' : '调动部队', 'primary', march || c.troops < 2 || me.supply < 2 ? 'disabled' : '')}
   `
       : `<h3>守军情报</h3><p>防御战力 ${strength(c, p, s).toFixed(1)} · 工事防御 +${c.fort * 25}%</p>
   ${p.links.some((i) => s.cells[i].owner === seat && s.cells[i].troops > 1) && s.winner === null ? btn('attack', 'move', '选择进攻部队', 'primary') : btn('focus', 'target', '返回我方领土')}`
   }
   </div>`
  if (water !== null) {
    const tile = map.water[water]
    const active = me.fleet === water
    $('info').innerHTML =
      `<div class="scene marine"><div>${icon('anchor')} 海洋地块</div><h2>${tile.name}</h2>
      <small>${tile.shores.length ? '沿岸水域' : '远洋水域'}　·　${active ? '我方巡逻中' : '可部署舰队'}</small></div>
      <div class="orders marineOrders"><h3>海上情报</h3>${navalReport(s, map, water)}
      ${btn('patrol', 'anchor', active ? '召回舰队' : '派遣舰队 · 10 补给', 'primary', s.winner !== null ? 'disabled' : '')}
      ${btn('backland', 'back', '返回 ' + p.name)}
      </div>`
  }
  $('journal').innerHTML =
    `<h3>${icon('log')}战地日志 <button class="flat" data-act="logs">全部 ${icon('arrow')}</button></h3><div>${logs().slice(0, 5).join('')}</div>`
  const notice = $('notice')
  notice.hidden = false
  if (s.winner !== null) notice.textContent = nations[s.winner] + ' 赢得战役'
  else if (moving === 'landing') notice.textContent = '选择金色标示的敌方海岸登陆'
  else if (moving) notice.textContent = '请选择相邻省份进行增援或进攻'
  else if (!army.land && !army.army) notice.textContent = '你的阵营已覆灭，正在观战'
  else if (!speed) notice.innerHTML = own ? btn('play', 'play', '开始推进', 'flat') : '等待房主开始推进'
  else notice.hidden = true
  const research = $('departments').querySelector('[data-panel="research"]')
  research.title = me.research
    ? tech[me.research.key].name + ' · 剩余 ' + (me.research.due - s.day) + ' 天'
    : '研究槽空闲'
  research.classList.toggle('idle', !me.research && me.tech.length < Object.keys(tech).length)
  atlas.update(s, selected, moving, targets, water)
}
function logs() {
  return room.state.logs
    .filter((l) => l.who === null || l.who === room.seat)
    .map((l) => `<div class="entry"><time>${date(l.day).slice(5)}</time>${escapeHTML(l.text)}</div>`)
}
function select(id, marine = false) {
  if (marine) {
    if (moving) return message('请先完成或取消当前调动')
    water = id
    render()
    return
  }
  water = null
  if (!moving) {
    selected = id
    render()
    return
  }
  if (moving === 'landing') {
    if (!landingTargets(room.state, map, room.seat, selected).some((r) => r.id === id))
      return message('请选择有制海权的目标海岸')
    return movement(selected, id, true)
  }
  if (!map.land[selected].links.includes(id)) return message('只能向高亮的相邻省份行军')
  movement(selected, id)
}
function movement(from, to, landing = false) {
  const { seat, state: s } = room,
    me = s.players[seat],
    c = s.cells[from],
    dest = s.cells[to],
    region = map.land[to]
  const days = landing ? crossingDays(seaRoute(map, from, me.fleet)) : region.type === 2 ? 3 : 2
  const rate = landing ? 4 : 2
  const max = Math.min(
    c.troops - 1,
    Math.floor(me.supply / rate),
    landing ? me.stock.transport * 2 : Infinity,
  )
  if (max < 1) return message('部队、运输船或补给不足')
  const units = cohorts(c)
  show(
    landing ? '跨海登陆' : dest.owner === seat ? '增援部队' : '发起进攻',
    `<form id="moveForm"><h3>${map.land[from].name} → ${region.name}</h3>
    <p>目标防御 ${strength(dest, region, s).toFixed(2)} · 预计 ${days} 天后抵达</p>
    <label>调动编制<select name="template"><option value="">自动 · 优先进攻战力高的师</option>
    ${Object.entries(units)
      .map(
        ([k, n]) =>
          '<option value="' +
          k +
          '">' +
          design(k).name +
          ' · ' +
          design(k).detail +
          ' × ' +
          n +
          '</option>',
      )
      .join('')}</select></label>
    <label>调动师数（每师消耗 ${rate} 补给）<input type="number" required name="amount" min="1" max="${max}" value="${max}"></label><p id="estimate"></p>
    <button class="primary">确认调动</button></form>`,
  )
  const f = $('moveForm')
  function estimate() {
    const amount = f.amount.valueAsNumber,
      template = f.template.value || undefined
    const value = attackValue(
      s,
      {
        actor: seat,
        amount,
        to,
        landing,
        units: detach(c, amount, template),
      },
      region,
    )
    $('estimate').textContent = f.amount.validity.valid
      ? '当前进攻战力 ' +
        value.toFixed(2) +
        ' · 补给 ' +
        amount * rate +
        (landing ? ' · 运输船 ' + Math.ceil(amount / 2) : '')
      : '最多可调动 ' + f.amount.max + ' 师'
  }
  f.template.onchange = () => {
    f.amount.max = Math.min(max, units[f.template.value] || max)
    f.amount.value = f.amount.max
    estimate()
  }
  f.amount.oninput = estimate
  estimate()
  f.onsubmit = (e) => {
    e.preventDefault()
    order({
      type: 'move',
      from,
      to,
      amount: f.amount.valueAsNumber,
      template: f.template.value || undefined,
      landing,
    }).catch((err) => message(err.message))
  }
}
async function order(order) {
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
    `<article>
   <h3>01　赢得战役</h3><p>控制至少 60% 的省份即可获胜。第 365 天按省份数、总兵力依次排名，仍相同则席位靠前者胜。</p>
   <h3>02　推进时间</h3><p>房主点击播放或倍速开始。1 倍速每 3 秒推进一天，暂停时仍可下令。点击省份查看详情，拖动地图或用滚轮缩放。点击左下角小地图快速定位，点击右下角准星查看全图。</p>
   <h3>03　建设与动员</h3><p>每四省每日提供 1K 人力，向上取整。每个阵营每天获得 2 补给，每座工厂另产 2 补给。每批征募 3 个师，按编制训练 2 至 6 天，工厂需 5 天，工事需 3 天。每省同时只能进行一项生产，被攻占时取消。</p>
   <h3>04　进攻与增援</h3><p>选择己方省份，点击调动部队，再选择相邻省。每省至少留守 1 个师，每师消耗 2 补给。行军需 2 天，进入山地需 3 天。进攻战力必须超过防御战力才能占领。每级工事增加 25% 防御，地形加成另计。同日命令按下达顺序结算。</p>
   <h3>05　生产、编制和研究</h3><p>在生产页为装备分配工厂，在编制页逐格编入 3 至 25 个营，另有 5 个不同类型的支援连槽位。作战营的总宽度决定基础征募补给。征募时立即扣除装备并锁定模板。每次可研究一项科技，完成后永久生效。</p>
   <h3>06　空军和海军</h3><p>选择省份后，在空军页派遣航空队支援或轰炸。点击海洋地块可查看沿岸省份并派遣舰队巡逻。控制目标海岸相邻的海格后，选择己方沿海省份，在海军页发起跨海登陆。海空交战每两天结算一次。战力相同时双方都不能取得控制权。</p>
   <h3>07　联机与存档</h3><p>由管理员在右上角战局菜单的「账号管理」中创建账号。首次启动服务时，可在终端查看管理员 admin 的初始密码。房主新建战局时可选择 2 至 32 个阵营，空位由 AI 操作。朋友登录同一服务器后，在联机大厅输入房间码。</p><p>保存战局会下载 JSON 文件。读取存档将建立新房间，恢复保存者席位，其他人可重新加入并选择原阵营。服务关闭前请保存。</p></article>`,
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
      if (file.size > 1000000) throw Error('存档过大')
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
    moving = false
    water = null
    selected = home().id
    atlas.focus(home())
    render()
  },
  logs: () => show('战地日志', logs().join('') || '<p>暂无新战报</p>'),
  patrol: () =>
    order({ type: 'fleet', zone: room.state.players[room.seat].fleet === water ? null : water }),
  backland: () => {
    water = null
    atlas.focus(map.land[selected])
    render()
  },
  move: () => {
    moving = true
    render()
  },
  cancel: () => {
    moving = false
    render()
  },
  attack: () => {
    const { seat, state: s } = room
    const candidates = map.land[selected].links.filter(
      (i) =>
        s.cells[i].owner === seat &&
        s.cells[i].troops > 1 &&
        !s.orders.some((o) => o.type === 'move' && o.from === i),
    )
    show(
      '选择进攻部队',
      candidates
        .map((i) =>
          btn(
            'source',
            'army',
            map.land[i].name + ' · ' + s.cells[i].troops + ' 师',
            'wide',
            'data-id="' + i + '"',
          ),
        )
        .join('') || '<p>相邻部队均在行军中</p>',
    )
  },
  source: (b) => movement(+b.dataset.id, selected),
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
