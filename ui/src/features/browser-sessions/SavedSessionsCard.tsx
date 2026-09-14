import { useEffect, useState } from 'react'
import { Card, CardTitle } from '@kirocrew/app-sdk/ui'
import { useSndApi, CountBadge } from '../../shared/ui'

interface SavedSession {
  session_id: string
  agent: string
  instance: string
  created_at: string
  closed_at: string
  video_path: string | null
  screenshot_dir: string | null
}

type ExpandMode = 'video' | 'screenshots' | null

function duration(created_at: string, closed_at: string): string {
  const ms = new Date(closed_at).getTime() - new Date(created_at).getTime()
  const secs = Math.floor(ms / 1000)
  if (secs < 60) return `${secs}s`
  if (secs < 3600) return `${Math.floor(secs / 60)}m ${secs % 60}s`
  return `${Math.floor(secs / 3600)}h ${Math.floor((secs % 3600) / 60)}m`
}

function formatDate(iso: string): string {
  const d = new Date(iso)
  return d.toLocaleDateString() + ' ' + d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
}

function mediaUrl(path: string): string {
  return `/api/apps/servicenow/browser/sessions/media?path=${encodeURIComponent(path)}`
}

function ScreenshotGallery({ dir }: { dir: string }) {
  const { get } = useSndApi()
  const [paths, setPaths] = useState<string[]>([])
  const [selected, setSelected] = useState<string | null>(null)

  useEffect(() => {
    // Ask the backend to list PNGs in the screenshot dir
    get(`/browser/sessions/screenshots?dir=${encodeURIComponent(dir)}`)
      .then((d: any) => setPaths(d?.files ?? []))
      .catch(() => setPaths([]))
  }, [dir])

  if (paths.length === 0) {
    return <p className="text-xs text-muted p-2">No screenshots found in this session folder.</p>
  }

  return (
    <div className="p-2">
      {selected && (
        <div className="mb-2">
          <img
            src={mediaUrl(selected)}
            alt="screenshot"
            className="max-w-full rounded border border-border"
            style={{ maxHeight: 400 }}
          />
        </div>
      )}
      <div className="flex flex-wrap gap-1">
        {paths.map(p => (
          <img
            key={p}
            src={mediaUrl(p)}
            alt="thumb"
            onClick={() => setSelected(p === selected ? null : p)}
            className={`h-16 w-24 object-cover rounded border cursor-pointer transition-opacity ${p === selected ? 'border-blue-500 opacity-100' : 'border-border opacity-70 hover:opacity-100'}`}
          />
        ))}
      </div>
    </div>
  )
}

export function SavedSessionsCard() {
  const { get } = useSndApi()
  const [sessions, setSessions] = useState<SavedSession[]>([])
  // One panel open at a time across all rows (like activity log's openIdx).
  const [openSid, setOpenSid] = useState<string | null>(null)
  const [openMode, setOpenMode] = useState<ExpandMode>(null)

  useEffect(() => {
    get('/browser/sessions/history')
      .then((d: any) => setSessions(d?.sessions ?? []))
      .catch(() => setSessions([]))
  }, [])

  const toggle = (sid: string, mode: ExpandMode) => {
    if (openSid === sid && openMode === mode) {
      // Same button: collapse
      setOpenSid(null); setOpenMode(null)
    } else {
      // Different row or different mode: switch
      setOpenSid(sid); setOpenMode(mode)
    }
  }

  return (
    <Card>
      <div className="flex items-center justify-between mb-2">
        <CardTitle>
          Saved Sessions
          {sessions.length > 0 && <CountBadge count={sessions.length} />}
        </CardTitle>
      </div>

      {sessions.length === 0 ? (
        <p className="text-xs text-muted py-2">No saved browser sessions yet</p>
      ) : (
        <div className={openSid ? 'flex flex-col gap-1' : 'flex flex-col gap-1 max-h-80 overflow-y-auto snd-scroll'}>
          {openSid && (
            <button
              onClick={() => { setOpenSid(null); setOpenMode(null) }}
              className="self-start mb-1 px-2 py-0.5 rounded text-xs bg-muted/20 hover:bg-muted/40 transition-colors"
            >
              ← Back to all sessions
            </button>
          )}
          {(openSid ? sessions.filter(s => s.session_id === openSid) : sessions).map(s => (
            <div key={s.session_id} className="rounded border border-border/40 overflow-hidden">
              {/* Row */}
              <div className="flex items-center gap-2 px-2 py-1.5 text-xs">
                <span className="font-mono text-muted" title={s.session_id}>
                  {s.session_id.slice(0, 8)}
                </span>
                <span className="text-muted">·</span>
                <span className="text-muted">{s.agent}</span>
                <span className="text-muted">·</span>
                <span className="text-muted font-medium">{s.instance || '—'}</span>
                <span className="text-muted">·</span>
                <span className="text-muted" title={s.closed_at}>
                  {formatDate(s.closed_at)}
                </span>
                <span className="text-muted tabular-nums">
                  {duration(s.created_at, s.closed_at)}
                </span>
                <div className="ml-auto flex items-center gap-1">
                  {s.video_path && (
                    <button
                      onClick={() => toggle(s.session_id, 'video')}
                      className={`px-2 py-0.5 rounded text-xs transition-colors ${openSid === s.session_id && openMode === 'video' ? 'bg-blue-500/20 text-blue-400' : 'bg-muted/20 hover:bg-muted/40'}`}
                      title="Play session recording"
                    >
                      🎬
                    </button>
                  )}
                  {s.screenshot_dir && (
                    <button
                      onClick={() => toggle(s.session_id, 'screenshots')}
                      className={`px-2 py-0.5 rounded text-xs transition-colors ${openSid === s.session_id && openMode === 'screenshots' ? 'bg-blue-500/20 text-blue-400' : 'bg-muted/20 hover:bg-muted/40'}`}
                      title="View screenshots"
                    >
                      📸
                    </button>
                  )}
                </div>
              </div>

              {/* Video player */}
              {openSid === s.session_id && openMode === 'video' && s.video_path && (
                <div className="border-t border-border bg-black p-2 flex justify-center">
                  <video
                    src={mediaUrl(s.video_path)}
                    controls
                    style={{ maxWidth: '100%', maxHeight: 400, borderRadius: 4 }}
                  />
                </div>
              )}

              {/* Screenshot gallery */}
              {openSid === s.session_id && openMode === 'screenshots' && s.screenshot_dir && (
                <div className="border-t border-border">
                  <ScreenshotGallery dir={s.screenshot_dir} />
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </Card>
  )
}
