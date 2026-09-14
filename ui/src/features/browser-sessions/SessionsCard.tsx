import { useEffect, useRef, useState } from 'react'
import { Card, CardTitle } from '@kirocrew/app-sdk/ui'
import { useSndApi, CountBadge } from '../../shared/ui'
import { BrowserStream } from './BrowserStream'

interface BrowserSession {
  session_id: string
  agent: string
  created_at: string
  current_url: string
  status: string
  stop_requested: boolean
  stream_port: number | null
}

function elapsed(created_at: string): string {
  const start = new Date(created_at).getTime()
  const secs = Math.floor((Date.now() - start) / 1000)
  if (secs < 60) return `${secs}s`
  if (secs < 3600) return `${Math.floor(secs / 60)}m ${secs % 60}s`
  return `${Math.floor(secs / 3600)}h ${Math.floor((secs % 3600) / 60)}m`
}

function StatusDot({ status }: { status: string }) {
  const color =
    status === 'active' ? 'bg-green-500' :
    status === 'idle'   ? 'bg-yellow-500' :
    'bg-gray-400'
  return <span className={`inline-block w-2 h-2 rounded-full ${color} mr-1`} title={status} />
}

export function SessionsCard() {
  const { get, post } = useSndApi()
  const [sessions, setSessions] = useState<BrowserSession[]>([])
  const [openSid, setOpenSid] = useState<string | null>(null)
  const [stopping, setStopping] = useState<Set<string>>(new Set())
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null)
  const [tick, setTick] = useState(0)  // force re-render every second for elapsed timer

  // Poll sessions every 5 seconds
  useEffect(() => {
    const fetchSessions = () => {
      get('/browser/sessions')
        .then((d: any) => {
          const updated: BrowserSession[] = d?.sessions ?? []
          setSessions(updated)
          // If the open session disappeared (stopped externally), collapse back
          setOpenSid(prev => prev && updated.some(s => s.session_id === prev) ? prev : null)
        })
        .catch(() => setSessions([]))
    }
    fetchSessions()
    const poll = setInterval(fetchSessions, 5_000)
    return () => clearInterval(poll)
  }, [])

  // Tick every second for elapsed timer
  useEffect(() => {
    const t = setInterval(() => setTick(n => n + 1), 1_000)
    return () => clearInterval(t)
  }, [])

  const stopSession = async (sid: string) => {
    setStopping(prev => new Set(prev).add(sid))
    try {
      await fetch(`/api/apps/servicenow/browser/sessions/${sid}`, { method: 'DELETE' })
      setSessions(prev => prev.filter(s => s.session_id !== sid))
      if (openSid === sid) setOpenSid(null)
    } catch (_) {}
    setStopping(prev => { const n = new Set(prev); n.delete(sid); return n })
  }

  return (
    <Card>
      <div className="flex items-center justify-between mb-2">
        <CardTitle>
          Active Sessions
          {sessions.length > 0 && <CountBadge count={sessions.length} />}
        </CardTitle>
      </div>

      {sessions.length === 0 ? (
        <p className="text-xs text-muted py-2">No active browser sessions</p>
      ) : (
        <div className={openSid ? 'flex flex-col gap-2' : 'flex flex-col gap-2 max-h-40 overflow-y-auto snd-scroll'}>
          {openSid && (
            <button
              onClick={() => setOpenSid(null)}
              className="self-start mb-1 px-2 py-0.5 rounded text-xs bg-muted/20 hover:bg-muted/40 transition-colors"
            >
              ← Back to all sessions
            </button>
          )}
          {(openSid ? sessions.filter(s => s.session_id === openSid) : sessions).map(s => (
            <div key={s.session_id} className="border border-border rounded-md overflow-hidden">
              {/* Session row */}
              <div className="flex items-center gap-2 px-3 py-2 text-xs">
                <StatusDot status={s.status} />
                <span className="font-mono text-muted" title={s.session_id}>
                  {s.session_id.slice(0, 8)}
                </span>
                <span className="text-muted">·</span>
                <span className="text-muted">{s.agent}</span>
                <span className="flex-1 truncate text-muted max-w-xs" title={s.current_url}>
                  {s.current_url || '—'}
                </span>
                <span className="text-muted tabular-nums">{elapsed(s.created_at)}</span>

                <div className="ml-auto flex items-center gap-1">
                <button
                  onClick={(e) => { e.stopPropagation(); e.preventDefault(); window.open('/api/apps/servicenow/session-view?id=' + s.session_id, '_blank', 'noopener,noreferrer'); }}
                  className="px-2 py-0.5 rounded text-xs bg-muted/20 hover:bg-muted/40 transition-colors"
                  title="Open live stream in a new tab"
                >
                  ↗
                </button>
                <button
                  onClick={() => setOpenSid(openSid === s.session_id ? null : s.session_id)}
                  className={`px-2 py-0.5 rounded text-xs transition-colors ${openSid === s.session_id ? 'bg-blue-500/20 text-blue-400' : 'bg-muted/20 hover:bg-muted/40'}`}
                  title={openSid === s.session_id ? 'Collapse stream' : 'View live stream'}
                >
                  {openSid === s.session_id ? '▾ Hide' : '▸ View'}
                </button>

                <button
                  onClick={() => stopSession(s.session_id)}
                  disabled={stopping.has(s.session_id)}
                  className="px-2 py-0.5 rounded text-xs bg-red-500/15 text-red-400 hover:bg-red-500/25 disabled:opacity-40 transition-colors"
                  title="Stop this browser session"
                >
                  ■ Stop
                </button>
                </div>
              </div>

              {/* Inline stream — full space when this is the only visible row */}
              {openSid === s.session_id && (
                <div className="border-t border-border bg-black flex justify-center py-2">
                  <BrowserStream sessionId={s.session_id} />
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </Card>
  )
}
