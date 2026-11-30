const GROUPS = ['tools', 'replies', 'setup', 'claude', 'hooks', 'mcp', 'plugins', 'messages', 'squadron', 'advisor', 'none']

const FIXED = {
  'Claude Code · system prompt, tools, MCP schemas': ['claude', 'startup'],
  'Claude Code · skill listing': ['claude', 'listing'],
  'Compaction summary': ['claude', 'compaction'],
  'Your setup (CLAUDE.md, memory, env)': ['setup', 'setup'],
  'Your messages': ['messages', 'messages'],
  Replies: ['replies', 'kept'],
  'Replies · generated': ['replies', 'generated'],
  Advisor: ['advisor', 'advisor'],
  'Not attributed': ['none', 'jumps'],
}

function groupOf(source) {
  const fixed = FIXED[source]
  if (fixed) return [fixed[0], { fixed: fixed[1] }]
  const [kind, ...rest] = source.split(' · ')
  const name = rest.join(' · ')
  if (kind === 'MCP') return [name.startsWith('squadron') ? 'squadron' : 'mcp', { name }]
  if (kind === 'Plugin') return ['plugins', { name }]
  if (kind === 'Tool') return ['tools', { name }]
  if (kind === 'Subagent') return ['tools', { name: source }]
  if (kind === 'Skill') return ['setup', { name: source }]
  if (kind === 'Hooks' || kind === 'Reminders') return ['hooks', { name }]
  return ['none', { name: source }]
}

const itemKey = (item) => ('fixed' in item ? `:${item.fixed}` : item.name)

const pad = (n) => String(n).padStart(2, '0')

const dayOf = (at) => `${at.getFullYear()}-${pad(at.getMonth() + 1)}-${pad(at.getDate())}`

const hourDate = (key) => new Date(key * 3_600_000)

const total = (h) => h.input + h.cache_write + h.cache_read + h.output + h.advisor

const add = (into, from) => {
  for (const [k, v] of Object.entries(from)) into[k] = (into[k] ?? 0) + v
}

function sum(hours, keep) {
  const t = { tokens: 0, cacheRead: 0, output: 0, turns: 0, days: new Set(), sources: new Map(), projects: {}, models: {}, contexts: [0, 0, 0, 0, 0], hours: Array(24).fill(0), calls: {} }
  for (const [key, h] of hours) {
    const at = hourDate(key)
    const day = dayOf(at)
    if (!keep(day)) continue
    const n = total(h)
    t.tokens += n
    t.cacheRead += h.cache_read
    t.output += h.output
    t.turns += h.turns
    t.days.add(day)
    t.hours[at.getHours()] += n
    h.contexts.forEach((v, i) => (t.contexts[i] += v))
    add(t.projects, h.projects)
    add(t.models, h.models)
    add(t.calls, h.calls)
    for (const [source, v] of Object.entries(h.sources)) {
      const [group, item] = groupOf(source)
      let items = t.sources.get(group)
      if (!items) t.sources.set(group, (items = new Map()))
      const k = itemKey(item)
      const cur = items.get(k)
      if (cur) cur.tokens += v
      else items.set(k, { item, tokens: v })
    }
  }
  return t
}

function daily(hours) {
  const days = {}
  for (const [key, h] of hours) {
    const d = (days[dayOf(hourDate(key))] ??= { tokens: 0, turns: 0 })
    d.tokens += total(h)
    d.turns += h.turns
  }
  return days
}

function lastDays(count, today = new Date()) {
  return Array.from({ length: count }, (_, i) => dayOf(new Date(today.getFullYear(), today.getMonth(), today.getDate() - count + 1 + i)))
}

const groupTotal = (t, g) => [...(t.sources.get(g)?.values() ?? [])].reduce((s, x) => s + x.tokens, 0)

const ranked = (t, g) => [...(t.sources.get(g)?.values() ?? [])].filter((x) => x.tokens > 0).sort((a, b) => b.tokens - a.tokens)

const nameOf = (p) => p.name ?? p.id.split('@')[0]

const uncalledPlugins = (t, installed) =>
  ranked(t, 'plugins').flatMap((x) => {
    const plugin = installed.find((p) => p.enabled && 'name' in x.item && nameOf(p) === x.item.name)
    return plugin && !t.calls[`Plugin · ${nameOf(plugin)}`] ? [{ ...x, plugin }] : []
  })

const unusedPlugins = (t, installed) => uncalledPlugins(t, installed).filter((x) => x.plugin.hooks === 0)
