import { Card, CardTitle } from '@kirocrew/app-sdk/ui'
import { useCallback, useEffect, useState } from 'react'
import { useSndApi, StatusPill } from '../../shared/ui'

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
  const [openIdx, setOpenIdx] = useState<number | null>(null)

  const load = useCallback(() => {
    const qs = new URLSearchParams()
    if (op) qs.set('op', op)
    if (outcome) qs.set('outcome', outcome)
    if (table) qs.set('table', table)
    get(`/activity?${qs.toString()}`)
      .then((d) => { setEntries(d.entries ?? []); setOpenIdx(null) })
      .catch(() => { setEntries([]); setOpenIdx(null) })
  }, [get, op, outcome, table])

  useEffect(load, [load, reloadKey])

  return (
    <Card>
      <CardTitle>Activity log</CardTitle>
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
                              <div>
                                <div className="mb-1 text-muted">sys_id: <span className="font-mono">{e.sys_id || '—'}</span></div>
                                <div className="mb-1 text-muted">Request</div>
                                <pre className="overflow-x-auto rounded border border-border/50 bg-background/50 p-2 text-[11px]">{pretty(e.request)}</pre>
                              </div>
                              <div>
                                <div className="mb-1 text-muted">Response</div>
                                <pre className="overflow-x-auto rounded border border-border/50 bg-background/50 p-2 text-[11px]">{pretty(e.response)}</pre>
                              </div>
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
