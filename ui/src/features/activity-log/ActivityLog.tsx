import { Card, CardTitle } from '@kirocrew/app-sdk/ui'
import { useCallback, useEffect, useState } from 'react'
import { useSndApi, StatusPill, CountBadge } from '../../shared/ui'

interface Entry {
  instance: string
  tool: string
  op: string
  table: string
  sys_id: string
  scope: string
  update_set: string
  outcome: string
  timestamp: number
  evidence_ref?: string
  request?: Record<string, unknown>
  response?: Record<string, unknown>
}

const OPS = ['', 'create', 'update', 'delete']
const OUTCOMES = ['', 'success', 'failure']

export function ActivityLog({ reloadKey }: { reloadKey?: number }) {
  const { get } = useSndApi()
  const [entries, setEntries] = useState<Entry[]>([])
  const [op, setOp] = useState('')
  const [outcome, setOutcome] = useState('')
  const [table, setTable] = useState('')
  const [fromDate, setFromDate] = useState('')
  const [toDate, setToDate] = useState('')
  const [openIdx, setOpenIdx] = useState<number | null>(null)

  const load = useCallback(() => {
    const qs = new URLSearchParams()
    if (op) qs.set('op', op)
    if (outcome) qs.set('outcome', outcome)
    if (table) qs.set('table', table)
    // date inputs are YYYY-MM-DD (local); convert to unix seconds. `to` covers the whole day.
    if (fromDate) {
      const t = Date.parse(fromDate + 'T00:00:00')
      if (!Number.isNaN(t)) qs.set('since', String(Math.floor(t / 1000)))
    }
    if (toDate) {
      const t = Date.parse(toDate + 'T23:59:59')
      if (!Number.isNaN(t)) qs.set('until', String(Math.floor(t / 1000)))
    }
    get(`/activity?${qs.toString()}`)
      .then((d) => { setEntries(d.entries ?? []); setOpenIdx(null) })
      .catch(() => { setEntries([]); setOpenIdx(null) })
  }, [get, op, outcome, table, fromDate, toDate])

  useEffect(load, [load, reloadKey])

  return (
    <Card>
      <CardTitle>Activity log <CountBadge count={entries.length} /></CardTitle>
      <div className="mb-3 flex flex-wrap items-center gap-2 text-xs">
        <select value={op} onChange={(e) => setOp(e.target.value)} className="rounded border border-border bg-transparent px-2 py-1">
          {OPS.map((o) => <option key={o} value={o}>{o || 'all ops'}</option>)}
        </select>
        <select value={outcome} onChange={(e) => setOutcome(e.target.value)} className="rounded border border-border bg-transparent px-2 py-1">
          {OUTCOMES.map((o) => <option key={o} value={o}>{o || 'all outcomes'}</option>)}
        </select>
        <input
          value={table}
          onChange={(e) => setTable(e.target.value)}
          placeholder="filter table…"
          className="rounded border border-border bg-transparent px-2 py-1"
        />
        <label className="flex items-center gap-1 text-muted">from
          <input type="date" value={fromDate} onChange={(e) => setFromDate(e.target.value)}
            className="rounded border border-border bg-transparent px-2 py-1" />
        </label>
        <label className="flex items-center gap-1 text-muted">to
          <input type="date" value={toDate} onChange={(e) => setToDate(e.target.value)}
            className="rounded border border-border bg-transparent px-2 py-1" />
        </label>
        {(fromDate || toDate) && (
          <button type="button" onClick={() => { setFromDate(''); setToDate('') }}
            className="rounded border border-border px-2 py-1 text-muted hover:bg-muted/20">clear dates</button>
        )}
      </div>
      {entries.length === 0 ? (
        <p className="text-sm text-muted">No activity recorded yet.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="text-muted">
              <tr>
                <th className="py-1 pr-3 w-4"></th>
                <th className="py-1 pr-3">When</th>
                <th className="py-1 pr-3">Instance</th>
                <th className="py-1 pr-3">Op</th>
                <th className="py-1 pr-3">Table</th>
                <th className="py-1 pr-3">Scope</th>
                <th className="py-1 pr-3">Update set</th>
                <th className="py-1 pr-3">Outcome</th>
              </tr>
            </thead>
            <tbody>
              {entries.map((e, idx) => {
                const hasDetail = !!(e.request && Object.keys(e.request).length) ||
                                  !!(e.response && Object.keys(e.response).length)
                const isOpen = openIdx === idx
                return (
                  <>
                    <tr
                      key={idx}
                      className="cursor-pointer border-t border-border/50 hover:bg-muted/10"
                      onClick={() => setOpenIdx(isOpen ? null : idx)}
                      title="Click to view request / response payload"
                    >
                      <td className="py-1 pr-3 font-mono text-muted">{isOpen ? '▾' : '▸'}</td>
                      <td className="py-1 pr-3 font-mono">{fmt(e.timestamp)}</td>
                      <td className="py-1 pr-3">{e.instance}</td>
                      <td className="py-1 pr-3 font-mono">{e.op}</td>
                      <td className="py-1 pr-3 font-mono">{e.table}</td>
                      <td className="py-1 pr-3 font-mono">{short(e.scope)}</td>
                      <td className="py-1 pr-3 font-mono">{short(e.update_set)}</td>
                      <td className="py-1 pr-3"><StatusPill ok={e.outcome === 'success'} label={e.outcome} /></td>
                    </tr>
                    {isOpen && (
                      <tr key={`${idx}-detail`} className="border-t border-border/30 bg-muted/5">
                        <td></td>
                        <td colSpan={7} className="py-2 pr-3">
                          {hasDetail ? (
                            <div className="space-y-2">
                              <div className="mb-1 text-muted">sys_id: <span className="font-mono">{e.sys_id || '—'}</span></div>
                              <PayloadViewer label="Request" value={e.request} />
                              <PayloadViewer label="Response" value={e.response} />
                              <p className="text-[10px] text-muted">Sensitive fields are redacted before storage.</p>
                            </div>
                          ) : (
                            <p className="text-muted">No payload captured for this entry.</p>
                          )}
                        </td>
                      </tr>
                    )}
                  </>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  )
}

function fmt(ts: number) {
  if (!ts) return '—'
  return new Date(ts * 1000).toLocaleString()
}
function short(v: string) {
  return v ? v.slice(0, 8) + '…' : '—'
}
function pretty(v: unknown) {
  try {
    return JSON.stringify(v ?? {}, null, 2)
  } catch {
    return String(v)
  }
}

// Dependency-free JSON viewer: line-number gutter + soft-wrap (no horizontal
// scroll), a search box that filters/highlights matching lines, and an expand
// toggle (compact preview <-> full). No editor library — plain React/Tailwind.
const PREVIEW_LINES = 12

function PayloadViewer({ label, value }: { label: string; value: unknown }) {
  const [query, setQuery] = useState('')
  const [expanded, setExpanded] = useState(false)
  const text = pretty(value)
  const allLines = text.split('\n')
  const q = query.trim().toLowerCase()
  const matched = q
    ? allLines
        .map((line, i) => ({ line, n: i + 1 }))
        .filter((r) => r.line.toLowerCase().includes(q))
    : allLines.map((line, i) => ({ line, n: i + 1 }))
  const shown = expanded || q ? matched : matched.slice(0, PREVIEW_LINES)
  const truncated = !expanded && !q && matched.length > PREVIEW_LINES

  return (
    <div className="rounded border border-border/50 bg-background/50">
      <div className="flex items-center gap-2 border-b border-border/40 px-2 py-1 text-[11px]">
        <span className="text-muted">{label}</span>
        <span className="text-muted/60">{allLines.length} lines</span>
        <input
          value={query}
          onChange={(ev) => setQuery(ev.target.value)}
          placeholder="search…"
          className="ml-auto w-28 rounded border border-border/50 bg-transparent px-1.5 py-0.5"
        />
        <button
          type="button"
          onClick={() => setExpanded((x) => !x)}
          className="rounded border border-border/50 px-1.5 py-0.5 hover:bg-muted/20"
          title={expanded ? 'Collapse' : 'Expand'}
        >
          {expanded ? 'Collapse' : 'Expand'}
        </button>
      </div>
      <div className="max-h-80 overflow-y-auto font-mono text-[11px] leading-relaxed snd-scroll">
        {shown.length === 0 ? (
          <div className="px-2 py-1 text-muted">no matching lines</div>
        ) : (
          shown.map((r) => (
            <div key={r.n} className="flex">
              <span className="select-none border-r border-border/30 px-2 text-right text-muted/50" style={{ minWidth: '3ch' }}>{r.n}</span>
              <span className="whitespace-pre-wrap break-all px-2">{highlight(r.line, q)}</span>
            </div>
          ))
        )}
        {truncated && (
          <button
            type="button"
            onClick={() => setExpanded(true)}
            className="w-full px-2 py-1 text-left text-muted hover:bg-muted/20"
          >
            …{matched.length - PREVIEW_LINES} more lines — expand
          </button>
        )}
      </div>
    </div>
  )
}

function highlight(line: string, q: string) {
  if (!q) return line
  const idx = line.toLowerCase().indexOf(q)
  if (idx === -1) return line
  return (
    <>
      {line.slice(0, idx)}
      <mark className="bg-yellow-400/40">{line.slice(idx, idx + q.length)}</mark>
      {line.slice(idx + q.length)}
    </>
  )
}
