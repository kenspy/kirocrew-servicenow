import { Card, CardTitle } from '@kirocrew/app-sdk/ui'
import { useAppApi, useChatLauncher, useNavigate } from '@kirocrew/app-sdk'
import { useCallback, useEffect, useState } from 'react'
import { MessageSquare } from 'lucide-react'
import { useSndApi, CountBadge } from '../../shared/ui'

interface Agent {
  name: string
  description: string
  capability: string // 'write-capable' | 'read-only'
}

// The five personas bundled with the app. The card's job is discovery +
// activation: show what each agent is for, and launch a NEW chat pinned to it.
export function AgentsCard() {
  const { get } = useSndApi()
  const api = useAppApi() as { post: (path: string, body: unknown) => Promise<any> }
  const navigate = useNavigate() as (path: string) => void
  const launcher = useChatLauncher() as {
    openChat: (opts?: { agent?: string; message?: string }) => void
  }
  const [agents, setAgents] = useState<Agent[]>([])

  useEffect(() => {
    get('/agents')
      .then((d) => setAgents(d.agents ?? []))
      .catch(() => setAgents([])) // fail soft — calm empty state, no raw error
  }, [get])

  // The SDK's createSession did not reliably POST /api/chat/slots from the app
  // iframe, and openChat only switches the current session. So do the host's
  // own sequence explicitly with primitives we control: POST /api/chat/slots
  // (allowlisted as /api/chat/*) to create a slot pinned to the agent, then
  // navigate to it by its returned key (/chat?slot=<key>). openChat is the
  // last-resort fallback if the slot POST fails.
  const launch = useCallback(
    async (agent: string) => {
      ;(window as unknown as { __mc_chat_launch?: unknown }).__mc_chat_launch = {
        agent,
        ts: Date.now(),
      }
      try {
        const slot = await api.post('/api/chat/slots', { agent })
        const key = slot?.key ?? slot?.id
        if (key) {
          navigate('/chat?slot=' + encodeURIComponent(key))
          return
        }
      } catch {
        // fall through to openChat
      }
      launcher.openChat({ agent })
    },
    [api, navigate, launcher],
  )

  return (
    <div className="flex h-full flex-col overflow-hidden" style={{ maxHeight: '250px', height: '100%' }}>
      <Card>
        <div className="flex items-center gap-2">
          <CardTitle>Agents <CountBadge count={agents.length} /></CardTitle>
        </div>
        {agents.length === 0 ? (
          <p className="text-sm text-muted">No agents bundled with this app.</p>
        ) : (
          <ul className="max-h-40 space-y-2 overflow-y-auto snd-scroll">
            {agents.map((a) => (
              <li
                key={a.name}
                className="flex items-center gap-3 rounded-md border border-border/50 px-3 py-2"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-sm">{a.name}</span>
                    <CapabilityTag capability={a.capability} />
                  </div>
                </div>
                <button
                  type="button"
                  title={`Start a chat with ${a.name}`}
                  aria-label={`Start a chat with ${a.name}`}
                  onClick={() => launch(a.name)}
                  className="inline-flex shrink-0 items-center justify-center rounded-md border border-border p-1.5 text-muted transition-colors hover:bg-muted/20 hover:text-foreground"
                >
                  <MessageSquare className="h-4 w-4" />
                </button>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  )
}

function CapabilityTag({ capability }: { capability: string }) {
  const write = capability === 'write-capable'
  return (
    <span
      className={
        'rounded px-1.5 py-0.5 text-[10px] font-medium uppercase ' +
        (write ? 'bg-blue-500/15 text-blue-400' : 'bg-muted/30 text-muted')
      }
    >
      {write ? 'write' : 'read-only'}
    </span>
  )
}
