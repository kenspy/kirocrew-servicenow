import { Card, CardTitle } from '@kirocrew/app-sdk/ui'
import { useCallback, useEffect, useState } from 'react'
import { Plus } from 'lucide-react'
import { useSndApi, PermBadges, StatusDot, CountBadge } from '../../shared/ui'
import { InstanceForm, EditTarget } from './InstanceForm'

interface Instance {
  id: string
  name: string
  url: string
  active: boolean
  auth?: { kind?: string; client_id?: string }
  secret_masked?: string
  tester_username?: string
  tester_password_masked?: string
  evidence_path?: string
  privacy_mode?: boolean
  permissions: Record<string, boolean>
}

interface InstStatus { state?: string; message?: string }

export function InstanceSwitcher({ onSwitch }: { onSwitch?: () => void }) {
  const { get } = useSndApi()
  const [instances, setInstances] = useState<Instance[]>([])
  const [statuses, setStatuses] = useState<Record<string, InstStatus>>({})
  // null = form closed; {} = create mode; EditTarget (has id) = edit mode
  const [form, setForm] = useState<EditTarget | Record<string, never> | null>(null)

  const load = useCallback(() => {
    get('/instances').then((d) => setInstances(d.instances ?? [])).catch(() => setInstances([]))
    get('/instances/status')
      // Accept both the wrapped {statuses:{...}} envelope and a bare id->status map.
      .then((d) => setStatuses((d && d.statuses) ? d.statuses : (d ?? {})))
      .catch(() => setStatuses({}))
  }, [get])

  useEffect(load, [load])

  return (
    <div
      className={'flex flex-col ' + (form ? '' : 'h-full overflow-hidden')}
      style={form ? undefined : { maxHeight: '250px', height: '100%' }}
    >
      <Card>
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <CardTitle>Instances <CountBadge count={instances.length} /></CardTitle>
        </div>
        {!form && (
          <div className="group relative" style={{ marginTop: '-20px' }}>
            <button
              onClick={() => setForm({})}
              aria-label="Register an instance"
              className="flex h-6 w-6 items-center justify-center rounded border border-border hover:bg-muted/20"
            >
              <Plus size={14} />
            </button>
            <span className="pointer-events-none absolute right-0 top-full mt-1 whitespace-nowrap rounded bg-black/80 px-2 py-1 text-[11px] text-white opacity-0 transition-opacity group-hover:opacity-100">
              Register an instance
            </span>
          </div>
        )}
      </div>

      {form ? (
        <InstanceForm
          edit={'id' in form ? (form as EditTarget) : null}
          onClose={() => setForm(null)}
          onSaved={() => { load(); onSwitch?.() }}
        />
      ) : instances.length === 0 ? (
        <p className="text-sm text-muted">No instances registered yet.</p>
      ) : (
        <ul className="max-h-40 divide-y divide-border overflow-y-auto snd-scroll">
          {instances.map((i) => (
            <li key={i.id} className="flex items-center justify-between py-2">
              <button
                onClick={() => setForm({ id: i.id, name: i.name, url: i.url, active: i.active, auth_kind: i.auth?.kind, client_id: i.auth?.client_id, secret_masked: i.secret_masked, tester_username: i.tester_username, tester_password_masked: i.tester_password_masked, permissions: i.permissions, evidence_path: i.evidence_path, privacy_mode: i.privacy_mode })}
                className="min-w-0 flex-1 text-left hover:opacity-80"
                title="Edit this instance"
              >
                <div className="flex items-center gap-2">
                  <StatusDot state={statuses[i.id]?.state} message={statuses[i.id]?.message} />
                  <span className="font-medium">{i.name}</span>
                  {i.active && (
                    <span className="rounded-full bg-blue-500/15 px-2 py-0.5 text-[10px] font-medium text-blue-400">
                      ACTIVE
                    </span>
                  )}
                </div>
                <div className="truncate text-xs text-muted">{i.url}</div>
              </button>
              <div className="flex items-center gap-3">
                <PermBadges perms={i.permissions} />
              </div>
            </li>
          ))}
        </ul>
      )}
      </Card>
    </div>
  )
}
