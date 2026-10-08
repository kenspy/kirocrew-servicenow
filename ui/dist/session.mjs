import { jsxs as u, jsx as i } from "react/jsx-runtime";
import I from "react-dom";
import { useRef as c, useCallback as E, useEffect as N } from "react";
var S, h = I;
if (process.env.NODE_ENV === "production")
  S = h.createRoot, h.hydrateRoot;
else {
  var C = h.__SECRET_INTERNALS_DO_NOT_USE_OR_YOU_WILL_BE_FIRED;
  S = function(n, d) {
    C.usingClientEntryPoint = !0;
    try {
      return h.createRoot(n, d);
    } finally {
      C.usingClientEntryPoint = !1;
    }
  };
}
const l = 1920, m = 1080, k = 0.75;
function O({ sessionId: n }) {
  const d = c(null), x = c(null), p = c(null), y = c(0), s = c(!1), b = c({ x: 0, y: 0, opacity: 0, animFrame: null }), R = E((a, r) => {
    const f = x.current;
    if (!f) return;
    const e = f.getContext("2d");
    if (!e) return;
    const t = b.current;
    t.x = a, t.y = r, t.opacity = 1, t.animFrame !== null && cancelAnimationFrame(t.animFrame);
    const o = () => {
      t.opacity = Math.max(0, t.opacity - 0.04), e.clearRect(0, 0, l, m), t.opacity > 0 ? (e.save(), e.globalAlpha = t.opacity, e.beginPath(), e.arc(t.x, t.y, 14, 0, Math.PI * 2), e.strokeStyle = "#3b82f6", e.lineWidth = 2, e.stroke(), e.beginPath(), e.arc(t.x, t.y, 6, 0, Math.PI * 2), e.fillStyle = "rgba(59,130,246,0.7)", e.fill(), e.restore(), t.animFrame = requestAnimationFrame(o)) : (t.animFrame = null, e.clearRect(0, 0, l, m));
    };
    t.animFrame = requestAnimationFrame(o);
  }, []), g = E(() => {
    var f;
    if (s.current) return;
    const a = (f = p.current) == null ? void 0 : f.readyState;
    if (a === WebSocket.OPEN || a === WebSocket.CONNECTING) return;
    const r = new WebSocket(
      `${location.protocol === "https:" ? "wss" : "ws"}://${location.host}/api/apps/servicenow/browser/sessions/${n}/stream`
    );
    p.current = r, r.onopen = () => {
      y.current = 0;
    }, r.onmessage = (e) => {
      var t;
      try {
        const o = JSON.parse(e.data);
        if (o.type === "frame") {
          const w = new Image();
          w.onload = () => {
            const F = d.current;
            if (!F) return;
            const v = F.getContext("2d");
            v == null || v.drawImage(w, 0, 0);
          }, w.src = `data:image/jpeg;base64,${o.data}`;
        } else o.type === "cursor" ? R(o.x, o.y) : o.type === "end" && (s.current = !0, (t = p.current) == null || t.close());
      } catch {
      }
    }, r.onclose = (e) => {
      if (s.current || e && e.code === 4e3) {
        s.current = !0;
        return;
      }
      y.current < 3 && (y.current++, setTimeout(g, 1e3));
    }, r.onerror = () => r.close();
  }, [n, R]);
  N(() => (s.current = !1, g(), () => {
    var r;
    s.current = !0, (r = p.current) == null || r.close();
    const a = b.current;
    a.animFrame !== null && cancelAnimationFrame(a.animFrame);
  }), [g]);
  const _ = Math.floor(l * k);
  return /* @__PURE__ */ u("div", { style: {
    position: "relative",
    width: "100%",
    maxWidth: _,
    aspectRatio: `${l} / ${m}`,
    margin: "0 auto"
  }, children: [
    /* @__PURE__ */ i(
      "canvas",
      {
        ref: d,
        width: l,
        height: m,
        style: { width: "100%", height: "100%", display: "block", background: "#111" }
      }
    ),
    /* @__PURE__ */ i(
      "canvas",
      {
        ref: x,
        width: l,
        height: m,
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
    /* @__PURE__ */ u("div", { style: {
      position: "absolute",
      bottom: 4,
      right: 6,
      fontSize: 10,
      color: "rgba(255,255,255,0.4)",
      fontFamily: "monospace"
    }, children: [
      n.slice(0, 8),
      " · live"
    ] })
  ] });
}
function P() {
  const n = new URLSearchParams(window.location.search).get("id");
  return n ? /* @__PURE__ */ u("div", { style: {
    position: "fixed",
    inset: 0,
    background: "#000",
    display: "flex",
    flexDirection: "column",
    alignItems: "center"
  }, children: [
    /* @__PURE__ */ i("div", { style: {
      width: "100%",
      display: "flex",
      alignItems: "center",
      justifyContent: "space-between",
      padding: "8px 16px",
      background: "rgba(0,0,0,0.8)",
      borderBottom: "1px solid #222"
    }, children: /* @__PURE__ */ u("span", { style: { color: "#888", fontSize: 11, fontFamily: "monospace" }, children: [
      "Browser Session · ",
      n.slice(0, 8),
      " · live"
    ] }) }),
    /* @__PURE__ */ i("div", { style: { flex: 1, width: "100%", display: "flex", alignItems: "center", justifyContent: "center" }, children: /* @__PURE__ */ i(O, { sessionId: n }) })
  ] }) : /* @__PURE__ */ u("div", { style: {
    minHeight: "100vh",
    display: "flex",
    flexDirection: "column",
    alignItems: "center",
    justifyContent: "center",
    gap: 12,
    background: "#0d0f12",
    color: "#e2e8f0"
  }, children: [
    /* @__PURE__ */ i("div", { style: { fontSize: 48 }, children: "🖥️" }),
    /* @__PURE__ */ i("div", { style: { fontSize: 18, fontWeight: 600 }, children: "Session Stream" }),
    /* @__PURE__ */ i("div", { style: { fontSize: 13, color: "#888", fontFamily: "monospace" }, children: "No session ID. Open a session from the ServiceNow app." }),
    /* @__PURE__ */ u("div", { style: { fontSize: 11, color: "#555", fontFamily: "monospace", marginTop: 8 }, children: [
      "path: ",
      window.location.pathname,
      " | search: ",
      window.location.search || "(none)"
    ] })
  ] });
}
function j(n) {
  S(n).render(/* @__PURE__ */ i(P, {}));
}
export {
  j as mount
};
