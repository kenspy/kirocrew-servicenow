// Shared UI primitives reused across features.
import { useAppApi } from '@kirocrew/app-sdk'
import { useCallback } from 'react'

// The SDK validates the requested path against the manifest permissions.api allowlist,
// which lists /api/apps/servicenow/* — so pass the FULL path, not a bare one.
const BASE = '/api/apps/servicenow'

export function useSndApi() {
  const api = useAppApi()
  const get = useCallback((path: string) => api.get(`${BASE}${path}`), [api])
  const post = useCallback(
    (path: string, body: unknown) => api.post(`${BASE}${path}`, body),
    [api],
  )
  return { get, post }
}

export function StatusPill({ ok, label }: { ok: boolean; label: string }) {
  return (
    <span
      className={
        'inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium ' +
        (ok ? 'bg-green-500/15 text-green-500' : 'bg-red-500/15 text-red-500')
      }
    >
      <span className={'h-1.5 w-1.5 rounded-full ' + (ok ? 'bg-green-500' : 'bg-red-500')} />
      {label}
    </span>
  )
}

// A small pill showing a list count, placed next to a CardTitle.
export function CountBadge({ count }: { count: number }) {
  return (
    <span
      style={{ marginTop: '-12px' }}
      className="rounded bg-muted/30 px-2 py-0.5 text-[11px] font-medium text-muted"
    >
      {count}
    </span>
  )
}

export function PermBadges({ perms }: { perms: Record<string, boolean> }) {
  const ops = ['create', 'read', 'update', 'delete'] as const
  return (
    <div className="flex gap-1">
      {ops.map((op) => (
        <span
          key={op}
          title={op}
          className={
            'rounded px-1.5 py-0.5 text-[10px] font-mono uppercase ' +
            (perms?.[op] ? 'bg-blue-500/15 text-blue-400' : 'bg-muted/30 text-muted line-through')
          }
        >
          {op[0]}
        </span>
      ))}
    </div>
  )
}

// Per-instance connection status dot with a hover tooltip.
const STATE_COLOR: Record<string, string> = {
  connected: 'bg-green-500',
  read_disabled: 'bg-yellow-500',
  auth_failed: 'bg-red-500',
  error: 'bg-red-500',
  unknown: 'bg-gray-400',
}

export function StatusDot({ state, message }: { state?: string; message?: string }) {
  const color = STATE_COLOR[state ?? 'unknown'] ?? STATE_COLOR.unknown
  return (
    <span className="group relative inline-flex items-center">
      <span className={'h-2 w-2 rounded-full ' + color} />
      <span className="pointer-events-none absolute left-1/2 top-full z-10 mt-1 -translate-x-1/2 whitespace-nowrap rounded bg-black/80 px-2 py-1 text-[11px] text-white opacity-0 transition-opacity group-hover:opacity-100">
        {message || state || 'unknown'}
      </span>
    </span>
  )
}
