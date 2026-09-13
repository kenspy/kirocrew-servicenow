import { PageHeader } from '@kirocrew/app-sdk/ui'
import { useState } from 'react'
import { InstanceSwitcher } from './features/instance-switcher/InstanceSwitcher'
import { AgentsCard } from './features/agents/AgentsCard'
import { SessionsCard } from './features/browser-sessions/SessionsCard'
import { SavedSessionsCard } from './features/browser-sessions/SavedSessionsCard'
import { BrowserStream } from './features/browser-sessions/BrowserStream'
import { ActivityLog } from './features/activity-log/ActivityLog'

// Detect /app/servicenow/session?id={uuid} — renders just the live stream.
// Uses a query param because the dashboard only routes static page paths (no
// dynamic segments); /servicenow/session is registered in app.json.
const sessionId = new URLSearchParams(window.location.search).get('id') ?? null
const isSessionPage = window.location.pathname.endsWith('/session') && !!sessionId

export default function ServiceNow() {
  const [reloadKey, setReloadKey] = useState(0)
  const bump = () => setReloadKey((k) => k + 1)

  // Dedicated stream view: /app/servicenow/session?id={uuid}
  if (isSessionPage && sessionId) {
    return (
      <div style={{ background: '#000', minHeight: '100vh', display: 'flex',
                    flexDirection: 'column', alignItems: 'center', paddingTop: 16 }}>
        <div style={{ color: '#888', fontSize: 11, fontFamily: 'monospace', marginBottom: 8 }}>
          Browser Session · {sessionId.slice(0, 8)} · live
        </div>
        <BrowserStream sessionId={sessionId} />
      </div>
    )
  }

  return (
    <>
      <PageHeader
        title="ServiceNow"
        subtitle="Agent activity on your ServiceNow instances"
      />
      <div className="px-6 pb-8 overflow-y-auto flex-1 min-h-0 space-y-4">
        <div className="grid grid-cols-1 items-stretch gap-4 md:grid-cols-2">
          <InstanceSwitcher onSwitch={bump} />
          <AgentsCard />
        </div>
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <SessionsCard />
          <SavedSessionsCard />
        </div>
        <ActivityLog reloadKey={reloadKey} />
      </div>
    </>
  )
}
