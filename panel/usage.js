const PERIODS = [7, 30, 90]
const VIEWS = ['source', 'project', 'model', 'context', 'hour']
const COMPACT = 200_000

const state = { data: null, error: '', period: 30, day: null, view: 'source', more: '', hovered: null, width: 0, open: new Set() }

const root = document.getElementById('app')

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c])
const percent = (part, whole) => {
  const r = whole ? part / whole : 0
  return number(r, { style: 'percent', maximumFractionDigits: r < 0.1 ? 1 : 0 })
}
const cap = (s) => s[0].toUpperCase() + s.slice(1)
const dayLabel = (d) => date(new Date(`${d}T12:00:00`), { day: 'numeric', month: 'short' })
const itemLabel = (item) => ('fixed' in item ? t(`item${cap(item.fixed)}`) : item.name)
const groupLabel = (g) => t(`group${cap(g)}`)
const pressed = (on) => `aria-pressed="${on}"`

function derive() {
  const { data, period, day } = state
  const days = lastDays(period)
  const inPeriod = new Set(days)
  const perDay = data ? daily(data.hours) : {}
  const totals = data ? sum(data.hours, (d) => (day ? d === day : inPeriod.has(d))) : null
  const range = day ? [day, day] : [days[0], days.at(-1)]
  const within = (at) => {
    const d = dayOf(new Date(at * 1000))
    return d >= range[0] && d <= range[1]
  }
  return { days, perDay, totals, within }
}

function findingsOf(totals, bigs, unused) {
  const all = totals.tokens
  const long = totals.contexts[3] + totals.contexts[4]
  const tools = ranked(totals, 'tools')
  const toolSum = groupTotal(totals, 'tools')
  const hooks = ranked(totals, 'hooks')
  const advisor = groupTotal(totals, 'advisor')
  const advisorCalls = totals.calls['Tool · advisor'] ?? 0
  const bigSum = bigs.reduce((s, b) => s + b.tokens * b.rereads, 0)
  const compacts = state.data.compact_window === COMPACT
  return [
    {
      id: 'long',
      big: percent(long, all),
      small: tokens(long),
      title: t('longTitle'),
      text: t('longText', { share: percent(totals.contexts[4], all) }) + (compacts ? '' : ' ' + t('compactWhere', { n: tokens(COMPACT) })),
      show: long > 0,
    },
    {
      id: 'bigs',
      big: percent(bigSum, all),
      small: tokens(bigSum),
      title: t('bigsTitle', { count: bigs.length }),
      text: bigs[0] ? t('bigsText', { label: bigs[0].label, size: tokens(bigs[0].tokens), count: bigs[0].rereads }) : '',
      show: bigs.length > 0,
    },
    {
      id: 'advisor',
      big: percent(advisor, all),
      small: tokens(advisor),
      title: t('advisorTitle'),
      text: t('advisorText', { count: advisorCalls, each: tokens(advisorCalls ? advisor / advisorCalls : 0) }),
      show: advisor > 0,
      group: 'advisor',
    },
    {
      id: 'tools',
      big: percent(toolSum, all),
      small: tokens(toolSum),
      title: t('toolsTitle'),
      text: t('toolsText', { list: tools.slice(0, 2).map((x) => `${itemLabel(x.item)} ${percent(x.tokens, all)}`).join(', ') }),
      show: toolSum > 0,
      group: 'tools',
    },
    {
      id: 'hooks',
      big: percent(groupTotal(totals, 'hooks'), all),
      small: tokens(groupTotal(totals, 'hooks')),
      title: t('hooksTitle'),
      text: t('hooksText', { name: hooks[0] ? itemLabel(hooks[0].item) : '' }),
      show: hooks.length > 0,
      group: 'hooks',
    },
    {
      id: 'plugins',
      big: number(unused.length),
      small: t('pluginsUnit', { count: unused.length }),
      title: t('pluginsTitle'),
      text: `${t('pluginsText')} ${t('pluginsWhere')}`,
      show: unused.length > 0,
    },
  ].filter((f) => f.show)
}

function listOf(totals) {
  const { view } = state
  if (view === 'project' || view === 'model') {
    return Object.entries(view === 'project' ? totals.projects : totals.models)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 15)
  }
  if (view === 'context') {
    const edges = [50_000, 100_000, 200_000, 500_000]
    return totals.contexts.map((n, i) => [
      i === 0 ? t('contextUnder', { n: tokens(edges[0]) }) : i === 4 ? t('contextOver', { n: tokens(edges[3]) }) : t('contextBetween', { from: tokens(edges[i - 1]), to: tokens(edges[i]) }),
      n,
    ])
  }
  return totals.hours.map((n, h) => [date(new Date(2000, 0, 1, h), { hour: 'numeric' }), n]).filter(([, n]) => n > 0)
}

function chartOf(days, perDay) {
  const left = 48
  const height = 140
  const w = Math.max(state.width - left, 1)
  const values = days.map((d) => perDay[d]?.tokens ?? 0)
  const max = Math.max(...values, 1)
  const step = [1e5, 2e5, 5e5, 1e6, 2e6, 5e6, 1e7, 2e7, 5e7, 1e8, 2e8, 5e8, 1e9, 2e9, 5e9, 1e10].find((s) => max / s <= 5) ?? 1e10
  const top = Math.ceil(max / step) * step
  const band = w / days.length
  const gap = Math.max(1, Math.min(4, band * 0.25))
  const every = days.length > 40 ? 14 : days.length > 10 ? 7 : 1
  return {
    left,
    height,
    w,
    ticks: Array.from({ length: Math.round(top / step) + 1 }, (_, i) => i * step).map((v) => ({ v, y: height - (v / top) * height })),
    bars: days.map((d, i) => ({ d, x: left + i * band, band, h: (values[i] / top) * height, gap, label: (days.length - 1 - i) % every === 0 })),
  }
}

function chartView(chart) {
  const { day } = state
  if (!state.width) return ''
  const ticks = chart.ticks
    .map((tick) => `<line class="grid" x1="${chart.left}" x2="${chart.left + chart.w}" y1="${tick.y}" y2="${tick.y}" /><text class="axis" x="${chart.left - 8}" y="${tick.y + 4}" text-anchor="end">${tick.v ? tokens(tick.v) : '0'}</text>`)
    .join('')
  const bars = chart.bars
    .map((bar) => {
      const cls = ['bar', day === bar.d && 'on', day && day !== bar.d && 'off'].filter(Boolean).join(' ')
      const rect = bar.h > 0 ? `<rect class="${cls}" data-bar="${bar.d}" x="${bar.x + bar.gap / 2}" y="${chart.height - bar.h}" width="${bar.band - bar.gap}" height="${bar.h}" rx="${Math.min(3, (bar.band - bar.gap) / 2)}" />` : ''
      const hit = `<rect class="hit" role="button" tabindex="-1" aria-label="${esc(dayLabel(bar.d))}" data-day="${bar.d}" x="${bar.x}" y="0" width="${bar.band}" height="${chart.height}" />`
      const label = bar.label ? `<text class="axis" x="${bar.x + bar.band / 2}" y="${chart.height + 18}" text-anchor="middle">${esc(dayLabel(bar.d))}</text>` : ''
      return rect + hit + label
    })
    .join('')
  return `<svg viewBox="0 0 ${chart.left + chart.w} ${chart.height + 24}" role="img" aria-label="${esc(t('perDayTitle'))}">${ticks}${bars}</svg><div class="tip" hidden></div>`
}

function moreView(f, sessions, bigs, unused) {
  if (f.id === 'long') {
    return (
      `<div class="mini head"><span>${esc(t('conversation'))}</span><span>${esc(t('started'))}</span><span>${esc(t('turnsHead'))}</span><span>${esc(t('peak'))}</span><span>${esc(t('tokensHead'))}</span></div>` +
      sessions
        .map(
          (s) =>
            `<div class="mini"><span>${esc(s.title || t('untitled'))} <em>· ${esc(s.project)}</em></span><span>${esc(date(s.start * 1000, { day: 'numeric', month: 'short' }))}</span><span>${number(s.turns)}</span><span>${tokens(s.peak)}</span><span>${tokens(s.tokens)}</span></div>`,
        )
        .join('')
    )
  }
  if (f.id === 'bigs') {
    return (
      `<div class="mini head"><span>${esc(t('output'))}</span><span>${esc(t('size'))}</span><span>${esc(t('rereads'))}</span><span>${esc(t('project'))}</span><span>${esc(t('cost'))}</span></div>` +
      bigs
        .slice(0, 8)
        .map(
          (b) =>
            `<div class="mini"><span title="${esc(b.label)}">${esc(b.label)}</span><span>${tokens(b.tokens)}</span><span>× ${number(b.rereads)}</span><span class="dim">${esc(b.project)}</span><span>${tokens(b.tokens * b.rereads)}</span></div>`,
        )
        .join('')
    )
  }
  return unused.map((u) => `<div class="plug"><span class="dot g-plugins"></span><span class="grow">${esc(itemLabel(u.item))}</span><span class="num">${tokens(u.tokens)}</span></div>`).join('')
}

function findingView(f, sessions, bigs, unused) {
  const toggle = (label) => `<button class="btn-ghost" aria-expanded="${state.more === f.id}" data-more="${f.id}">${esc(label)}</button>`
  let acts = ''
  if (f.id === 'long') acts = (state.data.compact_window === COMPACT ? `<span class="done">${esc(t('compactsAt', { n: tokens(COMPACT) }))}</span>` : '') + toggle(t('longest'))
  else if (f.id === 'bigs') acts = toggle(t('showThem'))
  else if (f.id === 'plugins') acts = toggle(t('review'))
  else if (f.group) acts = `<button class="btn-ghost" data-reveal="${f.group}">${esc(t('showInBreakdown'))}</button>`
  return `<div class="finding">
    <div class="big">${esc(f.big)}<small>${esc(f.small)}</small></div>
    <div><h3>${esc(f.title)}</h3><p>${esc(f.text)}</p></div>
    <div class="acts">${acts}</div>
    ${state.more === f.id ? `<div class="more">${moreView(f, sessions, bigs, unused)}</div>` : ''}
  </div>`
}

function breakdownView(totals) {
  if (state.view !== 'source') {
    const list = listOf(totals)
    const max = Math.max(...list.map(([, n]) => n), 1)
    return list
      .map(
        ([name, n]) =>
          `<div class="row"><span></span><span class="dot plain"></span><span class="name">${esc(name)}</span><span class="bar"><i class="plain" style="width:${(100 * n) / max}%"></i></span><span class="num">${tokens(n)}</span><span class="pct">${percent(n, totals.tokens)}</span></div>`,
      )
      .join('')
  }
  const ordered = GROUPS.map((g) => [g, groupTotal(totals, g)])
    .filter(([, n]) => n > 0)
    .sort((a, b) => Number(a[0] === 'none') - Number(b[0] === 'none') || b[1] - a[1])
  const progress = `<div class="progress" aria-hidden="true">${ordered.map(([g, n]) => `<i class="g-${g}" style="width:${(100 * n) / totals.tokens}%"></i>`).join('')}</div>`
  const rows = ordered
    .map(([g, n]) => {
      const items = ranked(totals, g)
      const open = state.open.has(g)
      const row = `<button class="row" aria-expanded="${open}" data-group="${g}">
        <span class="chev${open ? ' on' : ''}" aria-hidden="true">▶</span>
        <span class="dot g-${g}"></span>
        <span class="name">${esc(groupLabel(g))}<small>${esc(
          items
            .slice(0, 3)
            .map((x) => itemLabel(x.item))
            .join(' · '),
        )}</small></span>
        <span class="bar"><i class="g-${g}" style="width:${(100 * n) / ordered[0][1]}%"></i></span>
        <span class="num">${tokens(n)}</span>
        <span class="pct">${percent(n, totals.tokens)}</span>
      </button>`
      if (!open) return row
      const nested = items
        .slice(0, 12)
        .map(
          (x) =>
            `<div class="row sub"><span class="name">${esc(itemLabel(x.item))}</span><span class="bar"><i class="g-${g}" style="width:${(100 * x.tokens) / items[0].tokens}%"></i></span><span class="num">${tokens(x.tokens)}</span><span class="pct">${percent(x.tokens, totals.tokens)}</span></div>`,
        )
        .join('')
      const more = items.length > 12 ? `<div class="row sub"><span class="name dim">${esc(t('more', { count: items.length - 12 }))}</span></div>` : ''
      return `${row}<div class="nested">${nested}${more}</div>`
    })
    .join('')
  return progress + rows
}

function bodyView(d) {
  const { totals, days, perDay, within } = d
  if (state.error) return `<p class="empty" role="alert">${esc(state.error)}</p>`
  if (!totals) return `<p class="empty">${esc(t('reading'))}</p>`
  const { day, data } = state
  const sessions = data.sessions.filter((s) => within(s.end) || within(s.start)).slice(0, 6)
  const bigs = data.bigs.filter((b) => within(b.at))
  const unused = unusedPlugins(totals, data.plugins ?? [])
  const findings = findingsOf(totals, bigs, unused)
  const third = day
    ? `<b>${number(totals.turns)}</b><span>${esc(t('turns'))}</span>`
    : `<b>${tokens(totals.tokens / Math.max(totals.days.size, 1))}</b><span>${esc(t('perDay'))}</span>`
  return `
    <div class="tiles">
      <div class="tile"><b>${tokens(totals.tokens)}</b><span>${esc(day ? t('tokensOn', { day: dayLabel(day) }) : t('tokensUsed'))}</span></div>
      <div class="tile"><b>${percent(totals.cacheRead, totals.tokens)}</b><span>${esc(t('fromCache'))}</span></div>
      <div class="tile">${third}</div>
      <div class="tile"><b>${tokens(totals.output)}</b><span>${esc(t('written'))}</span></div>
    </div>

    <section class="card">
      <div class="caps">
        ${esc(t('perDayTitle'))}
        ${
          day
            ? `<span class="chip">${esc(t('only', { day: dayLabel(day) }))}<button aria-label="${esc(t('clearDay'))}" data-clear>×</button></span>`
            : `<span class="hint">${esc(t('pickDay'))}</span>`
        }
      </div>
      <div class="chart">${chartView(chartOf(days, perDay))}</div>
    </section>

    ${
      findings.length
        ? `<section><div class="caps">${esc(t('standsOut'))}</div><div class="findings">${findings.map((f) => findingView(f, sessions, bigs, unused)).join('')}</div></section>`
        : ''
    }

    <section>
      <div class="caps">
        ${esc(t('whereItWent'))}
        <div class="segments" role="group" aria-label="${esc(t('groupBy'))}">
          ${VIEWS.map((v) => `<button ${pressed(state.view === v)} data-view="${v}">${esc(t(`by${cap(v)}`))}</button>`).join('')}
        </div>
      </div>
      <div class="rows">${breakdownView(totals)}</div>
      <p class="foot">${esc(t('foot'))}</p>
    </section>`
}

let perDayNow = {}

function render() {
  const d = derive()
  perDayNow = d.perDay
  const scroll = root.querySelector('.scroll')?.scrollTop ?? 0
  root.innerHTML = `
    <div class="top">
      <div>
        <h1>${esc(t('title'))}</h1>
        <span>${esc(t('subtitle', { count: d.days.filter((day) => d.perDay[day]).length }))}</span>
      </div>
      <div class="segments" role="group" aria-label="${esc(t('period'))}">
        ${PERIODS.map((n) => `<button ${pressed(state.period === n)} data-period="${n}">${esc(t('days', { count: n }))}</button>`).join('')}
      </div>
    </div>
    <div class="scroll">${bodyView(d)}</div>`
  root.querySelector('.scroll').scrollTop = scroll
  const chart = root.querySelector('.chart')
  if (chart && chart.clientWidth !== state.width) {
    state.width = chart.clientWidth
    render()
  }
}

function hover(day) {
  state.hovered = day
  for (const bar of root.querySelectorAll('.bar[data-bar]')) bar.classList.toggle('hot', bar.dataset.bar === day)
  const tip = root.querySelector('.tip')
  if (!tip) return
  tip.hidden = !day
  if (!day) return
  const hit = root.querySelector(`.hit[data-day="${day}"]`)
  const info = perDayNow[day]
  tip.style.left = `${Math.min(Number(hit?.getAttribute('x') ?? 0) + 12, state.width - 220)}px`
  tip.innerHTML = info
    ? `<b>${tokens(info.tokens)}</b> <span>· ${esc(dayLabel(day))} · ${esc(t('turnsCount', { count: info.turns }))}</span>`
    : `<span>${esc(dayLabel(day))} · ${esc(t('noActivity'))}</span>`
}

root.addEventListener('mouseover', (e) => {
  const hit = e.target.closest?.('.hit')
  if (hit && hit.dataset.day !== state.hovered) hover(hit.dataset.day)
})

root.addEventListener('mouseout', (e) => {
  if (e.target.closest?.('.hit') && !e.relatedTarget?.closest?.('.hit')) hover(null)
})

root.addEventListener('click', (e) => {
  const el = e.target.closest('[data-period],[data-view],[data-group],[data-more],[data-reveal],[data-clear],.hit')
  if (!el) return
  const ds = el.dataset
  if (ds.period) Object.assign(state, { period: Number(ds.period), day: null })
  else if (ds.view) state.view = ds.view
  else if (ds.group) state.open.has(ds.group) ? state.open.delete(ds.group) : state.open.add(ds.group)
  else if (ds.more) state.more = state.more === ds.more ? '' : ds.more
  else if ('clear' in ds) state.day = null
  else if (ds.day) {
    if (!perDayNow[ds.day]) return
    state.day = state.day === ds.day ? null : ds.day
  } else if (ds.reveal) {
    state.view = 'source'
    state.open.add(ds.reveal)
    render()
    requestAnimationFrame(() => root.querySelector('.rows')?.scrollIntoView({ behavior: 'smooth', block: 'center' }))
    return
  }
  const hovered = state.hovered
  render()
  if (hovered) hover(hovered)
})

new ResizeObserver(() => {
  const chart = root.querySelector('.chart')
  if (chart && chart.clientWidth !== state.width) render()
}).observe(root)

squadron.on((message) => {
  if (message?.type === 'stats') Object.assign(state, { data: message.stats, error: '' })
  else if (message?.type === 'error') state.error = message.error
  else return
  render()
})

render()
squadron.send({ type: 'ready' })
