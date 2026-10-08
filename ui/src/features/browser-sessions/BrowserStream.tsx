import { useEffect, useRef, useCallback } from 'react'

interface BrowserStreamProps {
  sessionId: string
}

// Canvas dimensions matching the Playwright viewport
const W = 1920
const H = 1080
const SCALE = 0.75  // render at 75% to fit the panel comfortably

interface CursorState {
  x: number
  y: number
  opacity: number
  animFrame: number | null
}

export function BrowserStream({ sessionId }: BrowserStreamProps) {
  const frameRef = useRef<HTMLCanvasElement>(null)
  const cursorRef = useRef<HTMLCanvasElement>(null)
  const wsRef = useRef<WebSocket | null>(null)
  const retryRef = useRef(0)
  const endedRef = useRef(false)
  const cursorState = useRef<CursorState>({ x: 0, y: 0, opacity: 0, animFrame: null })

  const drawCursor = useCallback((x: number, y: number) => {
    const canvas = cursorRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return

    const cs = cursorState.current
    cs.x = x
    cs.y = y
    cs.opacity = 1.0

    // Cancel any existing fade animation
    if (cs.animFrame !== null) cancelAnimationFrame(cs.animFrame)

    const fade = () => {
      cs.opacity = Math.max(0, cs.opacity - 0.04)
      ctx.clearRect(0, 0, W, H)
      if (cs.opacity > 0) {
        ctx.save()
        ctx.globalAlpha = cs.opacity
        // Outer ring
        ctx.beginPath()
        ctx.arc(cs.x, cs.y, 14, 0, Math.PI * 2)
        ctx.strokeStyle = '#3b82f6'
        ctx.lineWidth = 2
        ctx.stroke()
        // Inner dot
        ctx.beginPath()
        ctx.arc(cs.x, cs.y, 6, 0, Math.PI * 2)
        ctx.fillStyle = 'rgba(59,130,246,0.7)'
        ctx.fill()
        ctx.restore()
        cs.animFrame = requestAnimationFrame(fade)
      } else {
        cs.animFrame = null
        ctx.clearRect(0, 0, W, H)
      }
    }
    cs.animFrame = requestAnimationFrame(fade)
  }, [])

  const connect = useCallback(() => {
    if (endedRef.current) return
    const existing = wsRef.current?.readyState
    if (existing === WebSocket.OPEN || existing === WebSocket.CONNECTING) return

    const ws = new WebSocket(
      `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}` +
      `/api/apps/servicenow/browser/sessions/${sessionId}/stream`
    )
    wsRef.current = ws

    ws.onopen = () => { retryRef.current = 0 }

    ws.onmessage = (e) => {
      try {
        const msg = JSON.parse(e.data)
        if (msg.type === 'frame') {
          const img = new Image()
          img.onload = () => {
            const canvas = frameRef.current
            if (!canvas) return
            const ctx = canvas.getContext('2d')
            ctx?.drawImage(img, 0, 0)
          }
          img.src = `data:image/jpeg;base64,${msg.data}`
        } else if (msg.type === 'cursor') {
          drawCursor(msg.x, msg.y)
        } else if (msg.type === 'end') {
          // Server signalled the upstream session ended.
          endedRef.current = true
          wsRef.current?.close()
        }
      } catch (_) {}
    }

    ws.onclose = (e) => {
      // Code 4000 = server signalled the session genuinely ended; stop, no retry.
      if (endedRef.current || (e && e.code === 4000)) {
        endedRef.current = true
        return
      }
      // Transient drop (reload-adjacent blip, proxy hiccup): reconnect up to
      // 3 times with 1s delay. The relay replays its last frame on reconnect,
      // so a static page repaints immediately.
      if (retryRef.current < 3) {
        retryRef.current++
        setTimeout(connect, 1_000)
      }
    }

    ws.onerror = () => ws.close()
  }, [sessionId, drawCursor])

  useEffect(() => {
    endedRef.current = false
    connect()
    return () => {
      // Mark ended first so the close below does not schedule a reconnect
      // against an unmounting component.
      endedRef.current = true
      wsRef.current?.close()
      const cs = cursorState.current
      if (cs.animFrame !== null) cancelAnimationFrame(cs.animFrame)
    }
  }, [connect])

  const displayW = Math.floor(W * SCALE)
  const displayH = Math.floor(H * SCALE)

  return (
    <div style={{
      position: 'relative',
      width: '100%',
      maxWidth: displayW,
      aspectRatio: `${W} / ${H}`,
      margin: '0 auto',
    }}>
      <canvas
        ref={frameRef}
        width={W}
        height={H}
        style={{ width: '100%', height: '100%', display: 'block', background: '#111' }}
      />
      <canvas
        ref={cursorRef}
        width={W}
        height={H}
        style={{
          position: 'absolute', top: 0, left: 0,
          width: '100%', height: '100%',
          pointerEvents: 'none',
        }}
      />
      <div style={{
        position: 'absolute', bottom: 4, right: 6,
        fontSize: 10, color: 'rgba(255,255,255,0.4)',
        fontFamily: 'monospace',
      }}>
        {sessionId.slice(0, 8)} · live
      </div>
    </div>
  )
}
