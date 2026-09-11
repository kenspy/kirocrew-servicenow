import { PageHeader } from '@kirocrew/app-sdk/ui'
import { useState } from 'react'
import { InstanceSwitcher } from './features/instance-switcher/InstanceSwitcher'
import { AgentsCard } from './features/agents/AgentsCard'
import { ActivityLog } from './features/activity-log/ActivityLog'

export default function ServiceNow() {
  // bumped whenever the active instance changes, to refresh dependent panels
  const [reloadKey, setReloadKey] = useState(0)
  const bump = () => setReloadKey((k) => k + 1)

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
        <ActivityLog reloadKey={reloadKey} />
      </div>
    </>
  )
}
