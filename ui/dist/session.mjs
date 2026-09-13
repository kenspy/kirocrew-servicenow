// src/session.tsx
import { createRoot } from "react-dom/client";

// src/features/browser-sessions/BrowserStream.tsx
import { useEffect, useRef, useCallback } from "react";
import { jsx, jsxs } from "react/jsx-runtime";
var W = 1920;
var H = 1080;
var SCALE = 0.75;
function BrowserStream({ sessionId }) {
  const frameRef = useRef(null);
  const cursorRef = useRef(null);
  const wsRef = useRef(null);
  const retryRef = useRef(0);
  const cursorState = useRef({ x: 0, y: 0, opacity: 0, animFrame: null });
  const drawCursor = useCallback((x, y) => {
    const canvas = cursorRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const cs = cursorState.current;
    cs.x = x;
    cs.y = y;
    cs.opacity = 1;
    if (cs.animFrame !== null) cancelAnimationFrame(cs.animFrame);
    const fade = () => {
      cs.opacity = Math.max(0, cs.opacity - 0.04);
      ctx.clearRect(0, 0, W, H);
      if (cs.opacity > 0) {
        ctx.save();
        ctx.globalAlpha = cs.opacity;
        ctx.beginPath();
        ctx.arc(cs.x, cs.y, 14, 0, Math.PI * 2);
        ctx.strokeStyle = "#3b82f6";
        ctx.lineWidth = 2;
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(cs.x, cs.y, 6, 0, Math.PI * 2);
        ctx.fillStyle = "rgba(59,130,246,0.7)";
        ctx.fill();
        ctx.restore();
        cs.animFrame = requestAnimationFrame(fade);
      } else {
        cs.animFrame = null;
        ctx.clearRect(0, 0, W, H);
      }
    };
    cs.animFrame = requestAnimationFrame(fade);
  }, []);
  const connect = useCallback(() => {
    if (wsRef.current?.readyState === WebSocket.OPEN) return;
    const ws = new WebSocket(
      `${location.protocol === "https:" ? "wss" : "ws"}://${location.host}/api/apps/servicenow/browser/sessions/${sessionId}/stream`
    );
    wsRef.current = ws;
    ws.onopen = () => {
      retryRef.current = 0;
    };
    ws.onmessage = (e) => {
      try {
        const msg = JSON.parse(e.data);
        if (msg.type === "frame") {
          const img = new Image();
          img.onload = () => {
            const canvas = frameRef.current;
            if (!canvas) return;
            const ctx = canvas.getContext("2d");
            ctx?.drawImage(img, 0, 0);
          };
          img.src = `data:image/jpeg;base64,${msg.data}`;
        } else if (msg.type === "cursor") {
          drawCursor(msg.x, msg.y);
        }
      } catch (_) {
      }
    };
    ws.onclose = () => {
      if (retryRef.current < 3) {
        retryRef.current++;
        setTimeout(connect, 1e3);
      }
    };
    ws.onerror = () => ws.close();
  }, [sessionId, drawCursor]);
  useEffect(() => {
    connect();
    return () => {
      wsRef.current?.close();
      const cs = cursorState.current;
      if (cs.animFrame !== null) cancelAnimationFrame(cs.animFrame);
    };
  }, [connect]);
  const displayW = Math.floor(W * SCALE);
  const displayH = Math.floor(H * SCALE);
  return /* @__PURE__ */ jsxs("div", { style: {
    position: "relative",
    width: "100%",
    maxWidth: displayW,
    aspectRatio: `${W} / ${H}`,
    margin: "0 auto"
  }, children: [
    /* @__PURE__ */ jsx(
      "canvas",
      {
        ref: frameRef,
        width: W,
        height: H,
        style: { width: "100%", height: "100%", display: "block", background: "#111" }
      }
    ),
    /* @__PURE__ */ jsx(
      "canvas",
      {
        ref: cursorRef,
        width: W,
        height: H,
        style: {
          position: "absolute",
          top: 0,
          left: 0,
          width: "100%",
          height: "100%",
          pointerEvents: "none"
        }
      }
    ),
    /* @__PURE__ */ jsxs("div", { style: {
      position: "absolute",
      bottom: 4,
      right: 6,
      fontSize: 10,
      color: "rgba(255,255,255,0.4)",
      fontFamily: "monospace"
    }, children: [
      sessionId.slice(0, 8),
      " \xB7 live"
    ] })
  ] });
}

// src/session.tsx
import { jsx as jsx2, jsxs as jsxs2 } from "react/jsx-runtime";
function SessionPage() {
  const sessionId = new URLSearchParams(window.location.search).get("id");
  if (!sessionId) {
    return /* @__PURE__ */ jsxs2("div", { style: {
      minHeight: "100vh",
      display: "flex",
      flexDirection: "column",
      alignItems: "center",
      justifyContent: "center",
      gap: 12,
      background: "#0d0f12",
      color: "#e2e8f0"
    }, children: [
      /* @__PURE__ */ jsx2("div", { style: { fontSize: 48 }, children: "\u{1F5A5}\uFE0F" }),
      /* @__PURE__ */ jsx2("div", { style: { fontSize: 18, fontWeight: 600 }, children: "Session Stream" }),
      /* @__PURE__ */ jsx2("div", { style: { fontSize: 13, color: "#888", fontFamily: "monospace" }, children: "No session ID. Open a session from the ServiceNow app." }),
      /* @__PURE__ */ jsxs2("div", { style: { fontSize: 11, color: "#555", fontFamily: "monospace", marginTop: 8 }, children: [
        "path: ",
        window.location.pathname,
        " | search: ",
        window.location.search || "(none)"
      ] })
    ] });
  }
  return /* @__PURE__ */ jsxs2("div", { style: {
    position: "fixed",
    inset: 0,
    background: "#000",
    display: "flex",
    flexDirection: "column",
    alignItems: "center"
  }, children: [
    /* @__PURE__ */ jsx2("div", { style: {
      width: "100%",
      display: "flex",
      alignItems: "center",
      justifyContent: "space-between",
      padding: "8px 16px",
      background: "rgba(0,0,0,0.8)",
      borderBottom: "1px solid #222"
    }, children: /* @__PURE__ */ jsxs2("span", { style: { color: "#888", fontSize: 11, fontFamily: "monospace" }, children: [
      "Browser Session \xB7 ",
      sessionId.slice(0, 8),
      " \xB7 live"
    ] }) }),
    /* @__PURE__ */ jsx2("div", { style: { flex: 1, width: "100%", display: "flex", alignItems: "center", justifyContent: "center" }, children: /* @__PURE__ */ jsx2(BrowserStream, { sessionId }) })
  ] });
}
function mount(container) {
  createRoot(container).render(/* @__PURE__ */ jsx2(SessionPage, {}));
}
export {
  mount
};
