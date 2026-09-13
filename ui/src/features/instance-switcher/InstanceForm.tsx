import { useState } from 'react'
import { useSndApi } from '../../shared/ui'

export interface EditTarget {
  id: string
  name: string
  url: string
  active?: boolean
  auth_kind?: string
  client_id?: string
  secret_masked?: string
  tester_username?: string
  tester_password_masked?: string
  permissions: Record<string, boolean>
}

const SECRET_MASK = '***************'

interface Props {
  edit?: EditTarget | null   // null/undefined = create mode
  onClose: () => void
  onSaved: () => void
}

const OPS = ['create', 'read', 'update', 'delete'] as const

export function InstanceForm({ edit, onClose, onSaved }: Props) {
  const { post } = useSndApi()
  const isEdit = !!edit
  const [form, setForm] = useState({
    name: edit?.name ?? '', url: edit?.url ?? '', auth_kind: edit?.auth_kind ?? 'client_credentials',
    client_id: edit?.client_id ?? '',
    // Show the mask for whichever secret the saved instance has, so a set secret
    // reads as "••••" rather than blank. Unchanged mask = keep existing on save.
    client_secret: edit?.auth_kind !== 'basic' ? (edit?.secret_masked ?? '') : '',
    username: '',
    password: edit?.auth_kind === 'basic' ? (edit?.secret_masked ?? '') : '',
    // Impersonator (browser-lane) credential — separate from the auth secret above.
    tester_username: edit?.tester_username ?? '',
    tester_password: edit?.tester_password_masked ?? '',
    // Evidence folder for browser-lane test artifacts (videos + screenshots).
    evidence_path: (edit as any)?.evidence_path ?? '',
    // Privacy mode: blur PII in the live stream / video / screenshots.
    privacy_mode: (edit as any)?.privacy_mode ?? false,
  })
  const [tab, setTab] = useState<'connection' | 'impersonator' | 'settings'>('connection')
  const [perms, setPerms] = useState<Record<string, boolean>>(
    edit?.permissions ?? { read: true, create: false, update: false, delete: false },
  )
  const [test, setTest] = useState<{ ok?: boolean; message?: string } | null>(null)
  const [busy, setBusy] = useState(false)
  const set = (k: string, v: string) => setForm((f) => ({ ...f, [k]: v }))
  const [revealed, setRevealed] = useState<Record<string, boolean>>({})

  // Strip any secret field still holding the unchanged mask, so the mask is never
  // submitted as a real value (backend then keeps the existing secret).
  const payloadForm = () => {
    const f = { ...form }
    if (f.client_secret === SECRET_MASK) f.client_secret = ''
    if (f.password === SECRET_MASK) f.password = ''
    if (f.tester_password === SECRET_MASK) f.tester_password = ''
    return f
  }

  const testConn = async () => {
    setBusy(true); setTest(null)
    const base = payloadForm()
    const payload = isEdit && edit ? { ...base, id: edit.id } : base
    try { setTest(await post('/instances/test', payload)) }
    catch (e) { setTest({ ok: false, message: String(e) }) }
    finally { setBusy(false) }
  }

  const save = async () => {
    setBusy(true)
    try {
      const f = payloadForm()
      if (isEdit && edit) {
        // rename if the label changed (id is the stable key; secrets untouched)
        if (f.name.trim() && f.name !== edit.name) {
          await post('/instances/rename', { id: edit.id, name: f.name.trim() })
        }
        await post('/instances/permissions', { id: edit.id, ...perms })
        // always persist connection fields (url / auth kind / client id) in place,
        // keyed by the stable id. Blank secret fields are omitted server-side, so
        // existing secrets are kept when the user did not retype them. (Sending
        // this unconditionally fixes url/auth-only edits that changed no secret.)
        await post('/instances', { ...f, id: edit.id, permissions: perms })
        // persist the impersonator credential separately (dedicated route so it
        // never entangles with the auth secret). Username always sent; password
        // only if the user typed a new value (mask already stripped).
        if (f.tester_username !== (edit.tester_username ?? '') || f.tester_password) {
          await post('/instances/tester-credential', {
            id: edit.id,
            tester_username: f.tester_username,
            tester_password: f.tester_password,
          })
        }
        // persist evidence folder setting (always — blank clears it)
        await post('/instances/evidence-path', {
          id: edit.id,
          evidence_path: f.evidence_path,
        })
        // persist privacy mode toggle
        await post('/instances/privacy-mode', {
          id: edit.id,
          enabled: f.privacy_mode,
        })
      } else {
        // New instances are registered INACTIVE — the user activates deliberately
        // once the instance is configured and its token verified. tester_* fields
        // in the payload are persisted by the register route.
        await post('/instances', { ...f, permissions: perms })
      }
      onSaved(); onClose()
    } catch (e) { setTest({ ok: false, message: 'Save failed: ' + String(e) }) }
    finally { setBusy(false) }
  }

  const deactivate = async () => {
    if (!edit) return
    setBusy(true)
    try {
      await post('/instances/deactivate', {})
      onSaved(); onClose()
    } catch (e) { setTest({ ok: false, message: 'Deactivate failed: ' + String(e) }) }
    finally { setBusy(false) }
  }

  const setActive = async () => {
    if (!edit) return
    setBusy(true)
    try {
      await post('/instances/active', { id: edit.id })
      onSaved(); onClose()
    } catch (e) { setTest({ ok: false, message: 'Set active failed: ' + String(e) }) }
    finally { setBusy(false) }
  }

  const clearTester = async () => {
    if (!edit) return
    setBusy(true)
    try {
      await post('/instances/tester-credential/clear', { id: edit.id })
      setForm((f) => ({ ...f, tester_username: '', tester_password: '' }))
      setTest({ ok: true, message: 'Impersonator credential cleared.' })
    } catch (e) { setTest({ ok: false, message: 'Clear failed: ' + String(e) }) }
    finally { setBusy(false) }
  }

  const del = async () => {
    if (!edit) return
    if (!confirm(`Delete instance "${edit.name}"? Its stored secrets are removed too.`)) return
    setBusy(true)
    try {
      await post('/instances/delete', { id: edit.id })
      onSaved(); onClose()
    } catch (e) { setTest({ ok: false, message: 'Delete failed: ' + String(e) }) }
    finally { setBusy(false) }
  }

  const field = (k: keyof typeof form, label: string, type = 'text', ro = false) => (
    <label className="block text-xs">
      <span className="text-muted">{label}</span>
      <input
        type={type} value={form[k]} readOnly={ro}
        onChange={(e) => set(k, e.target.value)}
        className={'mt-0.5 w-full rounded border border-border bg-transparent px-2 py-1 ' + (ro ? 'opacity-60' : '')}
      />
    </label>
  )

  // Field whose value is masked by default with an eye toggle to reveal it.
  const maskedField = (k: keyof typeof form, label: string) => {
    const show = !!revealed[k as string]
    return (
      <label className="block text-xs">
        <span className="text-muted">{label}</span>
        <div className="relative mt-0.5">
          <input
            type={show ? 'text' : 'password'}
            value={form[k]}
            onChange={(e) => set(k, e.target.value)}
            className="w-full rounded border border-border bg-transparent px-2 py-1 pr-8"
          />
          <button
            type="button"
            tabIndex={-1}
            onClick={() => setRevealed((r) => ({ ...r, [k as string]: !r[k as string] }))}
            title={show ? 'Hide' : 'Show'}
            className="absolute inset-y-0 right-0 flex items-center px-2 text-muted hover:text-foreground"
          >
            {show ? '🙈' : '👁'}
          </button>
        </div>
      </label>
    )
  }

  return (
    <div className="rounded-md border border-border p-3">
      <div className="mb-2 flex items-center justify-between">
        <span className="text-xs font-semibold">{isEdit ? `Edit ${edit!.name}` : 'Register instance'}</span>
        {isEdit && edit?.active && (
          <button
            type="button"
            disabled={busy}
            onClick={deactivate}
            className="rounded border border-border px-2 py-0.5 text-[11px] hover:bg-muted/20 disabled:opacity-50"
          >
            Deactivate
          </button>
        )}
        {isEdit && !edit?.active && (
          <button
            type="button"
            disabled={busy}
            onClick={setActive}
            className="rounded border border-border px-2 py-0.5 text-[11px] hover:bg-muted/20 disabled:opacity-50"
          >
            Set active
          </button>
        )}
      </div>
      <div className="mb-2 flex gap-1 border-b border-border">
        <button
          type="button"
          onClick={() => setTab('connection')}
          className={'px-2 py-1 text-xs ' + (tab === 'connection' ? 'border-b-2 border-blue-500 text-foreground' : 'text-muted hover:text-foreground')}
        >
          Connection
        </button>
        <button
          type="button"
          onClick={() => setTab('impersonator')}
          className={'flex items-center gap-1 px-2 py-1 text-xs ' + (tab === 'impersonator' ? 'border-b-2 border-blue-500 text-foreground' : 'text-muted hover:text-foreground')}
        >
          Impersonator
          {(form.tester_password === SECRET_MASK || (isEdit && edit?.tester_password_masked)) && (
            <span className="h-1.5 w-1.5 rounded-full bg-green-500" title="Impersonator credential set" />
          )}
        </button>
        <button
          type="button"
          onClick={() => setTab('settings')}
          className={'px-2 py-1 text-xs ' + (tab === 'settings' ? 'border-b-2 border-blue-500 text-foreground' : 'text-muted hover:text-foreground')}
        >
          Settings
        </button>
      </div>

      {tab === 'connection' && (
      <div className="space-y-2">
        {field('name', 'Name (e.g. dev, prod)')}
        {field('url', 'Instance URL (https://xxx.service-now.com)')}
        <label className="block text-xs">
          <span className="text-muted">Auth</span>
          <select value={form.auth_kind} onChange={(e) => set('auth_kind', e.target.value)}
            className="mt-0.5 w-full rounded border border-border bg-transparent px-2 py-1">
            <option value="client_credentials">OAuth 2.0 (Client Credentials)</option>
            <option value="basic">Basic Auth</option>
          </select>
        </label>
        {form.auth_kind === 'client_credentials' ? (
          <>
            {maskedField('client_id', 'Client ID')}
            {field('client_secret', 'Client secret', 'password')}
          </>
        ) : (
          <>
            {field('username', 'Username')}
            {field('password', 'Password', 'password')}
          </>
        )}
        <div className="pt-1">
          <span className="text-xs text-muted">Permissions</span>
          <div className="mt-1 flex gap-3">
            {OPS.map((op) => (
              <label key={op} className="flex items-center gap-1 text-xs">
                <input type="checkbox" checked={!!perms[op]}
                  onChange={(e) => setPerms((p) => ({ ...p, [op]: e.target.checked }))} />
                {op}
              </label>
            ))}
          </div>
        </div>
      </div>
      )}

      {tab === 'impersonator' && (
      <div className="space-y-2">
        <p className="text-[11px] text-muted">
          Browser-lane login the tester agent uses to Impersonate end users. Needs the
          <span className="font-medium"> impersonator</span> or <span className="font-medium">admin</span> role.
          High privilege; stored write-only. Optional — leave blank to use attach mode.
        </p>
        {maskedField('tester_username', 'Impersonator username')}
        {field('tester_password', 'Impersonator password', 'password')}
        {isEdit && (form.tester_password === SECRET_MASK || edit?.tester_password_masked) && (
          <button type="button" disabled={busy} onClick={clearTester}
            className="rounded border border-red-500/40 px-2 py-1 text-[11px] text-red-500 hover:bg-red-500/10 disabled:opacity-50">
            Clear impersonator credential
          </button>
        )}
      </div>
      )}

      {tab === 'settings' && (
      <div className="space-y-3">
        <p className="text-[11px] text-muted">
          Configure where browser-lane test artifacts are saved.
        </p>
        <label className="block text-xs">
          <span className="text-muted">Session folder</span>
          <input
            type="text"
            value={form.evidence_path}
            onChange={(e) => set('evidence_path', e.target.value)}
            placeholder="~/Documents/ServiceNow/evidence  (blank = session temp)"
            className="mt-0.5 w-full rounded border border-border bg-transparent px-2 py-1 font-mono text-[11px]"
          />
          <span className="mt-0.5 block text-[10px] text-muted">
            Videos → <code>{'<folder>/sessions/video/'}</code> · Screenshots → <code>{'<folder>/sessions/screenshots/'}</code>
          </span>
        </label>

        <label className="flex items-start gap-2 text-xs cursor-pointer">
          <input
            type="checkbox"
            checked={!!form.privacy_mode}
            onChange={(e) => setForm((f) => ({ ...f, privacy_mode: e.target.checked }))}
            className="mt-0.5"
          />
          <span>
            <span className="text-foreground">Privacy mode</span>
            <span className="mt-0.5 block text-[10px] text-muted">
              Blurs sensitive fields (passwords, SSN, phone, email, DOB, account/card numbers)
              in the live stream, video, and screenshots. Applied before first paint — no unblurred
              flash. Verification still reads true values from the DOM.
            </span>
          </span>
        </label>
      </div>
      )}

      <div className="mt-2 space-y-2">
        {test && (
          <div className={'rounded px-2 py-1 text-xs ' + (test.ok ? 'bg-green-500/15 text-green-500' : 'bg-red-500/15 text-red-500')}>
            {test.ok ? '✓ ' : '✕ '}{test.message}
          </div>
        )}
      </div>
      <div className="mt-5 flex items-center justify-end gap-2 border-t border-border pt-3">
        {isEdit && (
          <button disabled={busy} onClick={del}
            className="mr-auto rounded border border-red-500/40 px-3 py-1 text-xs text-red-500 hover:bg-red-500/10 disabled:opacity-50">
            Delete
          </button>
        )}
        <button disabled={busy} onClick={onClose}
          className="rounded border border-border px-3 py-1 text-xs hover:bg-muted/20 disabled:opacity-50">
          Cancel
        </button>
        <button disabled={busy || !form.url} onClick={testConn}
          className="rounded border border-border px-3 py-1 text-xs hover:bg-muted/20 disabled:opacity-50">
          {form.auth_kind === 'client_credentials' ? 'Get token' : 'Test connection'}
        </button>
        <button disabled={busy || !form.name || !form.url} onClick={save}
          className="rounded bg-blue-600 px-3 py-1 text-xs text-white hover:bg-blue-500 disabled:opacity-50">
          Save
        </button>
      </div>
    </div>
  )
}
