import { manifest } from './briefs.js'
import { kitDetails } from './logistics.js'
import { symbolSVG, divisionSymbol, affiliation } from './symbols.js'
import { laws, design, products } from '/engine/forces.js'
import {
  population,
  equipment,
  spec,
  readiness,
  templateOf,
  trainingDays,
} from '/engine/mobilization.js'
import { war, allied, relation, score, victory } from '/engine/diplomacy.js'
import { nations, terrain, terrainDefense } from '/engine/map.js'
import { battleInfo, forecast } from '/engine/combat.js'
import { clock } from '/engine/rules.js'
import { navalReport } from './command.js'
const button = (a, t, k = '', cls = '') =>
  '<button data-do="' + a + '" data-key="' + k + '" class="' + cls + '">' + t + '</button>'
const row = (a, b) => '<div class="datum"><span>' + a + '</span><b>' + b + '</b></div>'
const priorities = ['低', '普通', '高']
const progress = (text, n) =>
  '<div class="meter"><small>' +
  text +
  '</small><progress max="100" value="' +
  n +
  '"></progress>' +
  (n > 0 && n < 1 ? '&lt;1' : Math.floor(n)) +
  '%</div>'
const digits = (n) => n.toLocaleString('zh-CN')
const heading = (text) =>
  '<div class="drawerTitle"><h2>' + text + '</h2>' + button('hide', '×') + '</div>'
const templateList = (p) =>
  p.templates.map((t) => '<option value="' + t.id + '">' + t.name + '</option>').join('')
function training(s, p, map, at, id) {
  const jobs = p.queue
    .map((q) => {
      const t = templateOf(p, q),
        d = design(t.counts),
        avg = (fn) => (100 * q.recruits.reduce((n, u) => n + fn(u), 0)) / q.recruits.length
      const act = (a, t) => button('queue', t, q.id + '-' + a)
      return (
        '<article><h3 class="counterHeading">' +
        symbolSVG(divisionSymbol(t.counts), 'division', 'own', id) +
        t.name +
        ' × ' +
        q.recruits.length +
        '　剩余 ' +
        q.batches +
        ' 批</h3>' +
        row(
          (s.cells[q.at].owner === id ? map.land[q.at].name : '部署地失守') +
            ' · ' +
            (q.paused ? '暂停' : q.auto ? '自动部署' : '手动部署'),
          act('relocate', '改到所选省'),
        ) +
        progress(
          '人力',
          avg((u) => Math.min(1, u.men / d.people)),
        ) +
        progress(
          '装备',
          avg((u) => equipment(u, d)),
        ) +
        progress(
          '补给',
          avg((u) => Math.min(1, u.supply / d.supply)),
        ) +
        q.recruits
          .map((u, i) => progress('师 ' + (i + 1), u.progress) + kitDetails(p, u, d, q.paused))
          .join('') +
        '<div class="wrap">' +
        act('priority', '优先级 ' + priorities[q.priority]) +
        act('pause', q.paused ? '继续' : '暂停') +
        act('auto', q.auto ? '转手动' : '转自动') +
        act('deploy', '立即部署') +
        act('cancel', '取消训练') +
        '</div></article>'
      )
    })
    .join('')
  return (
    heading('征募与部署') +
    '<article><select id="trainTemplate">' +
    templateList(p) +
    '</select><div id="requirements"></div>' +
    '<div class="pair"><label>并行师数<input id="parallel" type="number" min="1" max="12" value="1"></label><label>重复批次<input id="batches" type="number" min="1" max="30" value="1"></label></div>' +
    '<input id="trainName" maxlength="20" placeholder="自定义番号前缀（可选）">' +
    row('部署地点', map.land[at].name + (s.cells[at].owner !== id ? ' · 非己方' : '')) +
    '<small>左键选择己方省份。训练达到 20% 可提前部署。</small><label class="inline"><input type="checkbox" id="auto" checked>训练完成后自动部署</label>' +
    button('train', '加入训练队列', '', 'primary') +
    '</article><h3>训练队列 · ' +
    p.queue.length +
    ' / 10</h3>' +
    (jobs || '<p>尚未安排训练</p>')
  )
}
export function requirements(p, key, id) {
  const t = p.templates.find((v) => v.id === key)
  if (!t) return ''
  const d = design(t.counts)
  return (
    '<div class="counterHeading">' +
    symbolSVG(divisionSymbol(t.counts), 'division', 'own', id) +
    d.detail +
    '</div>' +
    (d.needs.tank && !p.tech.includes('armor') ? '<small>研究装甲车辆后才能生产坦克。</small>' : '') +
    row('每师 ' + trainingDays(p, d) + ' 天', digits(d.people) + ' 人 · ' + d.supply + ' 补给') +
    '<small>' +
    Object.entries(d.needs)
      .filter(([, n]) => n)
      .map(([k, n]) => products[k].name + ' ' + n + ' / 库存 ' + p.stock[k])
      .join('　') +
    '</small>'
  )
}
function diplomatic(s, map, id, b) {
  const p = s.players[id],
    q = s.players[b],
    r = relation(s, id, b),
    w = r.war
  const action = (a, t) => button('foreign', t, a)
  const picker =
    '<select id="country">' +
    s.players
      .map((v, i) =>
        i === id
          ? ''
          : '<option value="' +
            i +
            '" ' +
            (i === b ? 'selected' : '') +
            '>' +
            nations[i] +
            (v.defeated ? ' · 已投降' : war(s, id, i) ? ' · 战争' : allied(s, id, i) ? ' · 盟友' : '') +
            '</option>',
      )
      .join('') +
    '</select>'
  let html =
    heading('外交事务') +
    picker +
    row(
      '国家关系',
      r.opinion +
        ' · ' +
        (q.defeated
          ? '已投降'
          : w
            ? '交战'
            : r.until > s.day
              ? '停战保护 ' + (r.until - s.day) + ' 天'
              : allied(s, id, b)
                ? '盟友'
                : '和平'),
    ) +
    row('对方持有核心胜利点', victory(s, map, b) + '%') +
    row('对方同盟', q.alliance || '无')
  if (q.defeated) return html
  if (w) {
    const o = w.offer,
      points = score(s, map, id, b)
    html +=
      '<article><h3>战争第 ' +
      (s.day - w.since + 1) +
      ' 天</h3>' +
      row('我方战争分数', points) +
      row('我方 / 敌方阵亡', w.loss[id] + ' / ' + w.loss[b]) +
      row('歼敌 / 损失师数', w.kills[id] + ' / ' + w.kills[b]) +
      '</article><h3>和平会议</h3>'
    if (o)
      return (
        html +
        '<p>' +
        nations[o.by] +
        '要求保留 ' +
        (o.claims.map((i) => map.land[i].name).join('、') || '零个省份') +
        '，索取 ' +
        o.reparations +
        ' 补给。</p>' +
        (o.by === id
          ? action('reject', '撤回议案')
          : action('accept', '接受停战') + action('reject', '拒绝'))
      )
    return (
      html +
      '<p>保留占领区每胜利点需 2 分，每 10 补给赔款需 1 分。未勾选的本次占领区归还，停战保护 30 天。</p>' +
      w.occupied
        .filter((i) => s.cells[i].owner === id && map.land[i].home === b)
        .map(
          (i) =>
            '<label class="inline"><input type="checkbox" id="claim' +
            i +
            '" name="claim" value="' +
            i +
            '">' +
            map.land[i].name +
            ' · ' +
            map.land[i].vp * 2 +
            ' 分</label>',
        )
        .join('') +
      '<label>索取补给<input id="reparations" type="number" min="0" max="1000" value="0"></label>' +
      action('offer', '提出停战')
    )
  }
  if (!allied(s, id, b) && r.until <= s.day) {
    html += '<article><h3>战争目标</h3>'
    html += !p.goal
      ? action('justify', '准备战争目标 · 5 天')
      : p.goal.target !== b
        ? '正在准备对 ' + nations[p.goal.target] + ' 的目标'
        : s.day >= p.goal.due
          ? action('declare', '正式宣战')
          : '还需 ' + (p.goal.due - s.day) + ' 天'
    if (p.goal?.target === b) html += action('withdrawGoal', '撤销目标')
    if (s.players.some((v, i) => allied(s, id, i) && war(s, i, b)))
      html += action('joinWar', '支援盟友参战')
    html += '</article>'
  }
  html +=
    action('improve', '改善关系 +15 · 10 补给') + '<h3>我方同盟 · ' + (p.alliance || '无') + '</h3>'
  if (!p.alliance)
    html +=
      '<input id="allianceName" placeholder="同盟名称" maxlength="20">' + action('found', '成立同盟')
  if (p.invite === b) html += action('joinAlliance', '接受入盟邀请')
  if (p.alliance && !q.alliance) html += action('invite', '邀请加入同盟')
  return html
}
function lawsView(s, map, id, p) {
  const n = population(s, map, id)
  return (
    heading('人口与动员') +
    row('控制区总人口', digits(n.total)) +
    row('法案上限（扣除阵亡）', digits(n.limit)) +
    row('已动员', digits(n.pool)) +
    row('现役 / 集训', digits(n.field) + ' / ' + digits(n.training)) +
    row('占领驻军需求', digits(n.garrison)) +
    row('累计阵亡', digits(p.dead)) +
    row('可用预备役', digits(n.available)) +
    '<h3>征兵法案</h3><p>每日最多新增总人口的 0.1%。下列代价会降低工业效率，延长训练周期。</p>' +
    laws
      .map((v, i) =>
        button(
          'law',
          (p.law === i ? '✓ ' : '') + v.name + '　' + v.rate + '%　代价 ' + v.penalty + '%',
          i,
          p.law === i ? 'active' : '',
        ),
      )
      .join('')
  )
}
function battles(s, map, b, id) {
  const badge = (u) => {
    const identity = affiliation(id === u.owner, allied(s, id, u.owner), war(s, id, u.owner))
    return symbolSVG(
      divisionSymbol(templateOf(s.players[u.owner], u).counts),
      'division',
      identity,
      u.owner,
    )
  }
  const info = battleInfo(s, map, b),
    { attack, defend, width, directions } = info
  const { offense, defense } = forecast(s, map, b, info)
  const trend = offense > defense * 1.1 ? '进攻占优' : defense > offense * 1.1 ? '防守占优' : '势均力敌'
  const side = (team, name, losses) =>
    '<article><h3>' +
    name +
    '</h3>' +
    row('战宽 / 预备队', team.used + ' / ' + team.reserve.length + ' 师') +
    row('人员损失', losses.men) +
    row('装备损失', manifest(losses.lost)) +
    row('缴获', manifest(losses.loot)) +
    team.line
      .map(
        (u) =>
          row(badge(u) + u.name, u.men + ' 人 · 组织 ' + Math.floor(u.org) + '%') +
          (u.owner === id ? kitDetails(s.players[id], u, spec(s, u)) : ''),
      )
      .join('') +
    '</article>'
  return (
    heading('战斗详情') +
    row(map.land[b.to].name, clock(s) - b.start + ' 小时') +
    row('进攻方向 / 可用宽度', directions + ' / ' + width) +
    row('当前火力对比', offense.toFixed(1) + ' / ' + defense.toFixed(1)) +
    row('预计战况', trend) +
    side(attack, '进攻 · ' + nations[b.actor], b.sides[0]) +
    side(defend, '防守 · ' + nations[b.defender], b.sides[1])
  )
}
export function drawer({ room, map, view, ids, selected, water, country }) {
  const { state: s, seat: id } = room,
    p = s.players[id],
    r = map.land[selected],
    c = s.cells[selected]
  if (view === 'training') return training(s, p, map, selected, id)
  if (view === 'law') return lawsView(s, map, id, p)
  if (view === 'diplomacy') return diplomatic(s, map, id, country)
  const battle = s.battles.find((b) => b.to === selected)
  if (view === 'battle' && battle) return battles(s, map, battle, id)
  if (water !== null)
    return (
      heading(map.water[water].name) +
      navalReport(s, map, water) +
      button('patrol', p.fleet === water ? '召回舰队' : '派遣舰队 · 10 补给')
    )
  const stack = s.divisions.filter((u) => u.at === selected),
    units = s.divisions.filter((u) => ids.has(u.id))
  let html = heading(units.length ? '选中 ' + units.length + ' 个师' : r.name)
  if (battle) html += button('battle', '查看进行中的战斗', selected, 'primary')
  if (units.length) {
    html +=
      '<small>右键移动或进攻 · Shift 追加 · H 停止</small><div class="wrap">' +
      button('stop', '停止') +
      button('army', '组建集团军') +
      button('ungroup', '移出集团军') +
      button('target', '指定目标') +
      '</div>' +
      '<div class="pair"><select id="convert">' +
      templateList(p) +
      '</select>' +
      button('convert', '转换编制') +
      '</div><div id="conversionHint"></div><div class="equipmentLabel">装备 · 实有 / 编制<button data-panel="logistics">全国库存与赤字</button></div>'
    const army = p.armies.find((a) => units.every((u) => u.army === a.id))
    if (army)
      html += `<div class="frontOrders"><b>${army.name} · ${army.line.length ? '战线 ' + army.line.length + ' 格' : '未设战线'}</b>
      <div class="wrap">${button('drawLine', army.line.length ? '重画战线' : '绘制战线', army.id)}${army.line.length ? button('deployLine', '重新布防', army.id) + button('clearLine', '清除战线', army.id) : ''}</div></div>`
    if (units.length === 1) html += button('rename', '修改番号')
    html += units
      .map((u) => {
        const d = spec(s, u)
        return (
          '<button class="unit" data-do="unit" data-key="' +
          u.id +
          '"><b>' +
          symbolSVG(divisionSymbol(templateOf(p, u).counts), 'division', 'own', id) +
          u.name +
          ' · ' +
          templateOf(p, u).name +
          '</b><small>' +
          map.land[u.at].name +
          ' · ' +
          u.men +
          ' / ' +
          d.people +
          ' 人' +
          (u.path.length ? ' → ' + map.land[u.path.at(-1)].name : '') +
          '</small>' +
          (u.path.length
            ? u.remaining === 0
              ? '<small>接敌中</small>'
              : u.supplied
                ? '<small>本段已补给 · 约 ' + Math.ceil(u.remaining / 5) + ' 小时抵达下一格</small>'
                : p.supply < (u.sea.length ? 4 : 2)
                  ? '<span class="short">补给不足 · 行军速度 20%</span>'
                  : '<small>本段待领补给</small>'
            : '') +
          progress('组织', u.org) +
          progress('强度', 100 * readiness(u, d)) +
          kitDetails(p, u, d) +
          '</button>'
        )
      })
      .join('')
  }
  const state = map.land.filter((v) => v.state === r.state)
  html +=
    '<article><h3>' +
    r.name +
    '　·　' +
    nations[c.owner] +
    '</h3>' +
    row(
      map.land[r.state].name + '州 · ' + state.length + ' 省',
      terrain[r.type] + (r.vp > 1 ? ' · 城市' : '') + ' +' + terrainDefense(r) + '%',
    ) +
    row('全州人口', digits(state.reduce((n, v) => n + s.cells[v.id].population, 0))) +
    row('本省人口', digits(c.population)) +
    row('胜利点 / 驻军', r.vp + ' / ' + stack.length + ' 师') +
    row('工厂 / 工事', c.factories + ' / ' + c.fort)
  const ours = state.filter((v) => s.cells[v.id].owner === id)
  html += row(
    '本州控制 / 己方工厂',
    ours.length + ' 省 / ' + ours.reduce((n, v) => n + s.cells[v.id].factories, 0) + ' 座',
  )
  if (ours.length) html += button('stateBuild', '州内择址建厂 · 90')
  if (c.owner !== r.home) html += row('抵抗 / 顺从', c.resistance + '% / ' + c.compliance + '%')
  if (c.owner !== id) html += button('foreignView', '对该国外交', c.owner)
  else {
    const job = s.orders.find((o) => o.from === selected)
    html += job
      ? '建设剩余 ' + (job.due - s.day) + ' 天'
      : '<div class="wrap">' + button('factory', '工厂 · 90') + button('fort', '工事 · 45') + '</div>'
    html += button('training', '在此部署新师')
  }
  return html + '</article>'
}
