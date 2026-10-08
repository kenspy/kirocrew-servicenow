import { jsx as e, jsxs as s, Fragment as T } from "react/jsx-runtime";
import { Card as j, CardTitle as P, PageHeader as re } from "@kirocrew/app-sdk/ui";
import { useCallback as I, useState as y, useEffect as w, useRef as S } from "react";
import { Plus as ae, MessageSquare as oe, X as Q } from "lucide-react";
import { useAppApi as X, useNavigate as le, useChatLauncher as ce } from "@kirocrew/app-sdk";
const H = "/api/apps/servicenow";
function E() {
  const t = X(), r = I((n) => t.get(`${H}${n}`), [t]), a = I(
    (n, u) => t.post(`${H}${n}`, u),
    [t]
  );
  return { get: r, post: a };
}
function ie({ ok: t, label: r }) {
  return /* @__PURE__ */ s(
    "span",
    {
      className: "inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium " + (t ? "bg-green-500/15 text-green-500" : "bg-red-500/15 text-red-500"),
      children: [
        /* @__PURE__ */ e("span", { className: "h-1.5 w-1.5 rounded-full " + (t ? "bg-green-500" : "bg-red-500") }),
        r
      ]
    }
  );
}
function L({ count: t }) {
  return /* @__PURE__ */ e(
    "span",
    {
      className: "ml-2 rounded bg-muted/30 px-2 py-0.5 text-[11px] font-medium text-muted",
      children: t
    }
  );
}
function de({ perms: t }) {
  const r = ["create", "read", "update", "delete"].filter((a) => t == null ? void 0 : t[a]);
  return /* @__PURE__ */ e("div", { className: "flex gap-1", children: r.map((a) => /* @__PURE__ */ e(
    "span",
    {
      title: a.charAt(0).toUpperCase() + a.slice(1),
      className: "rounded px-1.5 py-0.5 text-[10px] font-mono uppercase bg-blue-500/15 text-blue-400",
      children: a[0]
    },
    a
  )) });
}
const q = {
  connected: "bg-green-500",
  read_disabled: "bg-yellow-500",
  auth_failed: "bg-red-500",
  error: "bg-red-500",
  unknown: "bg-gray-400"
};
function me({ state: t, message: r }) {
  const a = q[t ?? "unknown"] ?? q.unknown;
  return /* @__PURE__ */ s("span", { className: "group relative inline-flex items-center", children: [
    /* @__PURE__ */ e("span", { className: "h-2 w-2 rounded-full " + a }),
    /* @__PURE__ */ e("span", { className: "pointer-events-none absolute left-1/2 top-full z-10 mt-1 -translate-x-1/2 whitespace-nowrap rounded bg-black/80 px-2 py-1 text-[11px] text-white opacity-0 transition-opacity group-hover:opacity-100", children: r || t || "unknown" })
  ] });
}
const M = "***************", ue = ["create", "read", "update", "delete"];
function pe({ edit: t, onClose: r, onSaved: a }) {
  const { post: n } = E(), u = !!t, [i, p] = y({
    name: (t == null ? void 0 : t.name) ?? "",
    url: (t == null ? void 0 : t.url) ?? "",
    auth_kind: (t == null ? void 0 : t.auth_kind) ?? "client_credentials",
    client_id: (t == null ? void 0 : t.client_id) ?? "",
    // Show the mask for whichever secret the saved instance has, so a set secret
    // reads as "••••" rather than blank. Unchanged mask = keep existing on save.
    client_secret: (t == null ? void 0 : t.auth_kind) !== "basic" ? (t == null ? void 0 : t.secret_masked) ?? "" : "",
    username: "",
    password: (t == null ? void 0 : t.auth_kind) === "basic" ? (t == null ? void 0 : t.secret_masked) ?? "" : "",
    // Impersonator (browser-lane) credential — separate from the auth secret above.
    tester_username: (t == null ? void 0 : t.tester_username) ?? "",
    tester_password: (t == null ? void 0 : t.tester_password_masked) ?? "",
    // Evidence folder for browser-lane test artifacts (videos + screenshots).
    evidence_path: (t == null ? void 0 : t.evidence_path) ?? "",
    // Privacy mode: blur PII in the live stream / video / screenshots.
    privacy_mode: (t == null ? void 0 : t.privacy_mode) ?? !1
  }), [c, o] = y("connection"), [l, d] = y(
    (t == null ? void 0 : t.permissions) ?? { read: !0, create: !1, update: !1, delete: !1 }
  ), [x, h] = y(null), [f, g] = y(!1), v = (m, k) => p((_) => ({ ..._, [m]: k })), [C, b] = y({}), N = () => {
    const m = { ...i };
    return m.client_secret === M && (m.client_secret = ""), m.password === M && (m.password = ""), m.tester_password === M && (m.tester_password = ""), m;
  }, U = async () => {
    g(!0), h(null);
    const m = N(), k = u && t ? { ...m, id: t.id } : m;
    try {
      h(await n("/instances/test", k));
    } catch (_) {
      h({ ok: !1, message: String(_) });
    } finally {
      g(!1);
    }
  }, O = async () => {
    g(!0);
    try {
      const m = N();
      u && t ? (m.name.trim() && m.name !== t.name && await n("/instances/rename", { id: t.id, name: m.name.trim() }), await n("/instances/permissions", { id: t.id, ...l }), await n("/instances", { ...m, id: t.id, permissions: l }), (m.tester_username !== (t.tester_username ?? "") || m.tester_password) && await n("/instances/tester-credential", {
        id: t.id,
        tester_username: m.tester_username,
        tester_password: m.tester_password
      }), await n("/instances/evidence-path", {
        id: t.id,
        evidence_path: m.evidence_path
      }), await n("/instances/privacy-mode", {
        id: t.id,
        enabled: m.privacy_mode
      })) : await n("/instances", { ...m, permissions: l }), a(), r();
    } catch (m) {
      h({ ok: !1, message: "Save failed: " + String(m) });
    } finally {
      g(!1);
    }
  }, Z = async () => {
    if (t) {
      g(!0);
      try {
        await n("/instances/deactivate", {}), a(), r();
      } catch (m) {
        h({ ok: !1, message: "Deactivate failed: " + String(m) });
      } finally {
        g(!1);
      }
    }
  }, ee = async () => {
    if (t) {
      g(!0);
      try {
        await n("/instances/active", { id: t.id }), a(), r();
      } catch (m) {
        h({ ok: !1, message: "Set active failed: " + String(m) });
      } finally {
        g(!1);
      }
    }
  }, te = async () => {
    if (t) {
      g(!0);
      try {
        await n("/instances/tester-credential/clear", { id: t.id }), p((m) => ({ ...m, tester_username: "", tester_password: "" })), h({ ok: !0, message: "Impersonator credential cleared." });
      } catch (m) {
        h({ ok: !1, message: "Clear failed: " + String(m) });
      } finally {
        g(!1);
      }
    }
  }, se = async () => {
    if (t && confirm(`Delete instance "${t.name}"? Its stored secrets are removed too.`)) {
      g(!0);
      try {
        await n("/instances/delete", { id: t.id }), a(), r();
      } catch (m) {
        h({ ok: !1, message: "Delete failed: " + String(m) });
      } finally {
        g(!1);
      }
    }
  }, D = (m, k, _ = "text", $ = !1) => /* @__PURE__ */ s("label", { className: "block text-xs", children: [
    /* @__PURE__ */ e("span", { className: "text-muted", children: k }),
    /* @__PURE__ */ e(
      "input",
      {
        type: _,
        value: i[m],
        readOnly: $,
        onChange: (ne) => v(m, ne.target.value),
        className: "mt-0.5 w-full rounded border border-border bg-transparent px-2 py-1 " + ($ ? "opacity-60" : "")
      }
    )
  ] }), z = (m, k) => {
    const _ = !!C[m];
    return /* @__PURE__ */ s("label", { className: "block text-xs", children: [
      /* @__PURE__ */ e("span", { className: "text-muted", children: k }),
      /* @__PURE__ */ s("div", { className: "relative mt-0.5", children: [
        /* @__PURE__ */ e(
          "input",
          {
            type: _ ? "text" : "password",
            value: i[m],
            onChange: ($) => v(m, $.target.value),
            className: "w-full rounded border border-border bg-transparent px-2 py-1 pr-8"
          }
        ),
        /* @__PURE__ */ e(
          "button",
          {
            type: "button",
            tabIndex: -1,
            onClick: () => b(($) => ({ ...$, [m]: !$[m] })),
            title: _ ? "Hide" : "Show",
            className: "absolute inset-y-0 right-0 flex items-center px-2 text-muted hover:text-foreground",
            children: _ ? "🙈" : "👁"
          }
        )
      ] })
    ] });
  };
  return /* @__PURE__ */ s("div", { className: "rounded-md border border-border p-3", children: [
    /* @__PURE__ */ s("div", { className: "mb-2 flex items-center justify-between", children: [
      /* @__PURE__ */ e("span", { className: "text-xs font-semibold", children: u ? `Edit ${t.name}` : "Register instance" }),
      u && (t == null ? void 0 : t.active) && /* @__PURE__ */ e(
        "button",
        {
          type: "button",
          disabled: f,
          onClick: Z,
          className: "rounded border border-border px-2 py-0.5 text-[11px] hover:bg-muted/20 disabled:opacity-50",
          children: "Deactivate"
        }
      ),
      u && !(t != null && t.active) && /* @__PURE__ */ e(
        "button",
        {
          type: "button",
          disabled: f,
          onClick: ee,
          className: "rounded border border-border px-2 py-0.5 text-[11px] hover:bg-muted/20 disabled:opacity-50",
          children: "Set active"
        }
      )
    ] }),
    /* @__PURE__ */ s("div", { className: "mb-2 flex gap-1 border-b border-border", children: [
      /* @__PURE__ */ e(
        "button",
        {
          type: "button",
          onClick: () => o("connection"),
          className: "px-2 py-1 text-xs " + (c === "connection" ? "border-b-2 border-blue-500 text-foreground" : "text-muted hover:text-foreground"),
          children: "Connection"
        }
      ),
      /* @__PURE__ */ s(
        "button",
        {
          type: "button",
          onClick: () => o("impersonator"),
          className: "flex items-center gap-1 px-2 py-1 text-xs " + (c === "impersonator" ? "border-b-2 border-blue-500 text-foreground" : "text-muted hover:text-foreground"),
          children: [
            "Impersonator",
            (i.tester_password === M || u && (t == null ? void 0 : t.tester_password_masked)) && /* @__PURE__ */ e("span", { className: "h-1.5 w-1.5 rounded-full bg-green-500", title: "Impersonator credential set" })
          ]
        }
      ),
      /* @__PURE__ */ e(
        "button",
        {
          type: "button",
          onClick: () => o("settings"),
          className: "px-2 py-1 text-xs " + (c === "settings" ? "border-b-2 border-blue-500 text-foreground" : "text-muted hover:text-foreground"),
          children: "Settings"
        }
      )
    ] }),
    c === "connection" && /* @__PURE__ */ s("div", { className: "space-y-2", children: [
      D("name", "Name (e.g. dev, prod)"),
      D("url", "Instance URL (https://xxx.service-now.com)"),
      /* @__PURE__ */ s("label", { className: "block text-xs", children: [
        /* @__PURE__ */ e("span", { className: "text-muted", children: "Auth" }),
        /* @__PURE__ */ s(
          "select",
          {
            value: i.auth_kind,
            onChange: (m) => v("auth_kind", m.target.value),
            className: "mt-0.5 w-full rounded border border-border bg-transparent px-2 py-1",
            children: [
              /* @__PURE__ */ e("option", { value: "client_credentials", children: "OAuth 2.0 (Client Credentials)" }),
              /* @__PURE__ */ e("option", { value: "basic", children: "Basic Auth" })
            ]
          }
        )
      ] }),
      i.auth_kind === "client_credentials" ? /* @__PURE__ */ s(T, { children: [
        z("client_id", "Client ID"),
        D("client_secret", "Client secret", "password")
      ] }) : /* @__PURE__ */ s(T, { children: [
        D("username", "Username"),
        D("password", "Password", "password")
      ] }),
      /* @__PURE__ */ s("div", { className: "pt-1", children: [
        /* @__PURE__ */ e("span", { className: "text-xs text-muted", children: "Permissions" }),
        /* @__PURE__ */ e("div", { className: "mt-1 flex gap-3", children: ue.map((m) => /* @__PURE__ */ s("label", { className: "flex items-center gap-1 text-xs", children: [
          /* @__PURE__ */ e(
            "input",
            {
              type: "checkbox",
              checked: !!l[m],
              onChange: (k) => d((_) => ({ ..._, [m]: k.target.checked }))
            }
          ),
          m
        ] }, m)) })
      ] })
    ] }),
    c === "impersonator" && /* @__PURE__ */ s("div", { className: "space-y-2", children: [
      /* @__PURE__ */ s("p", { className: "text-[11px] text-muted", children: [
        "Browser-lane login the tester agent uses to Impersonate end users. Needs the",
        /* @__PURE__ */ e("span", { className: "font-medium", children: " impersonator" }),
        " or ",
        /* @__PURE__ */ e("span", { className: "font-medium", children: "admin" }),
        " role. High privilege; stored write-only. Optional — leave blank to use attach mode."
      ] }),
      z("tester_username", "Impersonator username"),
      D("tester_password", "Impersonator password", "password"),
      u && (i.tester_password === M || (t == null ? void 0 : t.tester_password_masked)) && /* @__PURE__ */ e(
        "button",
        {
          type: "button",
          disabled: f,
          onClick: te,
          className: "rounded border border-red-500/40 px-2 py-1 text-[11px] text-red-500 hover:bg-red-500/10 disabled:opacity-50",
          children: "Clear impersonator credential"
        }
      )
    ] }),
    c === "settings" && /* @__PURE__ */ s("div", { className: "space-y-3", children: [
      /* @__PURE__ */ e("p", { className: "text-[11px] text-muted", children: "Configure where browser-lane test artifacts are saved." }),
      /* @__PURE__ */ s("label", { className: "block text-xs", children: [
        /* @__PURE__ */ e("span", { className: "text-muted", children: "Session folder" }),
        /* @__PURE__ */ e(
          "input",
          {
            type: "text",
            value: i.evidence_path,
            onChange: (m) => v("evidence_path", m.target.value),
            placeholder: "~/Documents/ServiceNow/evidence  (blank = session temp)",
            className: "mt-0.5 w-full rounded border border-border bg-transparent px-2 py-1 font-mono text-[11px]"
          }
        ),
        /* @__PURE__ */ s("span", { className: "mt-0.5 block text-[10px] text-muted", children: [
          "Videos → ",
          /* @__PURE__ */ e("code", { children: "<folder>/sessions/video/" }),
          " · Screenshots → ",
          /* @__PURE__ */ e("code", { children: "<folder>/sessions/screenshots/" })
        ] })
      ] }),
      /* @__PURE__ */ s("label", { className: "flex items-start gap-2 text-xs cursor-pointer", children: [
        /* @__PURE__ */ e(
          "input",
          {
            type: "checkbox",
            checked: !!i.privacy_mode,
            onChange: (m) => p((k) => ({ ...k, privacy_mode: m.target.checked })),
            className: "mt-0.5"
          }
        ),
        /* @__PURE__ */ s("span", { children: [
          /* @__PURE__ */ e("span", { className: "text-foreground", children: "Privacy mode" }),
          /* @__PURE__ */ e("span", { className: "mt-0.5 block text-[10px] text-muted", children: "Blurs sensitive fields (passwords, SSN, phone, email, DOB, account/card numbers) in the live stream, video, and screenshots. Applied before first paint — no unblurred flash. Verification still reads true values from the DOM." })
        ] })
      ] })
    ] }),
    /* @__PURE__ */ e("div", { className: "mt-2 space-y-2", children: x && /* @__PURE__ */ s("div", { className: "rounded px-2 py-1 text-xs " + (x.ok ? "bg-green-500/15 text-green-500" : "bg-red-500/15 text-red-500"), children: [
      x.ok ? "✓ " : "✕ ",
      x.message
    ] }) }),
    /* @__PURE__ */ s("div", { className: "mt-5 flex items-center justify-end gap-2 border-t border-border pt-3", children: [
      u && /* @__PURE__ */ e(
        "button",
        {
          disabled: f,
          onClick: se,
          className: "mr-auto rounded border border-red-500/40 px-3 py-1 text-xs text-red-500 hover:bg-red-500/10 disabled:opacity-50",
          children: "Delete"
        }
      ),
      /* @__PURE__ */ e(
        "button",
        {
          disabled: f,
          onClick: r,
          className: "rounded border border-border px-3 py-1 text-xs hover:bg-muted/20 disabled:opacity-50",
          children: "Cancel"
        }
      ),
      /* @__PURE__ */ e(
        "button",
        {
          disabled: f || !i.url,
          onClick: U,
          className: "rounded border border-border px-3 py-1 text-xs hover:bg-muted/20 disabled:opacity-50",
          children: i.auth_kind === "client_credentials" ? "Get token" : "Test connection"
        }
      ),
      /* @__PURE__ */ e(
        "button",
        {
          disabled: f || !i.name || !i.url,
          onClick: O,
          className: "rounded bg-blue-600 px-3 py-1 text-xs text-white hover:bg-blue-500 disabled:opacity-50",
          children: "Save"
        }
      )
    ] })
  ] });
}
function he({ onSwitch: t }) {
  const { get: r } = E(), [a, n] = y([]), [u, i] = y({}), [p, c] = y(null), o = I(() => {
    r("/instances").then((l) => n(l.instances ?? [])).catch(() => n([])), r("/instances/status").then((l) => i(l && l.statuses ? l.statuses : l ?? {})).catch(() => i({}));
  }, [r]);
  return w(o, [o]), /* @__PURE__ */ s(j, { children: [
    /* @__PURE__ */ s("div", { className: "flex items-center justify-between", children: [
      /* @__PURE__ */ e("div", { className: "flex items-center gap-2", children: /* @__PURE__ */ s(P, { children: [
        "Instances ",
        /* @__PURE__ */ e(L, { count: a.length })
      ] }) }),
      !p && /* @__PURE__ */ s("div", { className: "group relative", style: { marginTop: "-20px" }, children: [
        /* @__PURE__ */ e(
          "button",
          {
            onClick: () => c({}),
            "aria-label": "Register an instance",
            className: "flex h-6 w-6 items-center justify-center rounded border border-border hover:bg-muted/20",
            children: /* @__PURE__ */ e(ae, { size: 14 })
          }
        ),
        /* @__PURE__ */ e("span", { className: "pointer-events-none absolute right-0 top-full mt-1 whitespace-nowrap rounded bg-black/80 px-2 py-1 text-[11px] text-white opacity-0 transition-opacity group-hover:opacity-100", children: "Register an instance" })
      ] })
    ] }),
    p ? /* @__PURE__ */ e(
      pe,
      {
        edit: "id" in p ? p : null,
        onClose: () => c(null),
        onSaved: () => {
          o(), t == null || t();
        }
      }
    ) : a.length === 0 ? /* @__PURE__ */ e("p", { className: "text-sm text-muted", children: "No instances registered yet." }) : /* @__PURE__ */ e("ul", { className: "max-h-40 divide-y divide-border overflow-y-auto snd-scroll", children: a.map((l) => {
      var d, x;
      return /* @__PURE__ */ s("li", { className: "flex items-center justify-between py-2", children: [
        /* @__PURE__ */ s(
          "button",
          {
            onClick: () => {
              var h, f;
              return c({ id: l.id, name: l.name, url: l.url, active: l.active, auth_kind: (h = l.auth) == null ? void 0 : h.kind, client_id: (f = l.auth) == null ? void 0 : f.client_id, secret_masked: l.secret_masked, tester_username: l.tester_username, tester_password_masked: l.tester_password_masked, permissions: l.permissions, evidence_path: l.evidence_path, privacy_mode: l.privacy_mode });
            },
            className: "min-w-0 flex-1 text-left hover:opacity-80",
            title: "Edit this instance",
            children: [
              /* @__PURE__ */ s("div", { className: "flex items-center gap-2", children: [
                /* @__PURE__ */ e(me, { state: (d = u[l.id]) == null ? void 0 : d.state, message: (x = u[l.id]) == null ? void 0 : x.message }),
                /* @__PURE__ */ e("span", { className: "font-medium", children: l.name }),
                l.active && /* @__PURE__ */ e("span", { className: "rounded-full bg-blue-500/15 px-2 py-0.5 text-[10px] font-medium text-blue-400", children: "ACTIVE" })
              ] }),
              /* @__PURE__ */ e("div", { className: "truncate text-xs text-muted", children: l.url })
            ]
          }
        ),
        /* @__PURE__ */ e("div", { className: "flex items-center gap-3", children: /* @__PURE__ */ e(de, { perms: l.permissions }) })
      ] }, l.id);
    }) })
  ] });
}
function be() {
  const { get: t } = E(), r = X(), a = le(), n = ce(), [u, i] = y([]);
  w(() => {
    t("/agents").then((c) => i(c.agents ?? [])).catch(() => i([]));
  }, [t]);
  const p = I(
    async (c) => {
      window.__mc_chat_launch = {
        agent: c,
        ts: Date.now()
      };
      try {
        const o = await r.post("/api/chat/slots", { agent: c }), l = (o == null ? void 0 : o.key) ?? (o == null ? void 0 : o.id);
        if (l) {
          a("/chat?slot=" + encodeURIComponent(l));
          return;
        }
      } catch {
      }
      n.openChat({ agent: c });
    },
    [r, a, n]
  );
  return /* @__PURE__ */ s(j, { children: [
    /* @__PURE__ */ e("div", { className: "flex items-center gap-2", children: /* @__PURE__ */ s(P, { children: [
      "Agents ",
      /* @__PURE__ */ e(L, { count: u.length })
    ] }) }),
    u.length === 0 ? /* @__PURE__ */ e("p", { className: "text-sm text-muted", children: "No agents bundled with this app." }) : /* @__PURE__ */ e("ul", { className: "max-h-40 space-y-2 overflow-y-auto snd-scroll", children: u.map((c) => /* @__PURE__ */ s(
      "li",
      {
        className: "flex items-center gap-3 rounded-md border border-border/50 px-3 py-2",
        children: [
          /* @__PURE__ */ e("div", { className: "min-w-0 flex-1", children: /* @__PURE__ */ s("div", { className: "flex items-center gap-2", children: [
            /* @__PURE__ */ e("span", { className: "font-mono text-sm", children: c.name }),
            /* @__PURE__ */ e(xe, { capability: c.capability })
          ] }) }),
          /* @__PURE__ */ e(
            "button",
            {
              type: "button",
              title: `Start a chat with ${c.name}`,
              "aria-label": `Start a chat with ${c.name}`,
              onClick: () => p(c.name),
              className: "inline-flex shrink-0 items-center justify-center rounded-md border border-border p-1.5 text-muted transition-colors hover:bg-muted/20 hover:text-foreground",
              children: /* @__PURE__ */ e(oe, { className: "h-4 w-4" })
            }
          )
        ]
      },
      c.name
    )) })
  ] });
}
function xe({ capability: t }) {
  const r = t === "write-capable";
  return /* @__PURE__ */ e(
    "span",
    {
      className: "rounded px-1.5 py-0.5 text-[10px] font-medium uppercase " + (r ? "bg-blue-500/15 text-blue-400" : "bg-muted/30 text-muted"),
      children: r ? "write" : "read-only"
    }
  );
}
const A = 1920, R = 1080, fe = 0.75;
function Y({ sessionId: t }) {
  const r = S(null), a = S(null), n = S(null), u = S(0), i = S(!1), p = S({ x: 0, y: 0, opacity: 0, animFrame: null }), c = I((d, x) => {
    const h = a.current;
    if (!h) return;
    const f = h.getContext("2d");
    if (!f) return;
    const g = p.current;
    g.x = d, g.y = x, g.opacity = 1, g.animFrame !== null && cancelAnimationFrame(g.animFrame);
    const v = () => {
      g.opacity = Math.max(0, g.opacity - 0.04), f.clearRect(0, 0, A, R), g.opacity > 0 ? (f.save(), f.globalAlpha = g.opacity, f.beginPath(), f.arc(g.x, g.y, 14, 0, Math.PI * 2), f.strokeStyle = "#3b82f6", f.lineWidth = 2, f.stroke(), f.beginPath(), f.arc(g.x, g.y, 6, 0, Math.PI * 2), f.fillStyle = "rgba(59,130,246,0.7)", f.fill(), f.restore(), g.animFrame = requestAnimationFrame(v)) : (g.animFrame = null, f.clearRect(0, 0, A, R));
    };
    g.animFrame = requestAnimationFrame(v);
  }, []), o = I(() => {
    var h;
    if (i.current) return;
    const d = (h = n.current) == null ? void 0 : h.readyState;
    if (d === WebSocket.OPEN || d === WebSocket.CONNECTING) return;
    const x = new WebSocket(
      `${location.protocol === "https:" ? "wss" : "ws"}://${location.host}/api/apps/servicenow/browser/sessions/${t}/stream`
    );
    n.current = x, x.onopen = () => {
      u.current = 0;
    }, x.onmessage = (f) => {
      var g;
      try {
        const v = JSON.parse(f.data);
        if (v.type === "frame") {
          const C = new Image();
          C.onload = () => {
            const b = r.current;
            if (!b) return;
            const N = b.getContext("2d");
            N == null || N.drawImage(C, 0, 0);
          }, C.src = `data:image/jpeg;base64,${v.data}`;
        } else v.type === "cursor" ? c(v.x, v.y) : v.type === "end" && (i.current = !0, (g = n.current) == null || g.close());
      } catch {
      }
    }, x.onclose = (f) => {
      if (i.current || f && f.code === 4e3) {
        i.current = !0;
        return;
      }
      u.current < 3 && (u.current++, setTimeout(o, 1e3));
    }, x.onerror = () => x.close();
  }, [t, c]);
  w(() => (i.current = !1, o(), () => {
    var x;
    i.current = !0, (x = n.current) == null || x.close();
    const d = p.current;
    d.animFrame !== null && cancelAnimationFrame(d.animFrame);
  }), [o]);
  const l = Math.floor(A * fe);
  return /* @__PURE__ */ s("div", { style: {
    position: "relative",
    width: "100%",
    maxWidth: l,
    aspectRatio: `${A} / ${R}`,
    margin: "0 auto"
  }, children: [
    /* @__PURE__ */ e(
      "canvas",
      {
        ref: r,
        width: A,
        height: R,
        style: { width: "100%", height: "100%", display: "block", background: "#111" }
      }
    ),
    /* @__PURE__ */ e(
      "canvas",
      {
        ref: a,
        width: A,
        height: R,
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
    /* @__PURE__ */ s("div", { style: {
      position: "absolute",
      bottom: 4,
      right: 6,
      fontSize: 10,
      color: "rgba(255,255,255,0.4)",
      fontFamily: "monospace"
    }, children: [
      t.slice(0, 8),
      " · live"
    ] })
  ] });
}
function ge(t) {
  const r = new Date(t).getTime(), a = Math.floor((Date.now() - r) / 1e3);
  return a < 60 ? `${a}s` : a < 3600 ? `${Math.floor(a / 60)}m ${a % 60}s` : `${Math.floor(a / 3600)}h ${Math.floor(a % 3600 / 60)}m`;
}
function ye({ status: t }) {
  return /* @__PURE__ */ e("span", { className: `inline-block w-2 h-2 rounded-full ${t === "active" ? "bg-green-500" : t === "idle" ? "bg-yellow-500" : "bg-gray-400"} mr-1`, title: t });
}
function ve() {
  const { get: t } = E(), [r, a] = y([]), [n, u] = y(null), [i, p] = y(/* @__PURE__ */ new Set());
  S(null);
  const [c, o] = y(0);
  w(() => {
    const d = () => {
      t("/browser/sessions").then((h) => {
        const f = (h == null ? void 0 : h.sessions) ?? [];
        a(f), u((g) => g && f.some((v) => v.session_id === g) ? g : null);
      }).catch(() => a([]));
    };
    d();
    const x = setInterval(d, 5e3);
    return () => clearInterval(x);
  }, []), w(() => {
    const d = setInterval(() => o((x) => x + 1), 1e3);
    return () => clearInterval(d);
  }, []);
  const l = async (d) => {
    p((x) => new Set(x).add(d));
    try {
      await fetch(`/api/apps/servicenow/browser/sessions/${d}`, { method: "DELETE" }), a((x) => x.filter((h) => h.session_id !== d)), n === d && u(null);
    } catch {
    }
    p((x) => {
      const h = new Set(x);
      return h.delete(d), h;
    });
  };
  return /* @__PURE__ */ s(j, { children: [
    /* @__PURE__ */ e("div", { className: "flex items-center justify-between mb-2", children: /* @__PURE__ */ s(P, { children: [
      "Active Sessions",
      r.length > 0 && /* @__PURE__ */ e(L, { count: r.length })
    ] }) }),
    r.length === 0 ? /* @__PURE__ */ e("p", { className: "text-xs text-muted py-2", children: "No active browser sessions" }) : /* @__PURE__ */ s("div", { className: n ? "flex flex-col gap-2" : "flex flex-col gap-2 max-h-40 overflow-y-auto snd-scroll", children: [
      n && /* @__PURE__ */ e(
        "button",
        {
          onClick: () => u(null),
          className: "self-start mb-1 px-2 py-0.5 rounded text-xs bg-muted/20 hover:bg-muted/40 transition-colors",
          children: "← Back to all sessions"
        }
      ),
      (n ? r.filter((d) => d.session_id === n) : r).map((d) => /* @__PURE__ */ s("div", { className: "border border-border rounded-md overflow-hidden", children: [
        /* @__PURE__ */ s("div", { className: "flex items-center gap-2 px-3 py-2 text-xs", children: [
          /* @__PURE__ */ e(ye, { status: d.status }),
          /* @__PURE__ */ e("span", { className: "font-mono text-muted", title: d.session_id, children: d.session_id.slice(0, 8) }),
          /* @__PURE__ */ e("span", { className: "text-muted", children: "·" }),
          /* @__PURE__ */ e("span", { className: "text-muted", children: d.agent }),
          /* @__PURE__ */ e("span", { className: "flex-1 truncate text-muted max-w-xs", title: d.current_url, children: d.current_url || "—" }),
          /* @__PURE__ */ e("span", { className: "text-muted tabular-nums", children: ge(d.created_at) }),
          /* @__PURE__ */ s("div", { className: "ml-auto flex items-center gap-1", children: [
            /* @__PURE__ */ e(
              "button",
              {
                onClick: (x) => {
                  x.stopPropagation(), x.preventDefault(), window.open("/api/apps/servicenow/session-view?id=" + d.session_id, "_blank", "noopener,noreferrer");
                },
                className: "px-2 py-0.5 rounded text-xs bg-muted/20 hover:bg-muted/40 transition-colors",
                title: "Open live stream in a new tab",
                children: "↗"
              }
            ),
            /* @__PURE__ */ e(
              "button",
              {
                onClick: () => u(n === d.session_id ? null : d.session_id),
                className: `px-2 py-0.5 rounded text-xs transition-colors ${n === d.session_id ? "bg-blue-500/20 text-blue-400" : "bg-muted/20 hover:bg-muted/40"}`,
                title: n === d.session_id ? "Collapse stream" : "View live stream",
                children: n === d.session_id ? "▾ Hide" : "▸ View"
              }
            ),
            /* @__PURE__ */ e(
              "button",
              {
                onClick: () => l(d.session_id),
                disabled: i.has(d.session_id),
                className: "px-2 py-0.5 rounded text-xs bg-red-500/15 text-red-400 hover:bg-red-500/25 disabled:opacity-40 transition-colors",
                title: "Stop this browser session",
                children: "■ Stop"
              }
            )
          ] })
        ] }),
        n === d.session_id && /* @__PURE__ */ e("div", { className: "border-t border-border bg-black flex justify-center py-2", children: /* @__PURE__ */ e(Y, { sessionId: d.session_id }) })
      ] }, d.session_id))
    ] })
  ] });
}
function Ne(t, r) {
  const a = new Date(r).getTime() - new Date(t).getTime(), n = Math.floor(a / 1e3);
  return n < 60 ? `${n}s` : n < 3600 ? `${Math.floor(n / 60)}m ${n % 60}s` : `${Math.floor(n / 3600)}h ${Math.floor(n % 3600 / 60)}m`;
}
function we(t) {
  const r = new Date(t);
  return r.toLocaleDateString() + " " + r.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}
function W(t) {
  return `/api/apps/servicenow/browser/sessions/media?path=${encodeURIComponent(t)}`;
}
function ke({ dir: t }) {
  const { get: r } = E(), [a, n] = y([]), [u, i] = y(null);
  return w(() => {
    r(`/browser/sessions/screenshots?dir=${encodeURIComponent(t)}`).then((p) => n((p == null ? void 0 : p.files) ?? [])).catch(() => n([]));
  }, [t]), a.length === 0 ? /* @__PURE__ */ e("p", { className: "text-xs text-muted p-2", children: "No screenshots found in this session folder." }) : /* @__PURE__ */ s("div", { className: "p-2", children: [
    u && /* @__PURE__ */ e("div", { className: "mb-2", children: /* @__PURE__ */ e(
      "img",
      {
        src: W(u),
        alt: "screenshot",
        className: "max-w-full rounded border border-border",
        style: { maxHeight: 400 }
      }
    ) }),
    /* @__PURE__ */ e("div", { className: "flex flex-wrap gap-1", children: a.map((p) => /* @__PURE__ */ e(
      "img",
      {
        src: W(p),
        alt: "thumb",
        onClick: () => i(p === u ? null : p),
        className: `h-16 w-24 object-cover rounded border cursor-pointer transition-opacity ${p === u ? "border-blue-500 opacity-100" : "border-border opacity-70 hover:opacity-100"}`
      },
      p
    )) })
  ] });
}
function _e() {
  const { get: t } = E(), [r, a] = y([]), [n, u] = y(null), [i, p] = y(null);
  w(() => {
    t("/browser/sessions/history").then((o) => a((o == null ? void 0 : o.sessions) ?? [])).catch(() => a([]));
  }, []);
  const c = (o, l) => {
    n === o && i === l ? (u(null), p(null)) : (u(o), p(l));
  };
  return /* @__PURE__ */ s(j, { children: [
    /* @__PURE__ */ e("div", { className: "flex items-center justify-between mb-2", children: /* @__PURE__ */ s(P, { children: [
      "Saved Sessions",
      r.length > 0 && /* @__PURE__ */ e(L, { count: r.length })
    ] }) }),
    r.length === 0 ? /* @__PURE__ */ e("p", { className: "text-xs text-muted py-2", children: "No saved browser sessions yet" }) : /* @__PURE__ */ s("div", { className: n ? "flex flex-col gap-1" : "flex flex-col gap-1 max-h-80 overflow-y-auto snd-scroll", children: [
      n && /* @__PURE__ */ e(
        "button",
        {
          onClick: () => {
            u(null), p(null);
          },
          className: "self-start mb-1 px-2 py-0.5 rounded text-xs bg-muted/20 hover:bg-muted/40 transition-colors",
          children: "← Back to all sessions"
        }
      ),
      (n ? r.filter((o) => o.session_id === n) : r).map((o) => /* @__PURE__ */ s("div", { className: "rounded border border-border/40 overflow-hidden", children: [
        /* @__PURE__ */ s("div", { className: "flex items-center gap-2 px-2 py-1.5 text-xs", children: [
          /* @__PURE__ */ e("span", { className: "font-mono text-muted", title: o.session_id, children: o.session_id.slice(0, 8) }),
          /* @__PURE__ */ e("span", { className: "text-muted", children: "·" }),
          /* @__PURE__ */ e("span", { className: "text-muted", children: o.agent }),
          /* @__PURE__ */ e("span", { className: "text-muted", children: "·" }),
          /* @__PURE__ */ e("span", { className: "text-muted font-medium", children: o.instance || "—" }),
          /* @__PURE__ */ e("span", { className: "text-muted", children: "·" }),
          /* @__PURE__ */ e("span", { className: "text-muted", title: o.closed_at, children: we(o.closed_at) }),
          /* @__PURE__ */ e("span", { className: "text-muted tabular-nums", children: Ne(o.created_at, o.closed_at) }),
          /* @__PURE__ */ s("div", { className: "ml-auto flex items-center gap-1", children: [
            o.video_path && /* @__PURE__ */ e(
              "button",
              {
                onClick: () => c(o.session_id, "video"),
                className: `px-2 py-0.5 rounded text-xs transition-colors ${n === o.session_id && i === "video" ? "bg-blue-500/20 text-blue-400" : "bg-muted/20 hover:bg-muted/40"}`,
                title: "Play session recording",
                children: "🎬"
              }
            ),
            o.screenshot_dir && /* @__PURE__ */ e(
              "button",
              {
                onClick: () => c(o.session_id, "screenshots"),
                className: `px-2 py-0.5 rounded text-xs transition-colors ${n === o.session_id && i === "screenshots" ? "bg-blue-500/20 text-blue-400" : "bg-muted/20 hover:bg-muted/40"}`,
                title: "View screenshots",
                children: "📸"
              }
            )
          ] })
        ] }),
        n === o.session_id && i === "video" && o.video_path && /* @__PURE__ */ e("div", { className: "border-t border-border bg-black p-2 flex justify-center", children: /* @__PURE__ */ e(
          "video",
          {
            src: W(o.video_path),
            controls: !0,
            style: { maxWidth: "100%", maxHeight: 400, borderRadius: 4 }
          }
        ) }),
        n === o.session_id && i === "screenshots" && o.screenshot_dir && /* @__PURE__ */ e("div", { className: "border-t border-border", children: /* @__PURE__ */ e(ke, { dir: o.screenshot_dir }) })
      ] }, o.session_id))
    ] })
  ] });
}
const Ce = ["", "create", "update", "delete"], Se = ["", "success", "failure"];
function Ee({ reloadKey: t }) {
  const { get: r } = E(), [a, n] = y([]), [u, i] = y(""), [p, c] = y(""), [o, l] = y(""), [d, x] = y(""), [h, f] = y(""), [g, v] = y(null), C = I(() => {
    const b = new URLSearchParams();
    if (u && b.set("op", u), p && b.set("outcome", p), o && b.set("table", o), d) {
      const N = Date.parse(d + "T00:00:00");
      Number.isNaN(N) || b.set("since", String(Math.floor(N / 1e3)));
    }
    if (h) {
      const N = Date.parse(h + "T23:59:59");
      Number.isNaN(N) || b.set("until", String(Math.floor(N / 1e3)));
    }
    r(`/activity?${b.toString()}`).then((N) => {
      n(N.entries ?? []), v(null);
    }).catch(() => {
      n([]), v(null);
    });
  }, [r, u, p, o, d, h]);
  return w(C, [C, t]), /* @__PURE__ */ s(j, { children: [
    /* @__PURE__ */ s(P, { children: [
      "Activity log ",
      /* @__PURE__ */ e(L, { count: a.length })
    ] }),
    /* @__PURE__ */ s("div", { className: "mb-3 flex flex-wrap items-center gap-2 text-xs", children: [
      /* @__PURE__ */ e("select", { value: u, onChange: (b) => i(b.target.value), className: "rounded border border-border bg-transparent px-2 py-1", children: Ce.map((b) => /* @__PURE__ */ e("option", { value: b, children: b || "all ops" }, b)) }),
      /* @__PURE__ */ e("select", { value: p, onChange: (b) => c(b.target.value), className: "rounded border border-border bg-transparent px-2 py-1", children: Se.map((b) => /* @__PURE__ */ e("option", { value: b, children: b || "all outcomes" }, b)) }),
      /* @__PURE__ */ e(
        "input",
        {
          value: o,
          onChange: (b) => l(b.target.value),
          placeholder: "filter table…",
          className: "rounded border border-border bg-transparent px-2 py-1"
        }
      ),
      /* @__PURE__ */ s("label", { className: "flex items-center gap-1 text-muted", children: [
        "from",
        /* @__PURE__ */ e(
          "input",
          {
            type: "date",
            value: d,
            onChange: (b) => x(b.target.value),
            className: "rounded border border-border bg-transparent px-2 py-1"
          }
        )
      ] }),
      /* @__PURE__ */ s("label", { className: "flex items-center gap-1 text-muted", children: [
        "to",
        /* @__PURE__ */ e(
          "input",
          {
            type: "date",
            value: h,
            onChange: (b) => f(b.target.value),
            className: "rounded border border-border bg-transparent px-2 py-1"
          }
        )
      ] }),
      (d || h) && /* @__PURE__ */ e(
        "button",
        {
          type: "button",
          onClick: () => {
            x(""), f("");
          },
          className: "rounded border border-border px-2 py-1 text-muted hover:bg-muted/20",
          children: "clear dates"
        }
      )
    ] }),
    a.length === 0 ? /* @__PURE__ */ e("p", { className: "text-sm text-muted", children: "No activity recorded yet." }) : /* @__PURE__ */ e("div", { className: "overflow-x-auto", children: /* @__PURE__ */ s("table", { className: "w-full text-left text-xs", children: [
      /* @__PURE__ */ e("thead", { className: "text-muted", children: /* @__PURE__ */ s("tr", { children: [
        /* @__PURE__ */ e("th", { className: "py-1 pr-3 w-4" }),
        /* @__PURE__ */ e("th", { className: "py-1 pr-3", children: "When" }),
        /* @__PURE__ */ e("th", { className: "py-1 pr-3", children: "Instance" }),
        /* @__PURE__ */ e("th", { className: "py-1 pr-3", children: "Op" }),
        /* @__PURE__ */ e("th", { className: "py-1 pr-3", children: "Table" }),
        /* @__PURE__ */ e("th", { className: "py-1 pr-3", children: "Scope" }),
        /* @__PURE__ */ e("th", { className: "py-1 pr-3", children: "Update set" }),
        /* @__PURE__ */ e("th", { className: "py-1 pr-3", children: "Outcome" })
      ] }) }),
      /* @__PURE__ */ e("tbody", { children: a.map((b, N) => {
        const U = !!(b.request && Object.keys(b.request).length) || !!(b.response && Object.keys(b.response).length), O = g === N;
        return /* @__PURE__ */ s(T, { children: [
          /* @__PURE__ */ s(
            "tr",
            {
              className: "cursor-pointer border-t border-border/50 hover:bg-muted/10",
              onClick: () => v(O ? null : N),
              title: "Click to view request / response payload",
              children: [
                /* @__PURE__ */ e("td", { className: "py-1 pr-3 font-mono text-muted", children: O ? "▾" : "▸" }),
                /* @__PURE__ */ e("td", { className: "py-1 pr-3 font-mono", children: $e(b.timestamp) }),
                /* @__PURE__ */ e("td", { className: "py-1 pr-3", children: b.instance }),
                /* @__PURE__ */ e("td", { className: "py-1 pr-3 font-mono", children: b.op }),
                /* @__PURE__ */ e("td", { className: "py-1 pr-3 font-mono", children: b.table }),
                /* @__PURE__ */ e("td", { className: "py-1 pr-3 font-mono", children: G(b.scope) }),
                /* @__PURE__ */ e("td", { className: "py-1 pr-3 font-mono", children: G(b.update_set) }),
                /* @__PURE__ */ e("td", { className: "py-1 pr-3", children: /* @__PURE__ */ e(ie, { ok: b.outcome === "success", label: b.outcome }) })
              ]
            },
            N
          ),
          O && /* @__PURE__ */ s("tr", { className: "border-t border-border/30 bg-muted/5", children: [
            /* @__PURE__ */ e("td", {}),
            /* @__PURE__ */ e("td", { colSpan: 7, className: "py-2 pr-3", children: U ? /* @__PURE__ */ s("div", { className: "space-y-2", children: [
              /* @__PURE__ */ s("div", { className: "mb-1 text-muted", children: [
                "sys_id: ",
                /* @__PURE__ */ e("span", { className: "font-mono", children: b.sys_id || "—" })
              ] }),
              /* @__PURE__ */ e(K, { label: "Request", value: b.request }),
              /* @__PURE__ */ e(K, { label: "Response", value: b.response }),
              /* @__PURE__ */ e("p", { className: "text-[10px] text-muted", children: "Sensitive fields are redacted before storage." })
            ] }) : /* @__PURE__ */ e("p", { className: "text-muted", children: "No payload captured for this entry." }) })
          ] }, `${N}-detail`)
        ] });
      }) })
    ] }) })
  ] });
}
function $e(t) {
  return t ? new Date(t * 1e3).toLocaleString() : "—";
}
function G(t) {
  return t ? t.slice(0, 8) + "…" : "—";
}
function Ie(t) {
  try {
    return JSON.stringify(t ?? {}, null, 2);
  } catch {
    return String(t);
  }
}
const V = 12;
function K({ label: t, value: r }) {
  const [a, n] = y(""), [u, i] = y(!1), c = Ie(r).split(`
`), o = a.trim().toLowerCase(), l = o ? c.map((h, f) => ({ line: h, n: f + 1 })).filter((h) => h.line.toLowerCase().includes(o)) : c.map((h, f) => ({ line: h, n: f + 1 })), d = u || o ? l : l.slice(0, V), x = !u && !o && l.length > V;
  return /* @__PURE__ */ s("div", { className: "rounded border border-border/50 bg-background/50", children: [
    /* @__PURE__ */ s("div", { className: "flex items-center gap-2 border-b border-border/40 px-2 py-1 text-[11px]", children: [
      /* @__PURE__ */ e("span", { className: "text-muted", children: t }),
      /* @__PURE__ */ s("span", { className: "text-muted/60", children: [
        c.length,
        " lines"
      ] }),
      /* @__PURE__ */ e(
        "input",
        {
          value: a,
          onChange: (h) => n(h.target.value),
          placeholder: "search…",
          className: "ml-auto w-28 rounded border border-border/50 bg-transparent px-1.5 py-0.5"
        }
      ),
      /* @__PURE__ */ e(
        "button",
        {
          type: "button",
          onClick: () => i((h) => !h),
          className: "rounded border border-border/50 px-1.5 py-0.5 hover:bg-muted/20",
          title: u ? "Collapse" : "Expand",
          children: u ? "Collapse" : "Expand"
        }
      )
    ] }),
    /* @__PURE__ */ s("div", { className: "max-h-80 overflow-y-auto font-mono text-[11px] leading-relaxed snd-scroll", children: [
      d.length === 0 ? /* @__PURE__ */ e("div", { className: "px-2 py-1 text-muted", children: "no matching lines" }) : d.map((h) => /* @__PURE__ */ s("div", { className: "flex", children: [
        /* @__PURE__ */ e("span", { className: "select-none border-r border-border/30 px-2 text-right text-muted/50", style: { minWidth: "3ch" }, children: h.n }),
        /* @__PURE__ */ e("span", { className: "whitespace-pre-wrap break-all px-2", children: De(h.line, o) })
      ] }, h.n)),
      x && /* @__PURE__ */ s(
        "button",
        {
          type: "button",
          onClick: () => i(!0),
          className: "w-full px-2 py-1 text-left text-muted hover:bg-muted/20",
          children: [
            "…",
            l.length - V,
            " more lines — expand"
          ]
        }
      )
    ] })
  ] });
}
function De(t, r) {
  if (!r) return t;
  const a = t.toLowerCase().indexOf(r);
  return a === -1 ? t : /* @__PURE__ */ s(T, { children: [
    t.slice(0, a),
    /* @__PURE__ */ e("mark", { className: "bg-yellow-400/40", children: t.slice(a, a + r.length) }),
    t.slice(a + r.length)
  ] });
}
const F = ({ char: t, className: r }) => /* @__PURE__ */ e(
  "span",
  {
    "aria-hidden": !0,
    className: r,
    style: { display: "inline-flex", alignItems: "center", justifyContent: "center", lineHeight: 1 },
    children: t
  }
), B = {
  name: "ServiceNow",
  version: "0.2.0",
  description: "Develop ServiceNow integrations end to end across an API lane and a browser lane.",
  docsUrl: "https://github.com/kenspy/kirocrew-servicenow#readme",
  githubUrl: "https://github.com/kenspy/kirocrew-servicenow",
  author: "Markenson G",
  authorUrl: "https://www.linkedin.com/in/markensongilles",
  disclaimerVendor: "ServiceNow"
};
function Ae() {
  const [t, r] = y(!1), [a, n] = y(!1), [u, i] = y(!1), p = S(null);
  w(() => {
    if (!t) return;
    const l = (x) => {
      p.current && !p.current.contains(x.target) && r(!1);
    }, d = (x) => {
      x.key === "Escape" && r(!1);
    };
    return document.addEventListener("mousedown", l), document.addEventListener("keydown", d), () => {
      document.removeEventListener("mousedown", l), document.removeEventListener("keydown", d);
    };
  }, [t]);
  const c = (l) => {
    window.open(l, "_blank", "noopener,noreferrer"), r(!1);
  };
  return /* @__PURE__ */ s("div", { ref: p, className: "relative", children: [
    /* @__PURE__ */ e(
      "button",
      {
        type: "button",
        "aria-label": "Support",
        "aria-haspopup": "menu",
        "aria-expanded": t,
        onClick: () => r((l) => !l),
        className: "inline-flex items-center justify-center rounded-md border border-border p-1.5 text-muted transition-colors hover:bg-muted/20 hover:text-foreground",
        children: /* @__PURE__ */ e(F, { char: "❔", className: "h-4 w-4 text-base" })
      }
    ),
    t && /* @__PURE__ */ e(
      "div",
      {
        role: "menu",
        className: "absolute right-0 top-full z-50 mt-1 min-w-[9rem] overflow-hidden rounded-md border border-border bg-popover py-1 text-popover-foreground shadow-lg",
        style: { background: "var(--popover, var(--card, #1a1a1a))" },
        children: [
          { key: "docs", label: "Docs", glyph: "📖", onClick: () => c(B.docsUrl) },
          { key: "about", label: "About", glyph: "ℹ️", onClick: () => {
            n(!0), r(!1);
          } }
        ].map((l) => /* @__PURE__ */ s(
          "button",
          {
            role: "menuitem",
            type: "button",
            onClick: l.onClick,
            className: "flex w-full items-center gap-2.5 px-3 py-1.5 text-left text-sm text-foreground transition-colors hover:bg-muted/30",
            children: [
              /* @__PURE__ */ e(F, { char: l.glyph, className: "h-4 w-5 shrink-0 text-base" }),
              l.label
            ]
          },
          l.key
        ))
      }
    ),
    a && /* @__PURE__ */ e(
      Oe,
      {
        app: B,
        onClose: () => n(!1),
        onOpenChangelog: () => {
          n(!1), i(!0);
        }
      }
    ),
    u && /* @__PURE__ */ e(Te, { onClose: () => i(!1), currentVersion: B.version })
  ] });
}
function Oe({
  app: t,
  onClose: r,
  onOpenChangelog: a
}) {
  return w(() => {
    const n = (u) => {
      u.key === "Escape" && r();
    };
    return document.addEventListener("keydown", n), () => document.removeEventListener("keydown", n);
  }, [r]), /* @__PURE__ */ e(
    "div",
    {
      className: "fixed inset-0 z-[100] flex items-center justify-center p-4",
      style: { background: "rgba(0,0,0,0.5)" },
      onMouseDown: r,
      children: /* @__PURE__ */ s(
        "div",
        {
          className: "w-full max-w-sm rounded-lg border border-border p-5 shadow-xl",
          style: { background: "var(--card, #1a1a1a)", color: "var(--foreground, #e5e5e5)" },
          onMouseDown: (n) => n.stopPropagation(),
          children: [
            /* @__PURE__ */ s("div", { className: "mb-3 flex items-start justify-between", children: [
              /* @__PURE__ */ s("div", { className: "flex items-center gap-2", children: [
                /* @__PURE__ */ e(F, { char: "ℹ️", className: "h-5 w-5" }),
                /* @__PURE__ */ e("h2", { className: "text-base font-semibold", children: "About" })
              ] }),
              /* @__PURE__ */ e(
                "button",
                {
                  type: "button",
                  "aria-label": "Close",
                  onClick: r,
                  className: "rounded p-1 text-muted transition-colors hover:bg-muted/20 hover:text-foreground",
                  children: /* @__PURE__ */ e(Q, { className: "h-4 w-4" })
                }
              )
            ] }),
            /* @__PURE__ */ e("p", { className: "mb-3 text-sm text-muted", children: t.description }),
            /* @__PURE__ */ s("dl", { className: "space-y-1 text-sm", children: [
              /* @__PURE__ */ s("div", { className: "flex justify-between", children: [
                /* @__PURE__ */ e("dt", { className: "text-muted", children: "Version" }),
                /* @__PURE__ */ e("dd", { children: /* @__PURE__ */ e(
                  "button",
                  {
                    type: "button",
                    onClick: a,
                    title: "View changelog",
                    className: "font-mono text-blue-400 hover:underline",
                    children: t.version
                  }
                ) })
              ] }),
              /* @__PURE__ */ s("div", { className: "flex justify-between", children: [
                /* @__PURE__ */ e("dt", { className: "text-muted", children: "Author" }),
                /* @__PURE__ */ e("dd", { children: /* @__PURE__ */ e(
                  "a",
                  {
                    href: t.authorUrl,
                    target: "_blank",
                    rel: "noopener noreferrer",
                    className: "text-blue-400 hover:underline",
                    children: t.author
                  }
                ) })
              ] }),
              /* @__PURE__ */ s("div", { className: "flex justify-between", children: [
                /* @__PURE__ */ e("dt", { className: "text-muted", children: "Repository" }),
                /* @__PURE__ */ e("dd", { children: /* @__PURE__ */ e(
                  "a",
                  {
                    href: t.githubUrl,
                    target: "_blank",
                    rel: "noopener noreferrer",
                    className: "text-blue-400 hover:underline",
                    children: "GitHub"
                  }
                ) })
              ] })
            ] }),
            /* @__PURE__ */ s("p", { className: "mt-4 border-t border-border pt-3 text-xs leading-relaxed text-muted", children: [
              "This is an unofficial, independent app. The developer is not affiliated with, endorsed by, or sponsored by ",
              t.disclaimerVendor,
              ". All product names and trademarks are the property of their respective owners."
            ] })
          ]
        }
      )
    }
  );
}
function Me(t) {
  const r = [];
  let a = null, n = null;
  for (const u of t.split(`
`)) {
    const i = u.trimEnd(), p = i.match(/^##\s+\[([^\]]+)\]\s*-\s*(.+)$/);
    if (p) {
      a = { version: p[1], date: p[2].trim(), sections: [] }, r.push(a), n = null;
      continue;
    }
    const c = i.match(/^###\s+(.+)$/);
    if (c && a) {
      n = { heading: c[1].trim(), items: [] }, a.sections.push(n);
      continue;
    }
    const o = i.match(/^[-*]\s+(.+)$/);
    o && a && (n || (n = { heading: "", items: [] }, a.sections.push(n)), n.items.push(Re(o[1])));
  }
  return r;
}
function Re(t) {
  return t.replace(/\*\*(.+?)\*\*/g, "$1").replace(/`(.+?)`/g, "$1").replace(/\[(.+?)\]\((.+?)\)/g, "$1");
}
function Te({
  onClose: t,
  currentVersion: r
}) {
  const { get: a } = E(), [n, u] = y(null), [i, p] = y(null);
  return w(() => {
    const c = (o) => {
      o.key === "Escape" && t();
    };
    return document.addEventListener("keydown", c), () => document.removeEventListener("keydown", c);
  }, [t]), w(() => {
    let c = !0;
    return a("/changelog").then((o) => {
      c && u(Me((o == null ? void 0 : o.markdown) || ""));
    }).catch(() => c && p("Could not load the changelog.")), () => {
      c = !1;
    };
  }, [a]), /* @__PURE__ */ e(
    "div",
    {
      className: "fixed inset-0 z-[100] flex items-center justify-center p-4",
      style: { background: "rgba(0,0,0,0.5)" },
      onMouseDown: t,
      children: /* @__PURE__ */ s(
        "div",
        {
          className: "flex max-h-[80vh] w-full max-w-lg flex-col rounded-lg border border-border shadow-xl",
          style: { background: "var(--card, #1a1a1a)", color: "var(--foreground, #e5e5e5)" },
          onMouseDown: (c) => c.stopPropagation(),
          children: [
            /* @__PURE__ */ s("div", { className: "flex items-start justify-between border-b border-border p-5 pb-3", children: [
              /* @__PURE__ */ s("div", { className: "flex items-center gap-2", children: [
                /* @__PURE__ */ e(F, { char: "📝", className: "h-5 w-5" }),
                /* @__PURE__ */ e("h2", { className: "text-base font-semibold", children: "Changelog" })
              ] }),
              /* @__PURE__ */ e(
                "button",
                {
                  type: "button",
                  "aria-label": "Close",
                  onClick: t,
                  className: "rounded p-1 text-muted transition-colors hover:bg-muted/20 hover:text-foreground",
                  children: /* @__PURE__ */ e(Q, { className: "h-4 w-4" })
                }
              )
            ] }),
            /* @__PURE__ */ s("div", { className: "overflow-y-auto p-5 pt-4", children: [
              i && /* @__PURE__ */ e("p", { className: "text-sm text-red-400", children: i }),
              !i && n === null && /* @__PURE__ */ e("p", { className: "text-sm text-muted", children: "Loading…" }),
              !i && n !== null && n.length === 0 && /* @__PURE__ */ e("p", { className: "text-sm text-muted", children: "No changelog entries found." }),
              n == null ? void 0 : n.map((c) => /* @__PURE__ */ s("section", { className: "mb-5 last:mb-0", children: [
                /* @__PURE__ */ s("div", { className: "mb-2 flex items-baseline gap-2", children: [
                  /* @__PURE__ */ e("h3", { className: "font-mono text-sm font-semibold", children: c.version }),
                  c.version === r && /* @__PURE__ */ e("span", { className: "rounded bg-green-500/15 px-1.5 py-0.5 text-[10px] font-medium text-green-500", children: "current" }),
                  /* @__PURE__ */ e("span", { className: "text-xs text-muted", children: c.date })
                ] }),
                c.sections.map((o, l) => /* @__PURE__ */ s("div", { className: "mb-2 last:mb-0", children: [
                  o.heading && /* @__PURE__ */ e("div", { className: "text-xs font-semibold uppercase tracking-wide text-muted", children: o.heading }),
                  /* @__PURE__ */ e("ul", { className: "ml-4 list-disc space-y-0.5 text-sm", children: o.items.map((d, x) => /* @__PURE__ */ e("li", { children: d }, x)) })
                ] }, l))
              ] }, c.version))
            ] })
          ]
        }
      )
    }
  );
}
const J = "snd:open-session";
function Ve() {
  const [t, r] = y(0), [a, n] = y(null), u = () => r((i) => i + 1);
  return w(() => {
    const i = (p) => {
      const c = p.detail;
      c && n(c);
    };
    return window.addEventListener(J, i), () => window.removeEventListener(J, i);
  }, []), a ? /* @__PURE__ */ s("div", { style: {
    position: "fixed",
    inset: 0,
    background: "#000",
    zIndex: 1e3,
    display: "flex",
    flexDirection: "column",
    alignItems: "center"
  }, children: [
    /* @__PURE__ */ s("div", { style: {
      width: "100%",
      display: "flex",
      alignItems: "center",
      justifyContent: "space-between",
      padding: "8px 16px",
      background: "rgba(0,0,0,0.8)",
      borderBottom: "1px solid #222"
    }, children: [
      /* @__PURE__ */ s("span", { style: { color: "#888", fontSize: 11, fontFamily: "monospace" }, children: [
        "Browser Session · ",
        a.slice(0, 8),
        " · live"
      ] }),
      /* @__PURE__ */ e(
        "button",
        {
          onClick: () => n(null),
          style: {
            background: "transparent",
            border: "1px solid #444",
            color: "#aaa",
            borderRadius: 4,
            padding: "2px 10px",
            cursor: "pointer",
            fontSize: 12
          },
          children: "✕ Close"
        }
      )
    ] }),
    /* @__PURE__ */ e("div", { style: { flex: 1, width: "100%", display: "flex", alignItems: "center", justifyContent: "center" }, children: /* @__PURE__ */ e(Y, { sessionId: a }) })
  ] }) : /* @__PURE__ */ s(T, { children: [
    /* @__PURE__ */ e("style", { children: `
        .snd-scroll { scrollbar-width: thin; scrollbar-color: transparent transparent; }
        .snd-scroll::-webkit-scrollbar { width: 8px; height: 8px; }
        .snd-scroll::-webkit-scrollbar-track { background: transparent; }
        .snd-scroll::-webkit-scrollbar-thumb {
          background-color: transparent;
          border-radius: 8px;
          transition: background-color 0.2s ease;
        }
        .snd-scroll:hover { scrollbar-color: rgba(148,163,184,0.5) transparent; }
        .snd-scroll:hover::-webkit-scrollbar-thumb { background-color: rgba(148,163,184,0.5); }
        .snd-scroll:hover::-webkit-scrollbar-thumb:hover { background-color: rgba(148,163,184,0.8); }
      ` }),
    /* @__PURE__ */ s("div", { className: "relative", children: [
      /* @__PURE__ */ e(
        re,
        {
          title: "ServiceNow",
          subtitle: "Agent activity on your ServiceNow instances"
        }
      ),
      /* @__PURE__ */ e("div", { className: "absolute right-6 top-5", children: /* @__PURE__ */ e(Ae, {}) })
    ] }),
    /* @__PURE__ */ s("div", { className: "px-6 pb-8 overflow-y-auto flex-1 min-h-0 space-y-4 snd-scroll", children: [
      /* @__PURE__ */ s("div", { className: "grid grid-cols-1 gap-4 md:grid-cols-2", children: [
        /* @__PURE__ */ e(he, { onSwitch: u }),
        /* @__PURE__ */ e(be, {})
      ] }),
      /* @__PURE__ */ s("div", { className: "grid grid-cols-1 gap-4 md:grid-cols-2", children: [
        /* @__PURE__ */ e(ve, {}),
        /* @__PURE__ */ e(_e, {})
      ] }),
      /* @__PURE__ */ e(Ee, { reloadKey: t })
    ] })
  ] });
}
export {
  J as SESSION_OPEN_EVENT,
  Ve as default
};
