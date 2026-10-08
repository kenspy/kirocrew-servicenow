import { jsx as e, jsxs as s, Fragment as P } from "react/jsx-runtime";
import { Card as F, CardTitle as M, PageHeader as te } from "@kirocrew/app-sdk/ui";
import { useCallback as $, useState as y, useEffect as k, useRef as I } from "react";
import { Plus as se, MessageSquare as ne } from "lucide-react";
import { useAppApi as K, useNavigate as re, useChatLauncher as ae } from "@kirocrew/app-sdk";
const H = "/api/apps/servicenow";
function D() {
  const t = K(), o = $((n) => t.get(`${H}${n}`), [t]), r = $(
    (n, d) => t.post(`${H}${n}`, d),
    [t]
  );
  return { get: o, post: r };
}
function oe({ ok: t, label: o }) {
  return /* @__PURE__ */ s(
    "span",
    {
      className: "inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium " + (t ? "bg-green-500/15 text-green-500" : "bg-red-500/15 text-red-500"),
      children: [
        /* @__PURE__ */ e("span", { className: "h-1.5 w-1.5 rounded-full " + (t ? "bg-green-500" : "bg-red-500") }),
        o
      ]
    }
  );
}
function j({ count: t }) {
  return /* @__PURE__ */ e(
    "span",
    {
      className: "ml-2 rounded bg-muted/30 px-2 py-0.5 text-[11px] font-medium text-muted",
      children: t
    }
  );
}
function le({ perms: t }) {
  const o = ["create", "read", "update", "delete"].filter((r) => t == null ? void 0 : t[r]);
  return /* @__PURE__ */ e("div", { className: "flex gap-1", children: o.map((r) => /* @__PURE__ */ e(
    "span",
    {
      title: r.charAt(0).toUpperCase() + r.slice(1),
      className: "rounded px-1.5 py-0.5 text-[10px] font-mono uppercase bg-blue-500/15 text-blue-400",
      children: r[0]
    },
    r
  )) });
}
const V = {
  connected: "bg-green-500",
  read_disabled: "bg-yellow-500",
  auth_failed: "bg-red-500",
  error: "bg-red-500",
  unknown: "bg-gray-400"
};
function ce({ state: t, message: o }) {
  const r = V[t ?? "unknown"] ?? V.unknown;
  return /* @__PURE__ */ s("span", { className: "group relative inline-flex items-center", children: [
    /* @__PURE__ */ e("span", { className: "h-2 w-2 rounded-full " + r }),
    /* @__PURE__ */ e("span", { className: "pointer-events-none absolute left-1/2 top-full z-10 mt-1 -translate-x-1/2 whitespace-nowrap rounded bg-black/80 px-2 py-1 text-[11px] text-white opacity-0 transition-opacity group-hover:opacity-100", children: o || t || "unknown" })
  ] });
}
const R = "***************", ie = ["create", "read", "update", "delete"];
function de({ edit: t, onClose: o, onSaved: r }) {
  const { post: n } = D(), d = !!t, [u, b] = y({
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
  }), [x, a] = y("connection"), [i, c] = y(
    (t == null ? void 0 : t.permissions) ?? { read: !0, create: !1, update: !1, delete: !1 }
  ), [f, m] = y(null), [h, g] = y(!1), v = (l, w) => b((_) => ({ ..._, [l]: w })), [S, p] = y({}), N = () => {
    const l = { ...u };
    return l.client_secret === R && (l.client_secret = ""), l.password === R && (l.password = ""), l.tester_password === R && (l.tester_password = ""), l;
  }, L = async () => {
    g(!0), m(null);
    const l = N(), w = d && t ? { ...l, id: t.id } : l;
    try {
      m(await n("/instances/test", w));
    } catch (_) {
      m({ ok: !1, message: String(_) });
    } finally {
      g(!1);
    }
  }, A = async () => {
    g(!0);
    try {
      const l = N();
      d && t ? (l.name.trim() && l.name !== t.name && await n("/instances/rename", { id: t.id, name: l.name.trim() }), await n("/instances/permissions", { id: t.id, ...i }), await n("/instances", { ...l, id: t.id, permissions: i }), (l.tester_username !== (t.tester_username ?? "") || l.tester_password) && await n("/instances/tester-credential", {
        id: t.id,
        tester_username: l.tester_username,
        tester_password: l.tester_password
      }), await n("/instances/evidence-path", {
        id: t.id,
        evidence_path: l.evidence_path
      }), await n("/instances/privacy-mode", {
        id: t.id,
        enabled: l.privacy_mode
      })) : await n("/instances", { ...l, permissions: i }), r(), o();
    } catch (l) {
      m({ ok: !1, message: "Save failed: " + String(l) });
    } finally {
      g(!1);
    }
  }, Q = async () => {
    if (t) {
      g(!0);
      try {
        await n("/instances/deactivate", {}), r(), o();
      } catch (l) {
        m({ ok: !1, message: "Deactivate failed: " + String(l) });
      } finally {
        g(!1);
      }
    }
  }, X = async () => {
    if (t) {
      g(!0);
      try {
        await n("/instances/active", { id: t.id }), r(), o();
      } catch (l) {
        m({ ok: !1, message: "Set active failed: " + String(l) });
      } finally {
        g(!1);
      }
    }
  }, Y = async () => {
    if (t) {
      g(!0);
      try {
        await n("/instances/tester-credential/clear", { id: t.id }), b((l) => ({ ...l, tester_username: "", tester_password: "" })), m({ ok: !0, message: "Impersonator credential cleared." });
      } catch (l) {
        m({ ok: !1, message: "Clear failed: " + String(l) });
      } finally {
        g(!1);
      }
    }
  }, Z = async () => {
    if (t && confirm(`Delete instance "${t.name}"? Its stored secrets are removed too.`)) {
      g(!0);
      try {
        await n("/instances/delete", { id: t.id }), r(), o();
      } catch (l) {
        m({ ok: !1, message: "Delete failed: " + String(l) });
      } finally {
        g(!1);
      }
    }
  }, E = (l, w, _ = "text", C = !1) => /* @__PURE__ */ s("label", { className: "block text-xs", children: [
    /* @__PURE__ */ e("span", { className: "text-muted", children: w }),
    /* @__PURE__ */ e(
      "input",
      {
        type: _,
        value: u[l],
        readOnly: C,
        onChange: (ee) => v(l, ee.target.value),
        className: "mt-0.5 w-full rounded border border-border bg-transparent px-2 py-1 " + (C ? "opacity-60" : "")
      }
    )
  ] }), U = (l, w) => {
    const _ = !!S[l];
    return /* @__PURE__ */ s("label", { className: "block text-xs", children: [
      /* @__PURE__ */ e("span", { className: "text-muted", children: w }),
      /* @__PURE__ */ s("div", { className: "relative mt-0.5", children: [
        /* @__PURE__ */ e(
          "input",
          {
            type: _ ? "text" : "password",
            value: u[l],
            onChange: (C) => v(l, C.target.value),
            className: "w-full rounded border border-border bg-transparent px-2 py-1 pr-8"
          }
        ),
        /* @__PURE__ */ e(
          "button",
          {
            type: "button",
            tabIndex: -1,
            onClick: () => p((C) => ({ ...C, [l]: !C[l] })),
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
      /* @__PURE__ */ e("span", { className: "text-xs font-semibold", children: d ? `Edit ${t.name}` : "Register instance" }),
      d && (t == null ? void 0 : t.active) && /* @__PURE__ */ e(
        "button",
        {
          type: "button",
          disabled: h,
          onClick: Q,
          className: "rounded border border-border px-2 py-0.5 text-[11px] hover:bg-muted/20 disabled:opacity-50",
          children: "Deactivate"
        }
      ),
      d && !(t != null && t.active) && /* @__PURE__ */ e(
        "button",
        {
          type: "button",
          disabled: h,
          onClick: X,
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
          onClick: () => a("connection"),
          className: "px-2 py-1 text-xs " + (x === "connection" ? "border-b-2 border-blue-500 text-foreground" : "text-muted hover:text-foreground"),
          children: "Connection"
        }
      ),
      /* @__PURE__ */ s(
        "button",
        {
          type: "button",
          onClick: () => a("impersonator"),
          className: "flex items-center gap-1 px-2 py-1 text-xs " + (x === "impersonator" ? "border-b-2 border-blue-500 text-foreground" : "text-muted hover:text-foreground"),
          children: [
            "Impersonator",
            (u.tester_password === R || d && (t == null ? void 0 : t.tester_password_masked)) && /* @__PURE__ */ e("span", { className: "h-1.5 w-1.5 rounded-full bg-green-500", title: "Impersonator credential set" })
          ]
        }
      ),
      /* @__PURE__ */ e(
        "button",
        {
          type: "button",
          onClick: () => a("settings"),
          className: "px-2 py-1 text-xs " + (x === "settings" ? "border-b-2 border-blue-500 text-foreground" : "text-muted hover:text-foreground"),
          children: "Settings"
        }
      )
    ] }),
    x === "connection" && /* @__PURE__ */ s("div", { className: "space-y-2", children: [
      E("name", "Name (e.g. dev, prod)"),
      E("url", "Instance URL (https://xxx.service-now.com)"),
      /* @__PURE__ */ s("label", { className: "block text-xs", children: [
        /* @__PURE__ */ e("span", { className: "text-muted", children: "Auth" }),
        /* @__PURE__ */ s(
          "select",
          {
            value: u.auth_kind,
            onChange: (l) => v("auth_kind", l.target.value),
            className: "mt-0.5 w-full rounded border border-border bg-transparent px-2 py-1",
            children: [
              /* @__PURE__ */ e("option", { value: "client_credentials", children: "OAuth 2.0 (Client Credentials)" }),
              /* @__PURE__ */ e("option", { value: "basic", children: "Basic Auth" })
            ]
          }
        )
      ] }),
      u.auth_kind === "client_credentials" ? /* @__PURE__ */ s(P, { children: [
        U("client_id", "Client ID"),
        E("client_secret", "Client secret", "password")
      ] }) : /* @__PURE__ */ s(P, { children: [
        E("username", "Username"),
        E("password", "Password", "password")
      ] }),
      /* @__PURE__ */ s("div", { className: "pt-1", children: [
        /* @__PURE__ */ e("span", { className: "text-xs text-muted", children: "Permissions" }),
        /* @__PURE__ */ e("div", { className: "mt-1 flex gap-3", children: ie.map((l) => /* @__PURE__ */ s("label", { className: "flex items-center gap-1 text-xs", children: [
          /* @__PURE__ */ e(
            "input",
            {
              type: "checkbox",
              checked: !!i[l],
              onChange: (w) => c((_) => ({ ..._, [l]: w.target.checked }))
            }
          ),
          l
        ] }, l)) })
      ] })
    ] }),
    x === "impersonator" && /* @__PURE__ */ s("div", { className: "space-y-2", children: [
      /* @__PURE__ */ s("p", { className: "text-[11px] text-muted", children: [
        "Browser-lane login the tester agent uses to Impersonate end users. Needs the",
        /* @__PURE__ */ e("span", { className: "font-medium", children: " impersonator" }),
        " or ",
        /* @__PURE__ */ e("span", { className: "font-medium", children: "admin" }),
        " role. High privilege; stored write-only. Optional — leave blank to use attach mode."
      ] }),
      U("tester_username", "Impersonator username"),
      E("tester_password", "Impersonator password", "password"),
      d && (u.tester_password === R || (t == null ? void 0 : t.tester_password_masked)) && /* @__PURE__ */ e(
        "button",
        {
          type: "button",
          disabled: h,
          onClick: Y,
          className: "rounded border border-red-500/40 px-2 py-1 text-[11px] text-red-500 hover:bg-red-500/10 disabled:opacity-50",
          children: "Clear impersonator credential"
        }
      )
    ] }),
    x === "settings" && /* @__PURE__ */ s("div", { className: "space-y-3", children: [
      /* @__PURE__ */ e("p", { className: "text-[11px] text-muted", children: "Configure where browser-lane test artifacts are saved." }),
      /* @__PURE__ */ s("label", { className: "block text-xs", children: [
        /* @__PURE__ */ e("span", { className: "text-muted", children: "Session folder" }),
        /* @__PURE__ */ e(
          "input",
          {
            type: "text",
            value: u.evidence_path,
            onChange: (l) => v("evidence_path", l.target.value),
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
            checked: !!u.privacy_mode,
            onChange: (l) => b((w) => ({ ...w, privacy_mode: l.target.checked })),
            className: "mt-0.5"
          }
        ),
        /* @__PURE__ */ s("span", { children: [
          /* @__PURE__ */ e("span", { className: "text-foreground", children: "Privacy mode" }),
          /* @__PURE__ */ e("span", { className: "mt-0.5 block text-[10px] text-muted", children: "Blurs sensitive fields (passwords, SSN, phone, email, DOB, account/card numbers) in the live stream, video, and screenshots. Applied before first paint — no unblurred flash. Verification still reads true values from the DOM." })
        ] })
      ] })
    ] }),
    /* @__PURE__ */ e("div", { className: "mt-2 space-y-2", children: f && /* @__PURE__ */ s("div", { className: "rounded px-2 py-1 text-xs " + (f.ok ? "bg-green-500/15 text-green-500" : "bg-red-500/15 text-red-500"), children: [
      f.ok ? "✓ " : "✕ ",
      f.message
    ] }) }),
    /* @__PURE__ */ s("div", { className: "mt-5 flex items-center justify-end gap-2 border-t border-border pt-3", children: [
      d && /* @__PURE__ */ e(
        "button",
        {
          disabled: h,
          onClick: Z,
          className: "mr-auto rounded border border-red-500/40 px-3 py-1 text-xs text-red-500 hover:bg-red-500/10 disabled:opacity-50",
          children: "Delete"
        }
      ),
      /* @__PURE__ */ e(
        "button",
        {
          disabled: h,
          onClick: o,
          className: "rounded border border-border px-3 py-1 text-xs hover:bg-muted/20 disabled:opacity-50",
          children: "Cancel"
        }
      ),
      /* @__PURE__ */ e(
        "button",
        {
          disabled: h || !u.url,
          onClick: L,
          className: "rounded border border-border px-3 py-1 text-xs hover:bg-muted/20 disabled:opacity-50",
          children: u.auth_kind === "client_credentials" ? "Get token" : "Test connection"
        }
      ),
      /* @__PURE__ */ e(
        "button",
        {
          disabled: h || !u.name || !u.url,
          onClick: A,
          className: "rounded bg-blue-600 px-3 py-1 text-xs text-white hover:bg-blue-500 disabled:opacity-50",
          children: "Save"
        }
      )
    ] })
  ] });
}
function me({ onSwitch: t }) {
  const { get: o } = D(), [r, n] = y([]), [d, u] = y({}), [b, x] = y(null), a = $(() => {
    o("/instances").then((i) => n(i.instances ?? [])).catch(() => n([])), o("/instances/status").then((i) => u(i && i.statuses ? i.statuses : i ?? {})).catch(() => u({}));
  }, [o]);
  return k(a, [a]), /* @__PURE__ */ e(
    "div",
    {
      className: "flex flex-col " + (b ? "" : "h-full overflow-hidden"),
      style: b ? void 0 : { maxHeight: "250px", height: "100%" },
      children: /* @__PURE__ */ s(F, { children: [
        /* @__PURE__ */ s("div", { className: "flex items-center justify-between", children: [
          /* @__PURE__ */ e("div", { className: "flex items-center gap-2", children: /* @__PURE__ */ s(M, { children: [
            "Instances ",
            /* @__PURE__ */ e(j, { count: r.length })
          ] }) }),
          !b && /* @__PURE__ */ s("div", { className: "group relative", style: { marginTop: "-20px" }, children: [
            /* @__PURE__ */ e(
              "button",
              {
                onClick: () => x({}),
                "aria-label": "Register an instance",
                className: "flex h-6 w-6 items-center justify-center rounded border border-border hover:bg-muted/20",
                children: /* @__PURE__ */ e(se, { size: 14 })
              }
            ),
            /* @__PURE__ */ e("span", { className: "pointer-events-none absolute right-0 top-full mt-1 whitespace-nowrap rounded bg-black/80 px-2 py-1 text-[11px] text-white opacity-0 transition-opacity group-hover:opacity-100", children: "Register an instance" })
          ] })
        ] }),
        b ? /* @__PURE__ */ e(
          de,
          {
            edit: "id" in b ? b : null,
            onClose: () => x(null),
            onSaved: () => {
              a(), t == null || t();
            }
          }
        ) : r.length === 0 ? /* @__PURE__ */ e("p", { className: "text-sm text-muted", children: "No instances registered yet." }) : /* @__PURE__ */ e("ul", { className: "max-h-40 divide-y divide-border overflow-y-auto snd-scroll", children: r.map((i) => {
          var c, f;
          return /* @__PURE__ */ s("li", { className: "flex items-center justify-between py-2", children: [
            /* @__PURE__ */ s(
              "button",
              {
                onClick: () => {
                  var m, h;
                  return x({ id: i.id, name: i.name, url: i.url, active: i.active, auth_kind: (m = i.auth) == null ? void 0 : m.kind, client_id: (h = i.auth) == null ? void 0 : h.client_id, secret_masked: i.secret_masked, tester_username: i.tester_username, tester_password_masked: i.tester_password_masked, permissions: i.permissions, evidence_path: i.evidence_path, privacy_mode: i.privacy_mode });
                },
                className: "min-w-0 flex-1 text-left hover:opacity-80",
                title: "Edit this instance",
                children: [
                  /* @__PURE__ */ s("div", { className: "flex items-center gap-2", children: [
                    /* @__PURE__ */ e(ce, { state: (c = d[i.id]) == null ? void 0 : c.state, message: (f = d[i.id]) == null ? void 0 : f.message }),
                    /* @__PURE__ */ e("span", { className: "font-medium", children: i.name }),
                    i.active && /* @__PURE__ */ e("span", { className: "rounded-full bg-blue-500/15 px-2 py-0.5 text-[10px] font-medium text-blue-400", children: "ACTIVE" })
                  ] }),
                  /* @__PURE__ */ e("div", { className: "truncate text-xs text-muted", children: i.url })
                ]
              }
            ),
            /* @__PURE__ */ e("div", { className: "flex items-center gap-3", children: /* @__PURE__ */ e(le, { perms: i.permissions }) })
          ] }, i.id);
        }) })
      ] })
    }
  );
}
function ue() {
  const { get: t } = D(), o = K(), r = re(), n = ae(), [d, u] = y([]);
  k(() => {
    t("/agents").then((x) => u(x.agents ?? [])).catch(() => u([]));
  }, [t]);
  const b = $(
    async (x) => {
      window.__mc_chat_launch = {
        agent: x,
        ts: Date.now()
      };
      try {
        const a = await o.post("/api/chat/slots", { agent: x }), i = (a == null ? void 0 : a.key) ?? (a == null ? void 0 : a.id);
        if (i) {
          r("/chat?slot=" + encodeURIComponent(i));
          return;
        }
      } catch {
      }
      n.openChat({ agent: x });
    },
    [o, r, n]
  );
  return /* @__PURE__ */ e("div", { className: "flex h-full flex-col overflow-hidden", style: { maxHeight: "250px", height: "100%" }, children: /* @__PURE__ */ s(F, { children: [
    /* @__PURE__ */ e("div", { className: "flex items-center gap-2", children: /* @__PURE__ */ s(M, { children: [
      "Agents ",
      /* @__PURE__ */ e(j, { count: d.length })
    ] }) }),
    d.length === 0 ? /* @__PURE__ */ e("p", { className: "text-sm text-muted", children: "No agents bundled with this app." }) : /* @__PURE__ */ e("ul", { className: "max-h-40 space-y-2 overflow-y-auto snd-scroll", children: d.map((x) => /* @__PURE__ */ s(
      "li",
      {
        className: "flex items-center gap-3 rounded-md border border-border/50 px-3 py-2",
        children: [
          /* @__PURE__ */ e("div", { className: "min-w-0 flex-1", children: /* @__PURE__ */ s("div", { className: "flex items-center gap-2", children: [
            /* @__PURE__ */ e("span", { className: "font-mono text-sm", children: x.name }),
            /* @__PURE__ */ e(pe, { capability: x.capability })
          ] }) }),
          /* @__PURE__ */ e(
            "button",
            {
              type: "button",
              title: `Start a chat with ${x.name}`,
              "aria-label": `Start a chat with ${x.name}`,
              onClick: () => b(x.name),
              className: "inline-flex shrink-0 items-center justify-center rounded-md border border-border p-1.5 text-muted transition-colors hover:bg-muted/20 hover:text-foreground",
              children: /* @__PURE__ */ e(ne, { className: "h-4 w-4" })
            }
          )
        ]
      },
      x.name
    )) })
  ] }) });
}
function pe({ capability: t }) {
  const o = t === "write-capable";
  return /* @__PURE__ */ e(
    "span",
    {
      className: "rounded px-1.5 py-0.5 text-[10px] font-medium uppercase " + (o ? "bg-blue-500/15 text-blue-400" : "bg-muted/30 text-muted"),
      children: o ? "write" : "read-only"
    }
  );
}
const O = 1920, T = 1080, he = 0.75;
function J({ sessionId: t }) {
  const o = I(null), r = I(null), n = I(null), d = I(0), u = I(!1), b = I({ x: 0, y: 0, opacity: 0, animFrame: null }), x = $((c, f) => {
    const m = r.current;
    if (!m) return;
    const h = m.getContext("2d");
    if (!h) return;
    const g = b.current;
    g.x = c, g.y = f, g.opacity = 1, g.animFrame !== null && cancelAnimationFrame(g.animFrame);
    const v = () => {
      g.opacity = Math.max(0, g.opacity - 0.04), h.clearRect(0, 0, O, T), g.opacity > 0 ? (h.save(), h.globalAlpha = g.opacity, h.beginPath(), h.arc(g.x, g.y, 14, 0, Math.PI * 2), h.strokeStyle = "#3b82f6", h.lineWidth = 2, h.stroke(), h.beginPath(), h.arc(g.x, g.y, 6, 0, Math.PI * 2), h.fillStyle = "rgba(59,130,246,0.7)", h.fill(), h.restore(), g.animFrame = requestAnimationFrame(v)) : (g.animFrame = null, h.clearRect(0, 0, O, T));
    };
    g.animFrame = requestAnimationFrame(v);
  }, []), a = $(() => {
    var m;
    if (u.current) return;
    const c = (m = n.current) == null ? void 0 : m.readyState;
    if (c === WebSocket.OPEN || c === WebSocket.CONNECTING) return;
    const f = new WebSocket(
      `${location.protocol === "https:" ? "wss" : "ws"}://${location.host}/api/apps/servicenow/browser/sessions/${t}/stream`
    );
    n.current = f, f.onopen = () => {
      d.current = 0;
    }, f.onmessage = (h) => {
      var g;
      try {
        const v = JSON.parse(h.data);
        if (v.type === "frame") {
          const S = new Image();
          S.onload = () => {
            const p = o.current;
            if (!p) return;
            const N = p.getContext("2d");
            N == null || N.drawImage(S, 0, 0);
          }, S.src = `data:image/jpeg;base64,${v.data}`;
        } else v.type === "cursor" ? x(v.x, v.y) : v.type === "end" && (u.current = !0, (g = n.current) == null || g.close());
      } catch {
      }
    }, f.onclose = (h) => {
      if (u.current || h && h.code === 4e3) {
        u.current = !0;
        return;
      }
      d.current < 3 && (d.current++, setTimeout(a, 1e3));
    }, f.onerror = () => f.close();
  }, [t, x]);
  k(() => (u.current = !1, a(), () => {
    var f;
    u.current = !0, (f = n.current) == null || f.close();
    const c = b.current;
    c.animFrame !== null && cancelAnimationFrame(c.animFrame);
  }), [a]);
  const i = Math.floor(O * he);
  return /* @__PURE__ */ s("div", { style: {
    position: "relative",
    width: "100%",
    maxWidth: i,
    aspectRatio: `${O} / ${T}`,
    margin: "0 auto"
  }, children: [
    /* @__PURE__ */ e(
      "canvas",
      {
        ref: o,
        width: O,
        height: T,
        style: { width: "100%", height: "100%", display: "block", background: "#111" }
      }
    ),
    /* @__PURE__ */ e(
      "canvas",
      {
        ref: r,
        width: O,
        height: T,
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
function be(t) {
  const o = new Date(t).getTime(), r = Math.floor((Date.now() - o) / 1e3);
  return r < 60 ? `${r}s` : r < 3600 ? `${Math.floor(r / 60)}m ${r % 60}s` : `${Math.floor(r / 3600)}h ${Math.floor(r % 3600 / 60)}m`;
}
function xe({ status: t }) {
  return /* @__PURE__ */ e("span", { className: `inline-block w-2 h-2 rounded-full ${t === "active" ? "bg-green-500" : t === "idle" ? "bg-yellow-500" : "bg-gray-400"} mr-1`, title: t });
}
function fe() {
  const { get: t } = D(), [o, r] = y([]), [n, d] = y(null), [u, b] = y(/* @__PURE__ */ new Set());
  I(null);
  const [x, a] = y(0);
  k(() => {
    const c = () => {
      t("/browser/sessions").then((m) => {
        const h = (m == null ? void 0 : m.sessions) ?? [];
        r(h), d((g) => g && h.some((v) => v.session_id === g) ? g : null);
      }).catch(() => r([]));
    };
    c();
    const f = setInterval(c, 5e3);
    return () => clearInterval(f);
  }, []), k(() => {
    const c = setInterval(() => a((f) => f + 1), 1e3);
    return () => clearInterval(c);
  }, []);
  const i = async (c) => {
    b((f) => new Set(f).add(c));
    try {
      await fetch(`/api/apps/servicenow/browser/sessions/${c}`, { method: "DELETE" }), r((f) => f.filter((m) => m.session_id !== c)), n === c && d(null);
    } catch {
    }
    b((f) => {
      const m = new Set(f);
      return m.delete(c), m;
    });
  };
  return /* @__PURE__ */ s(F, { children: [
    /* @__PURE__ */ e("div", { className: "flex items-center justify-between mb-2", children: /* @__PURE__ */ s(M, { children: [
      "Active Sessions",
      o.length > 0 && /* @__PURE__ */ e(j, { count: o.length })
    ] }) }),
    o.length === 0 ? /* @__PURE__ */ e("p", { className: "text-xs text-muted py-2", children: "No active browser sessions" }) : /* @__PURE__ */ s("div", { className: n ? "flex flex-col gap-2" : "flex flex-col gap-2 max-h-40 overflow-y-auto snd-scroll", children: [
      n && /* @__PURE__ */ e(
        "button",
        {
          onClick: () => d(null),
          className: "self-start mb-1 px-2 py-0.5 rounded text-xs bg-muted/20 hover:bg-muted/40 transition-colors",
          children: "← Back to all sessions"
        }
      ),
      (n ? o.filter((c) => c.session_id === n) : o).map((c) => /* @__PURE__ */ s("div", { className: "border border-border rounded-md overflow-hidden", children: [
        /* @__PURE__ */ s("div", { className: "flex items-center gap-2 px-3 py-2 text-xs", children: [
          /* @__PURE__ */ e(xe, { status: c.status }),
          /* @__PURE__ */ e("span", { className: "font-mono text-muted", title: c.session_id, children: c.session_id.slice(0, 8) }),
          /* @__PURE__ */ e("span", { className: "text-muted", children: "·" }),
          /* @__PURE__ */ e("span", { className: "text-muted", children: c.agent }),
          /* @__PURE__ */ e("span", { className: "flex-1 truncate text-muted max-w-xs", title: c.current_url, children: c.current_url || "—" }),
          /* @__PURE__ */ e("span", { className: "text-muted tabular-nums", children: be(c.created_at) }),
          /* @__PURE__ */ s("div", { className: "ml-auto flex items-center gap-1", children: [
            /* @__PURE__ */ e(
              "button",
              {
                onClick: (f) => {
                  f.stopPropagation(), f.preventDefault(), window.open("/api/apps/servicenow/session-view?id=" + c.session_id, "_blank", "noopener,noreferrer");
                },
                className: "px-2 py-0.5 rounded text-xs bg-muted/20 hover:bg-muted/40 transition-colors",
                title: "Open live stream in a new tab",
                children: "↗"
              }
            ),
            /* @__PURE__ */ e(
              "button",
              {
                onClick: () => d(n === c.session_id ? null : c.session_id),
                className: `px-2 py-0.5 rounded text-xs transition-colors ${n === c.session_id ? "bg-blue-500/20 text-blue-400" : "bg-muted/20 hover:bg-muted/40"}`,
                title: n === c.session_id ? "Collapse stream" : "View live stream",
                children: n === c.session_id ? "▾ Hide" : "▸ View"
              }
            ),
            /* @__PURE__ */ e(
              "button",
              {
                onClick: () => i(c.session_id),
                disabled: u.has(c.session_id),
                className: "px-2 py-0.5 rounded text-xs bg-red-500/15 text-red-400 hover:bg-red-500/25 disabled:opacity-40 transition-colors",
                title: "Stop this browser session",
                children: "■ Stop"
              }
            )
          ] })
        ] }),
        n === c.session_id && /* @__PURE__ */ e("div", { className: "border-t border-border bg-black flex justify-center py-2", children: /* @__PURE__ */ e(J, { sessionId: c.session_id }) })
      ] }, c.session_id))
    ] })
  ] });
}
function ge(t, o) {
  const r = new Date(o).getTime() - new Date(t).getTime(), n = Math.floor(r / 1e3);
  return n < 60 ? `${n}s` : n < 3600 ? `${Math.floor(n / 60)}m ${n % 60}s` : `${Math.floor(n / 3600)}h ${Math.floor(n % 3600 / 60)}m`;
}
function ye(t) {
  const o = new Date(t);
  return o.toLocaleDateString() + " " + o.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}
function W(t) {
  return `/api/apps/servicenow/browser/sessions/media?path=${encodeURIComponent(t)}`;
}
function ve({ dir: t }) {
  const { get: o } = D(), [r, n] = y([]), [d, u] = y(null);
  return k(() => {
    o(`/browser/sessions/screenshots?dir=${encodeURIComponent(t)}`).then((b) => n((b == null ? void 0 : b.files) ?? [])).catch(() => n([]));
  }, [t]), r.length === 0 ? /* @__PURE__ */ e("p", { className: "text-xs text-muted p-2", children: "No screenshots found in this session folder." }) : /* @__PURE__ */ s("div", { className: "p-2", children: [
    d && /* @__PURE__ */ e("div", { className: "mb-2", children: /* @__PURE__ */ e(
      "img",
      {
        src: W(d),
        alt: "screenshot",
        className: "max-w-full rounded border border-border",
        style: { maxHeight: 400 }
      }
    ) }),
    /* @__PURE__ */ e("div", { className: "flex flex-wrap gap-1", children: r.map((b) => /* @__PURE__ */ e(
      "img",
      {
        src: W(b),
        alt: "thumb",
        onClick: () => u(b === d ? null : b),
        className: `h-16 w-24 object-cover rounded border cursor-pointer transition-opacity ${b === d ? "border-blue-500 opacity-100" : "border-border opacity-70 hover:opacity-100"}`
      },
      b
    )) })
  ] });
}
function Ne() {
  const { get: t } = D(), [o, r] = y([]), [n, d] = y(null), [u, b] = y(null);
  k(() => {
    t("/browser/sessions/history").then((a) => r((a == null ? void 0 : a.sessions) ?? [])).catch(() => r([]));
  }, []);
  const x = (a, i) => {
    n === a && u === i ? (d(null), b(null)) : (d(a), b(i));
  };
  return /* @__PURE__ */ s(F, { children: [
    /* @__PURE__ */ e("div", { className: "flex items-center justify-between mb-2", children: /* @__PURE__ */ s(M, { children: [
      "Saved Sessions",
      o.length > 0 && /* @__PURE__ */ e(j, { count: o.length })
    ] }) }),
    o.length === 0 ? /* @__PURE__ */ e("p", { className: "text-xs text-muted py-2", children: "No saved browser sessions yet" }) : /* @__PURE__ */ s("div", { className: n ? "flex flex-col gap-1" : "flex flex-col gap-1 max-h-80 overflow-y-auto snd-scroll", children: [
      n && /* @__PURE__ */ e(
        "button",
        {
          onClick: () => {
            d(null), b(null);
          },
          className: "self-start mb-1 px-2 py-0.5 rounded text-xs bg-muted/20 hover:bg-muted/40 transition-colors",
          children: "← Back to all sessions"
        }
      ),
      (n ? o.filter((a) => a.session_id === n) : o).map((a) => /* @__PURE__ */ s("div", { className: "rounded border border-border/40 overflow-hidden", children: [
        /* @__PURE__ */ s("div", { className: "flex items-center gap-2 px-2 py-1.5 text-xs", children: [
          /* @__PURE__ */ e("span", { className: "font-mono text-muted", title: a.session_id, children: a.session_id.slice(0, 8) }),
          /* @__PURE__ */ e("span", { className: "text-muted", children: "·" }),
          /* @__PURE__ */ e("span", { className: "text-muted", children: a.agent }),
          /* @__PURE__ */ e("span", { className: "text-muted", children: "·" }),
          /* @__PURE__ */ e("span", { className: "text-muted font-medium", children: a.instance || "—" }),
          /* @__PURE__ */ e("span", { className: "text-muted", children: "·" }),
          /* @__PURE__ */ e("span", { className: "text-muted", title: a.closed_at, children: ye(a.closed_at) }),
          /* @__PURE__ */ e("span", { className: "text-muted tabular-nums", children: ge(a.created_at, a.closed_at) }),
          /* @__PURE__ */ s("div", { className: "ml-auto flex items-center gap-1", children: [
            a.video_path && /* @__PURE__ */ e(
              "button",
              {
                onClick: () => x(a.session_id, "video"),
                className: `px-2 py-0.5 rounded text-xs transition-colors ${n === a.session_id && u === "video" ? "bg-blue-500/20 text-blue-400" : "bg-muted/20 hover:bg-muted/40"}`,
                title: "Play session recording",
                children: "🎬"
              }
            ),
            a.screenshot_dir && /* @__PURE__ */ e(
              "button",
              {
                onClick: () => x(a.session_id, "screenshots"),
                className: `px-2 py-0.5 rounded text-xs transition-colors ${n === a.session_id && u === "screenshots" ? "bg-blue-500/20 text-blue-400" : "bg-muted/20 hover:bg-muted/40"}`,
                title: "View screenshots",
                children: "📸"
              }
            )
          ] })
        ] }),
        n === a.session_id && u === "video" && a.video_path && /* @__PURE__ */ e("div", { className: "border-t border-border bg-black p-2 flex justify-center", children: /* @__PURE__ */ e(
          "video",
          {
            src: W(a.video_path),
            controls: !0,
            style: { maxWidth: "100%", maxHeight: 400, borderRadius: 4 }
          }
        ) }),
        n === a.session_id && u === "screenshots" && a.screenshot_dir && /* @__PURE__ */ e("div", { className: "border-t border-border", children: /* @__PURE__ */ e(ve, { dir: a.screenshot_dir }) })
      ] }, a.session_id))
    ] })
  ] });
}
const we = ["", "create", "update", "delete"], _e = ["", "success", "failure"];
function ke({ reloadKey: t }) {
  const { get: o } = D(), [r, n] = y([]), [d, u] = y(""), [b, x] = y(""), [a, i] = y(""), [c, f] = y(""), [m, h] = y(""), [g, v] = y(null), S = $(() => {
    const p = new URLSearchParams();
    if (d && p.set("op", d), b && p.set("outcome", b), a && p.set("table", a), c) {
      const N = Date.parse(c + "T00:00:00");
      Number.isNaN(N) || p.set("since", String(Math.floor(N / 1e3)));
    }
    if (m) {
      const N = Date.parse(m + "T23:59:59");
      Number.isNaN(N) || p.set("until", String(Math.floor(N / 1e3)));
    }
    o(`/activity?${p.toString()}`).then((N) => {
      n(N.entries ?? []), v(null);
    }).catch(() => {
      n([]), v(null);
    });
  }, [o, d, b, a, c, m]);
  return k(S, [S, t]), /* @__PURE__ */ s(F, { children: [
    /* @__PURE__ */ s(M, { children: [
      "Activity log ",
      /* @__PURE__ */ e(j, { count: r.length })
    ] }),
    /* @__PURE__ */ s("div", { className: "mb-3 flex flex-wrap items-center gap-2 text-xs", children: [
      /* @__PURE__ */ e("select", { value: d, onChange: (p) => u(p.target.value), className: "rounded border border-border bg-transparent px-2 py-1", children: we.map((p) => /* @__PURE__ */ e("option", { value: p, children: p || "all ops" }, p)) }),
      /* @__PURE__ */ e("select", { value: b, onChange: (p) => x(p.target.value), className: "rounded border border-border bg-transparent px-2 py-1", children: _e.map((p) => /* @__PURE__ */ e("option", { value: p, children: p || "all outcomes" }, p)) }),
      /* @__PURE__ */ e(
        "input",
        {
          value: a,
          onChange: (p) => i(p.target.value),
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
            value: c,
            onChange: (p) => f(p.target.value),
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
            value: m,
            onChange: (p) => h(p.target.value),
            className: "rounded border border-border bg-transparent px-2 py-1"
          }
        )
      ] }),
      (c || m) && /* @__PURE__ */ e(
        "button",
        {
          type: "button",
          onClick: () => {
            f(""), h("");
          },
          className: "rounded border border-border px-2 py-1 text-muted hover:bg-muted/20",
          children: "clear dates"
        }
      )
    ] }),
    r.length === 0 ? /* @__PURE__ */ e("p", { className: "text-sm text-muted", children: "No activity recorded yet." }) : /* @__PURE__ */ e("div", { className: "overflow-x-auto", children: /* @__PURE__ */ s("table", { className: "w-full text-left text-xs", children: [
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
      /* @__PURE__ */ e("tbody", { children: r.map((p, N) => {
        const L = !!(p.request && Object.keys(p.request).length) || !!(p.response && Object.keys(p.response).length), A = g === N;
        return /* @__PURE__ */ s(P, { children: [
          /* @__PURE__ */ s(
            "tr",
            {
              className: "cursor-pointer border-t border-border/50 hover:bg-muted/10",
              onClick: () => v(A ? null : N),
              title: "Click to view request / response payload",
              children: [
                /* @__PURE__ */ e("td", { className: "py-1 pr-3 font-mono text-muted", children: A ? "▾" : "▸" }),
                /* @__PURE__ */ e("td", { className: "py-1 pr-3 font-mono", children: Se(p.timestamp) }),
                /* @__PURE__ */ e("td", { className: "py-1 pr-3", children: p.instance }),
                /* @__PURE__ */ e("td", { className: "py-1 pr-3 font-mono", children: p.op }),
                /* @__PURE__ */ e("td", { className: "py-1 pr-3 font-mono", children: p.table }),
                /* @__PURE__ */ e("td", { className: "py-1 pr-3 font-mono", children: q(p.scope) }),
                /* @__PURE__ */ e("td", { className: "py-1 pr-3 font-mono", children: q(p.update_set) }),
                /* @__PURE__ */ e("td", { className: "py-1 pr-3", children: /* @__PURE__ */ e(oe, { ok: p.outcome === "success", label: p.outcome }) })
              ]
            },
            N
          ),
          A && /* @__PURE__ */ s("tr", { className: "border-t border-border/30 bg-muted/5", children: [
            /* @__PURE__ */ e("td", {}),
            /* @__PURE__ */ e("td", { colSpan: 7, className: "py-2 pr-3", children: L ? /* @__PURE__ */ s("div", { className: "space-y-2", children: [
              /* @__PURE__ */ s("div", { className: "mb-1 text-muted", children: [
                "sys_id: ",
                /* @__PURE__ */ e("span", { className: "font-mono", children: p.sys_id || "—" })
              ] }),
              /* @__PURE__ */ e(z, { label: "Request", value: p.request }),
              /* @__PURE__ */ e(z, { label: "Response", value: p.response }),
              /* @__PURE__ */ e("p", { className: "text-[10px] text-muted", children: "Sensitive fields are redacted before storage." })
            ] }) : /* @__PURE__ */ e("p", { className: "text-muted", children: "No payload captured for this entry." }) })
          ] }, `${N}-detail`)
        ] });
      }) })
    ] }) })
  ] });
}
function Se(t) {
  return t ? new Date(t * 1e3).toLocaleString() : "—";
}
function q(t) {
  return t ? t.slice(0, 8) + "…" : "—";
}
function Ce(t) {
  try {
    return JSON.stringify(t ?? {}, null, 2);
  } catch {
    return String(t);
  }
}
const B = 12;
function z({ label: t, value: o }) {
  const [r, n] = y(""), [d, u] = y(!1), x = Ce(o).split(`
`), a = r.trim().toLowerCase(), i = a ? x.map((m, h) => ({ line: m, n: h + 1 })).filter((m) => m.line.toLowerCase().includes(a)) : x.map((m, h) => ({ line: m, n: h + 1 })), c = d || a ? i : i.slice(0, B), f = !d && !a && i.length > B;
  return /* @__PURE__ */ s("div", { className: "rounded border border-border/50 bg-background/50", children: [
    /* @__PURE__ */ s("div", { className: "flex items-center gap-2 border-b border-border/40 px-2 py-1 text-[11px]", children: [
      /* @__PURE__ */ e("span", { className: "text-muted", children: t }),
      /* @__PURE__ */ s("span", { className: "text-muted/60", children: [
        x.length,
        " lines"
      ] }),
      /* @__PURE__ */ e(
        "input",
        {
          value: r,
          onChange: (m) => n(m.target.value),
          placeholder: "search…",
          className: "ml-auto w-28 rounded border border-border/50 bg-transparent px-1.5 py-0.5"
        }
      ),
      /* @__PURE__ */ e(
        "button",
        {
          type: "button",
          onClick: () => u((m) => !m),
          className: "rounded border border-border/50 px-1.5 py-0.5 hover:bg-muted/20",
          title: d ? "Collapse" : "Expand",
          children: d ? "Collapse" : "Expand"
        }
      )
    ] }),
    /* @__PURE__ */ s("div", { className: "max-h-80 overflow-y-auto font-mono text-[11px] leading-relaxed snd-scroll", children: [
      c.length === 0 ? /* @__PURE__ */ e("div", { className: "px-2 py-1 text-muted", children: "no matching lines" }) : c.map((m) => /* @__PURE__ */ s("div", { className: "flex", children: [
        /* @__PURE__ */ e("span", { className: "select-none border-r border-border/30 px-2 text-right text-muted/50", style: { minWidth: "3ch" }, children: m.n }),
        /* @__PURE__ */ e("span", { className: "whitespace-pre-wrap break-all px-2", children: Ie(m.line, a) })
      ] }, m.n)),
      f && /* @__PURE__ */ s(
        "button",
        {
          type: "button",
          onClick: () => u(!0),
          className: "w-full px-2 py-1 text-left text-muted hover:bg-muted/20",
          children: [
            "…",
            i.length - B,
            " more lines — expand"
          ]
        }
      )
    ] })
  ] });
}
function Ie(t, o) {
  if (!o) return t;
  const r = t.toLowerCase().indexOf(o);
  return r === -1 ? t : /* @__PURE__ */ s(P, { children: [
    t.slice(0, r),
    /* @__PURE__ */ e("mark", { className: "bg-yellow-400/40", children: t.slice(r, r + o.length) }),
    t.slice(r + o.length)
  ] });
}
const G = "snd:open-session";
function Re() {
  const [t, o] = y(0), [r, n] = y(null), d = () => o((u) => u + 1);
  return k(() => {
    const u = (b) => {
      const x = b.detail;
      x && n(x);
    };
    return window.addEventListener(G, u), () => window.removeEventListener(G, u);
  }, []), r ? /* @__PURE__ */ s("div", { style: {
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
        r.slice(0, 8),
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
    /* @__PURE__ */ e("div", { style: { flex: 1, width: "100%", display: "flex", alignItems: "center", justifyContent: "center" }, children: /* @__PURE__ */ e(J, { sessionId: r }) })
  ] }) : /* @__PURE__ */ s(P, { children: [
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
    /* @__PURE__ */ e(
      te,
      {
        title: "ServiceNow",
        subtitle: "Agent activity on your ServiceNow instances"
      }
    ),
    /* @__PURE__ */ s("div", { className: "px-6 pb-8 overflow-y-auto flex-1 min-h-0 space-y-4 snd-scroll", children: [
      /* @__PURE__ */ s("div", { className: "grid grid-cols-1 items-stretch gap-4 md:grid-cols-2", children: [
        /* @__PURE__ */ e(me, { onSwitch: d }),
        /* @__PURE__ */ e(ue, {})
      ] }),
      /* @__PURE__ */ s("div", { className: "grid grid-cols-1 gap-4 md:grid-cols-2", children: [
        /* @__PURE__ */ e(fe, {}),
        /* @__PURE__ */ e(Ne, {})
      ] }),
      /* @__PURE__ */ e(ke, { reloadKey: t })
    ] })
  ] });
}
export {
  G as SESSION_OPEN_EVENT,
  Re as default
};
