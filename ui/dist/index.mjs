// src/App.tsx
import { PageHeader } from "@kirocrew/app-sdk/ui";
import { useState as useState7, useEffect as useEffect7 } from "react";

// src/features/instance-switcher/InstanceSwitcher.tsx
import { Card, CardTitle } from "@kirocrew/app-sdk/ui";
import { useCallback as useCallback2, useEffect, useState as useState2 } from "react";
import { Plus } from "lucide-react";

// src/shared/ui.tsx
import { useAppApi } from "@kirocrew/app-sdk";
import { useCallback } from "react";
import { jsx, jsxs } from "react/jsx-runtime";
var BASE = "/api/apps/servicenow";
function useSndApi() {
  const api = useAppApi();
  const get = useCallback((path) => api.get(`${BASE}${path}`), [api]);
  const post = useCallback(
    (path, body) => api.post(`${BASE}${path}`, body),
    [api]
  );
  return { get, post };
}
function StatusPill({ ok, label }) {
  return /* @__PURE__ */ jsxs(
    "span",
    {
      className: "inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium " + (ok ? "bg-green-500/15 text-green-500" : "bg-red-500/15 text-red-500"),
      children: [
        /* @__PURE__ */ jsx("span", { className: "h-1.5 w-1.5 rounded-full " + (ok ? "bg-green-500" : "bg-red-500") }),
        label
      ]
    }
  );
}
function CountBadge({ count }) {
  return /* @__PURE__ */ jsx(
    "span",
    {
      className: "ml-2 rounded bg-muted/30 px-2 py-0.5 text-[11px] font-medium text-muted",
      children: count
    }
  );
}
function PermBadges({ perms }) {
  const ops = ["create", "read", "update", "delete"].filter((op) => perms?.[op]);
  return /* @__PURE__ */ jsx("div", { className: "flex gap-1", children: ops.map((op) => /* @__PURE__ */ jsx(
    "span",
    {
      title: op.charAt(0).toUpperCase() + op.slice(1),
      className: "rounded px-1.5 py-0.5 text-[10px] font-mono uppercase bg-blue-500/15 text-blue-400",
      children: op[0]
    },
    op
  )) });
}
var STATE_COLOR = {
  connected: "bg-green-500",
  read_disabled: "bg-yellow-500",
  auth_failed: "bg-red-500",
  error: "bg-red-500",
  unknown: "bg-gray-400"
};
function StatusDot({ state, message }) {
  const color = STATE_COLOR[state ?? "unknown"] ?? STATE_COLOR.unknown;
  return /* @__PURE__ */ jsxs("span", { className: "group relative inline-flex items-center", children: [
    /* @__PURE__ */ jsx("span", { className: "h-2 w-2 rounded-full " + color }),
    /* @__PURE__ */ jsx("span", { className: "pointer-events-none absolute left-1/2 top-full z-10 mt-1 -translate-x-1/2 whitespace-nowrap rounded bg-black/80 px-2 py-1 text-[11px] text-white opacity-0 transition-opacity group-hover:opacity-100", children: message || state || "unknown" })
  ] });
}

// src/features/instance-switcher/InstanceForm.tsx
import { useState } from "react";
import { Fragment, jsx as jsx2, jsxs as jsxs2 } from "react/jsx-runtime";
var SECRET_MASK = "***************";
var OPS = ["create", "read", "update", "delete"];
function InstanceForm({ edit, onClose, onSaved }) {
  const { post } = useSndApi();
  const isEdit = !!edit;
  const [form, setForm] = useState({
    name: edit?.name ?? "",
    url: edit?.url ?? "",
    auth_kind: edit?.auth_kind ?? "client_credentials",
    client_id: edit?.client_id ?? "",
    // Show the mask for whichever secret the saved instance has, so a set secret
    // reads as "••••" rather than blank. Unchanged mask = keep existing on save.
    client_secret: edit?.auth_kind !== "basic" ? edit?.secret_masked ?? "" : "",
    username: "",
    password: edit?.auth_kind === "basic" ? edit?.secret_masked ?? "" : "",
    // Impersonator (browser-lane) credential — separate from the auth secret above.
    tester_username: edit?.tester_username ?? "",
    tester_password: edit?.tester_password_masked ?? "",
    // Evidence folder for browser-lane test artifacts (videos + screenshots).
    evidence_path: edit?.evidence_path ?? "",
    // Privacy mode: blur PII in the live stream / video / screenshots.
    privacy_mode: edit?.privacy_mode ?? false
  });
  const [tab, setTab] = useState("connection");
  const [perms, setPerms] = useState(
    edit?.permissions ?? { read: true, create: false, update: false, delete: false }
  );
  const [test, setTest] = useState(null);
  const [busy, setBusy] = useState(false);
  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }));
  const [revealed, setRevealed] = useState({});
  const payloadForm = () => {
    const f = { ...form };
    if (f.client_secret === SECRET_MASK) f.client_secret = "";
    if (f.password === SECRET_MASK) f.password = "";
    if (f.tester_password === SECRET_MASK) f.tester_password = "";
    return f;
  };
  const testConn = async () => {
    setBusy(true);
    setTest(null);
    const base = payloadForm();
    const payload = isEdit && edit ? { ...base, id: edit.id } : base;
    try {
      setTest(await post("/instances/test", payload));
    } catch (e) {
      setTest({ ok: false, message: String(e) });
    } finally {
      setBusy(false);
    }
  };
  const save = async () => {
    setBusy(true);
    try {
      const f = payloadForm();
      if (isEdit && edit) {
        if (f.name.trim() && f.name !== edit.name) {
          await post("/instances/rename", { id: edit.id, name: f.name.trim() });
        }
        await post("/instances/permissions", { id: edit.id, ...perms });
        await post("/instances", { ...f, id: edit.id, permissions: perms });
        if (f.tester_username !== (edit.tester_username ?? "") || f.tester_password) {
          await post("/instances/tester-credential", {
            id: edit.id,
            tester_username: f.tester_username,
            tester_password: f.tester_password
          });
        }
        await post("/instances/evidence-path", {
          id: edit.id,
          evidence_path: f.evidence_path
        });
        await post("/instances/privacy-mode", {
          id: edit.id,
          enabled: f.privacy_mode
        });
      } else {
        await post("/instances", { ...f, permissions: perms });
      }
      onSaved();
      onClose();
    } catch (e) {
      setTest({ ok: false, message: "Save failed: " + String(e) });
    } finally {
      setBusy(false);
    }
  };
  const deactivate = async () => {
    if (!edit) return;
    setBusy(true);
    try {
      await post("/instances/deactivate", {});
      onSaved();
      onClose();
    } catch (e) {
      setTest({ ok: false, message: "Deactivate failed: " + String(e) });
    } finally {
      setBusy(false);
    }
  };
  const setActive = async () => {
    if (!edit) return;
    setBusy(true);
    try {
      await post("/instances/active", { id: edit.id });
      onSaved();
      onClose();
    } catch (e) {
      setTest({ ok: false, message: "Set active failed: " + String(e) });
    } finally {
      setBusy(false);
    }
  };
  const clearTester = async () => {
    if (!edit) return;
    setBusy(true);
    try {
      await post("/instances/tester-credential/clear", { id: edit.id });
      setForm((f) => ({ ...f, tester_username: "", tester_password: "" }));
      setTest({ ok: true, message: "Impersonator credential cleared." });
    } catch (e) {
      setTest({ ok: false, message: "Clear failed: " + String(e) });
    } finally {
      setBusy(false);
    }
  };
  const del = async () => {
    if (!edit) return;
    if (!confirm(`Delete instance "${edit.name}"? Its stored secrets are removed too.`)) return;
    setBusy(true);
    try {
      await post("/instances/delete", { id: edit.id });
      onSaved();
      onClose();
    } catch (e) {
      setTest({ ok: false, message: "Delete failed: " + String(e) });
    } finally {
      setBusy(false);
    }
  };
  const field = (k, label, type = "text", ro = false) => /* @__PURE__ */ jsxs2("label", { className: "block text-xs", children: [
    /* @__PURE__ */ jsx2("span", { className: "text-muted", children: label }),
    /* @__PURE__ */ jsx2(
      "input",
      {
        type,
        value: form[k],
        readOnly: ro,
        onChange: (e) => set(k, e.target.value),
        className: "mt-0.5 w-full rounded border border-border bg-transparent px-2 py-1 " + (ro ? "opacity-60" : "")
      }
    )
  ] });
  const maskedField = (k, label) => {
    const show = !!revealed[k];
    return /* @__PURE__ */ jsxs2("label", { className: "block text-xs", children: [
      /* @__PURE__ */ jsx2("span", { className: "text-muted", children: label }),
      /* @__PURE__ */ jsxs2("div", { className: "relative mt-0.5", children: [
        /* @__PURE__ */ jsx2(
          "input",
          {
            type: show ? "text" : "password",
            value: form[k],
            onChange: (e) => set(k, e.target.value),
            className: "w-full rounded border border-border bg-transparent px-2 py-1 pr-8"
          }
        ),
        /* @__PURE__ */ jsx2(
          "button",
          {
            type: "button",
            tabIndex: -1,
            onClick: () => setRevealed((r) => ({ ...r, [k]: !r[k] })),
            title: show ? "Hide" : "Show",
            className: "absolute inset-y-0 right-0 flex items-center px-2 text-muted hover:text-foreground",
            children: show ? "\u{1F648}" : "\u{1F441}"
          }
        )
      ] })
    ] });
  };
  return /* @__PURE__ */ jsxs2("div", { className: "rounded-md border border-border p-3", children: [
    /* @__PURE__ */ jsxs2("div", { className: "mb-2 flex items-center justify-between", children: [
      /* @__PURE__ */ jsx2("span", { className: "text-xs font-semibold", children: isEdit ? `Edit ${edit.name}` : "Register instance" }),
      isEdit && edit?.active && /* @__PURE__ */ jsx2(
        "button",
        {
          type: "button",
          disabled: busy,
          onClick: deactivate,
          className: "rounded border border-border px-2 py-0.5 text-[11px] hover:bg-muted/20 disabled:opacity-50",
          children: "Deactivate"
        }
      ),
      isEdit && !edit?.active && /* @__PURE__ */ jsx2(
        "button",
        {
          type: "button",
          disabled: busy,
          onClick: setActive,
          className: "rounded border border-border px-2 py-0.5 text-[11px] hover:bg-muted/20 disabled:opacity-50",
          children: "Set active"
        }
      )
    ] }),
    /* @__PURE__ */ jsxs2("div", { className: "mb-2 flex gap-1 border-b border-border", children: [
      /* @__PURE__ */ jsx2(
        "button",
        {
          type: "button",
          onClick: () => setTab("connection"),
          className: "px-2 py-1 text-xs " + (tab === "connection" ? "border-b-2 border-blue-500 text-foreground" : "text-muted hover:text-foreground"),
          children: "Connection"
        }
      ),
      /* @__PURE__ */ jsxs2(
        "button",
        {
          type: "button",
          onClick: () => setTab("impersonator"),
          className: "flex items-center gap-1 px-2 py-1 text-xs " + (tab === "impersonator" ? "border-b-2 border-blue-500 text-foreground" : "text-muted hover:text-foreground"),
          children: [
            "Impersonator",
            (form.tester_password === SECRET_MASK || isEdit && edit?.tester_password_masked) && /* @__PURE__ */ jsx2("span", { className: "h-1.5 w-1.5 rounded-full bg-green-500", title: "Impersonator credential set" })
          ]
        }
      ),
      /* @__PURE__ */ jsx2(
        "button",
        {
          type: "button",
          onClick: () => setTab("settings"),
          className: "px-2 py-1 text-xs " + (tab === "settings" ? "border-b-2 border-blue-500 text-foreground" : "text-muted hover:text-foreground"),
          children: "Settings"
        }
      )
    ] }),
    tab === "connection" && /* @__PURE__ */ jsxs2("div", { className: "space-y-2", children: [
      field("name", "Name (e.g. dev, prod)"),
      field("url", "Instance URL (https://xxx.service-now.com)"),
      /* @__PURE__ */ jsxs2("label", { className: "block text-xs", children: [
        /* @__PURE__ */ jsx2("span", { className: "text-muted", children: "Auth" }),
        /* @__PURE__ */ jsxs2(
          "select",
          {
            value: form.auth_kind,
            onChange: (e) => set("auth_kind", e.target.value),
            className: "mt-0.5 w-full rounded border border-border bg-transparent px-2 py-1",
            children: [
              /* @__PURE__ */ jsx2("option", { value: "client_credentials", children: "OAuth 2.0 (Client Credentials)" }),
              /* @__PURE__ */ jsx2("option", { value: "basic", children: "Basic Auth" })
            ]
          }
        )
      ] }),
      form.auth_kind === "client_credentials" ? /* @__PURE__ */ jsxs2(Fragment, { children: [
        maskedField("client_id", "Client ID"),
        field("client_secret", "Client secret", "password")
      ] }) : /* @__PURE__ */ jsxs2(Fragment, { children: [
        field("username", "Username"),
        field("password", "Password", "password")
      ] }),
      /* @__PURE__ */ jsxs2("div", { className: "pt-1", children: [
        /* @__PURE__ */ jsx2("span", { className: "text-xs text-muted", children: "Permissions" }),
        /* @__PURE__ */ jsx2("div", { className: "mt-1 flex gap-3", children: OPS.map((op) => /* @__PURE__ */ jsxs2("label", { className: "flex items-center gap-1 text-xs", children: [
          /* @__PURE__ */ jsx2(
            "input",
            {
              type: "checkbox",
              checked: !!perms[op],
              onChange: (e) => setPerms((p) => ({ ...p, [op]: e.target.checked }))
            }
          ),
          op
        ] }, op)) })
      ] })
    ] }),
    tab === "impersonator" && /* @__PURE__ */ jsxs2("div", { className: "space-y-2", children: [
      /* @__PURE__ */ jsxs2("p", { className: "text-[11px] text-muted", children: [
        "Browser-lane login the tester agent uses to Impersonate end users. Needs the",
        /* @__PURE__ */ jsx2("span", { className: "font-medium", children: " impersonator" }),
        " or ",
        /* @__PURE__ */ jsx2("span", { className: "font-medium", children: "admin" }),
        " role. High privilege; stored write-only. Optional \u2014 leave blank to use attach mode."
      ] }),
      maskedField("tester_username", "Impersonator username"),
      field("tester_password", "Impersonator password", "password"),
      isEdit && (form.tester_password === SECRET_MASK || edit?.tester_password_masked) && /* @__PURE__ */ jsx2(
        "button",
        {
          type: "button",
          disabled: busy,
          onClick: clearTester,
          className: "rounded border border-red-500/40 px-2 py-1 text-[11px] text-red-500 hover:bg-red-500/10 disabled:opacity-50",
          children: "Clear impersonator credential"
        }
      )
    ] }),
    tab === "settings" && /* @__PURE__ */ jsxs2("div", { className: "space-y-3", children: [
      /* @__PURE__ */ jsx2("p", { className: "text-[11px] text-muted", children: "Configure where browser-lane test artifacts are saved." }),
      /* @__PURE__ */ jsxs2("label", { className: "block text-xs", children: [
        /* @__PURE__ */ jsx2("span", { className: "text-muted", children: "Session folder" }),
        /* @__PURE__ */ jsx2(
          "input",
          {
            type: "text",
            value: form.evidence_path,
            onChange: (e) => set("evidence_path", e.target.value),
            placeholder: "~/Documents/ServiceNow/evidence  (blank = session temp)",
            className: "mt-0.5 w-full rounded border border-border bg-transparent px-2 py-1 font-mono text-[11px]"
          }
        ),
        /* @__PURE__ */ jsxs2("span", { className: "mt-0.5 block text-[10px] text-muted", children: [
          "Videos \u2192 ",
          /* @__PURE__ */ jsx2("code", { children: "<folder>/sessions/video/" }),
          " \xB7 Screenshots \u2192 ",
          /* @__PURE__ */ jsx2("code", { children: "<folder>/sessions/screenshots/" })
        ] })
      ] }),
      /* @__PURE__ */ jsxs2("label", { className: "flex items-start gap-2 text-xs cursor-pointer", children: [
        /* @__PURE__ */ jsx2(
          "input",
          {
            type: "checkbox",
            checked: !!form.privacy_mode,
            onChange: (e) => setForm((f) => ({ ...f, privacy_mode: e.target.checked })),
            className: "mt-0.5"
          }
        ),
        /* @__PURE__ */ jsxs2("span", { children: [
          /* @__PURE__ */ jsx2("span", { className: "text-foreground", children: "Privacy mode" }),
          /* @__PURE__ */ jsx2("span", { className: "mt-0.5 block text-[10px] text-muted", children: "Blurs sensitive fields (passwords, SSN, phone, email, DOB, account/card numbers) in the live stream, video, and screenshots. Applied before first paint \u2014 no unblurred flash. Verification still reads true values from the DOM." })
        ] })
      ] })
    ] }),
    /* @__PURE__ */ jsx2("div", { className: "mt-2 space-y-2", children: test && /* @__PURE__ */ jsxs2("div", { className: "rounded px-2 py-1 text-xs " + (test.ok ? "bg-green-500/15 text-green-500" : "bg-red-500/15 text-red-500"), children: [
      test.ok ? "\u2713 " : "\u2715 ",
      test.message
    ] }) }),
    /* @__PURE__ */ jsxs2("div", { className: "mt-5 flex items-center justify-end gap-2 border-t border-border pt-3", children: [
      isEdit && /* @__PURE__ */ jsx2(
        "button",
        {
          disabled: busy,
          onClick: del,
          className: "mr-auto rounded border border-red-500/40 px-3 py-1 text-xs text-red-500 hover:bg-red-500/10 disabled:opacity-50",
          children: "Delete"
        }
      ),
      /* @__PURE__ */ jsx2(
        "button",
        {
          disabled: busy,
          onClick: onClose,
          className: "rounded border border-border px-3 py-1 text-xs hover:bg-muted/20 disabled:opacity-50",
          children: "Cancel"
        }
      ),
      /* @__PURE__ */ jsx2(
        "button",
        {
          disabled: busy || !form.url,
          onClick: testConn,
          className: "rounded border border-border px-3 py-1 text-xs hover:bg-muted/20 disabled:opacity-50",
          children: form.auth_kind === "client_credentials" ? "Get token" : "Test connection"
        }
      ),
      /* @__PURE__ */ jsx2(
        "button",
        {
          disabled: busy || !form.name || !form.url,
          onClick: save,
          className: "rounded bg-blue-600 px-3 py-1 text-xs text-white hover:bg-blue-500 disabled:opacity-50",
          children: "Save"
        }
      )
    ] })
  ] });
}

// src/features/instance-switcher/InstanceSwitcher.tsx
import { jsx as jsx3, jsxs as jsxs3 } from "react/jsx-runtime";
function InstanceSwitcher({ onSwitch }) {
  const { get } = useSndApi();
  const [instances, setInstances] = useState2([]);
  const [statuses, setStatuses] = useState2({});
  const [form, setForm] = useState2(null);
  const load = useCallback2(() => {
    get("/instances").then((d) => setInstances(d.instances ?? [])).catch(() => setInstances([]));
    get("/instances/status").then((d) => setStatuses(d && d.statuses ? d.statuses : d ?? {})).catch(() => setStatuses({}));
  }, [get]);
  useEffect(load, [load]);
  return /* @__PURE__ */ jsx3(
    "div",
    {
      className: "flex flex-col " + (form ? "" : "h-full overflow-hidden"),
      style: form ? void 0 : { maxHeight: "250px", height: "100%" },
      children: /* @__PURE__ */ jsxs3(Card, { children: [
        /* @__PURE__ */ jsxs3("div", { className: "flex items-center justify-between", children: [
          /* @__PURE__ */ jsx3("div", { className: "flex items-center gap-2", children: /* @__PURE__ */ jsxs3(CardTitle, { children: [
            "Instances ",
            /* @__PURE__ */ jsx3(CountBadge, { count: instances.length })
          ] }) }),
          !form && /* @__PURE__ */ jsxs3("div", { className: "group relative", style: { marginTop: "-20px" }, children: [
            /* @__PURE__ */ jsx3(
              "button",
              {
                onClick: () => setForm({}),
                "aria-label": "Register an instance",
                className: "flex h-6 w-6 items-center justify-center rounded border border-border hover:bg-muted/20",
                children: /* @__PURE__ */ jsx3(Plus, { size: 14 })
              }
            ),
            /* @__PURE__ */ jsx3("span", { className: "pointer-events-none absolute right-0 top-full mt-1 whitespace-nowrap rounded bg-black/80 px-2 py-1 text-[11px] text-white opacity-0 transition-opacity group-hover:opacity-100", children: "Register an instance" })
          ] })
        ] }),
        form ? /* @__PURE__ */ jsx3(
          InstanceForm,
          {
            edit: "id" in form ? form : null,
            onClose: () => setForm(null),
            onSaved: () => {
              load();
              onSwitch?.();
            }
          }
        ) : instances.length === 0 ? /* @__PURE__ */ jsx3("p", { className: "text-sm text-muted", children: "No instances registered yet." }) : /* @__PURE__ */ jsx3("ul", { className: "max-h-40 divide-y divide-border overflow-y-auto snd-scroll", children: instances.map((i) => /* @__PURE__ */ jsxs3("li", { className: "flex items-center justify-between py-2", children: [
          /* @__PURE__ */ jsxs3(
            "button",
            {
              onClick: () => setForm({ id: i.id, name: i.name, url: i.url, active: i.active, auth_kind: i.auth?.kind, client_id: i.auth?.client_id, secret_masked: i.secret_masked, tester_username: i.tester_username, tester_password_masked: i.tester_password_masked, permissions: i.permissions, evidence_path: i.evidence_path, privacy_mode: i.privacy_mode }),
              className: "min-w-0 flex-1 text-left hover:opacity-80",
              title: "Edit this instance",
              children: [
                /* @__PURE__ */ jsxs3("div", { className: "flex items-center gap-2", children: [
                  /* @__PURE__ */ jsx3(StatusDot, { state: statuses[i.id]?.state, message: statuses[i.id]?.message }),
                  /* @__PURE__ */ jsx3("span", { className: "font-medium", children: i.name }),
                  i.active && /* @__PURE__ */ jsx3("span", { className: "rounded-full bg-blue-500/15 px-2 py-0.5 text-[10px] font-medium text-blue-400", children: "ACTIVE" })
                ] }),
                /* @__PURE__ */ jsx3("div", { className: "truncate text-xs text-muted", children: i.url })
              ]
            }
          ),
          /* @__PURE__ */ jsx3("div", { className: "flex items-center gap-3", children: /* @__PURE__ */ jsx3(PermBadges, { perms: i.permissions }) })
        ] }, i.id)) })
      ] })
    }
  );
}

// src/features/agents/AgentsCard.tsx
import { Card as Card2, CardTitle as CardTitle2 } from "@kirocrew/app-sdk/ui";
import { useAppApi as useAppApi2, useChatLauncher, useNavigate } from "@kirocrew/app-sdk";
import { useCallback as useCallback3, useEffect as useEffect2, useState as useState3 } from "react";
import { MessageSquare } from "lucide-react";
import { jsx as jsx4, jsxs as jsxs4 } from "react/jsx-runtime";
function AgentsCard() {
  const { get } = useSndApi();
  const api = useAppApi2();
  const navigate = useNavigate();
  const launcher = useChatLauncher();
  const [agents, setAgents] = useState3([]);
  useEffect2(() => {
    get("/agents").then((d) => setAgents(d.agents ?? [])).catch(() => setAgents([]));
  }, [get]);
  const launch = useCallback3(
    async (agent) => {
      ;
      window.__mc_chat_launch = {
        agent,
        ts: Date.now()
      };
      try {
        const slot = await api.post("/api/chat/slots", { agent });
        const key = slot?.key ?? slot?.id;
        if (key) {
          navigate("/chat?slot=" + encodeURIComponent(key));
          return;
        }
      } catch {
      }
      launcher.openChat({ agent });
    },
    [api, navigate, launcher]
  );
  return /* @__PURE__ */ jsx4("div", { className: "flex h-full flex-col overflow-hidden", style: { maxHeight: "250px", height: "100%" }, children: /* @__PURE__ */ jsxs4(Card2, { children: [
    /* @__PURE__ */ jsx4("div", { className: "flex items-center gap-2", children: /* @__PURE__ */ jsxs4(CardTitle2, { children: [
      "Agents ",
      /* @__PURE__ */ jsx4(CountBadge, { count: agents.length })
    ] }) }),
    agents.length === 0 ? /* @__PURE__ */ jsx4("p", { className: "text-sm text-muted", children: "No agents bundled with this app." }) : /* @__PURE__ */ jsx4("ul", { className: "max-h-40 space-y-2 overflow-y-auto snd-scroll", children: agents.map((a) => /* @__PURE__ */ jsxs4(
      "li",
      {
        className: "flex items-center gap-3 rounded-md border border-border/50 px-3 py-2",
        children: [
          /* @__PURE__ */ jsx4("div", { className: "min-w-0 flex-1", children: /* @__PURE__ */ jsxs4("div", { className: "flex items-center gap-2", children: [
            /* @__PURE__ */ jsx4("span", { className: "font-mono text-sm", children: a.name }),
            /* @__PURE__ */ jsx4(CapabilityTag, { capability: a.capability })
          ] }) }),
          /* @__PURE__ */ jsx4(
            "button",
            {
              type: "button",
              title: `Start a chat with ${a.name}`,
              "aria-label": `Start a chat with ${a.name}`,
              onClick: () => launch(a.name),
              className: "inline-flex shrink-0 items-center justify-center rounded-md border border-border p-1.5 text-muted transition-colors hover:bg-muted/20 hover:text-foreground",
              children: /* @__PURE__ */ jsx4(MessageSquare, { className: "h-4 w-4" })
            }
          )
        ]
      },
      a.name
    )) })
  ] }) });
}
function CapabilityTag({ capability }) {
  const write = capability === "write-capable";
  return /* @__PURE__ */ jsx4(
    "span",
    {
      className: "rounded px-1.5 py-0.5 text-[10px] font-medium uppercase " + (write ? "bg-blue-500/15 text-blue-400" : "bg-muted/30 text-muted"),
      children: write ? "write" : "read-only"
    }
  );
}

// src/features/browser-sessions/SessionsCard.tsx
import { useEffect as useEffect4, useRef as useRef2, useState as useState4 } from "react";
import { Card as Card3, CardTitle as CardTitle3 } from "@kirocrew/app-sdk/ui";

// src/features/browser-sessions/BrowserStream.tsx
import { useEffect as useEffect3, useRef, useCallback as useCallback4 } from "react";
import { jsx as jsx5, jsxs as jsxs5 } from "react/jsx-runtime";
var W = 1920;
var H = 1080;
var SCALE = 0.75;
function BrowserStream({ sessionId }) {
  const frameRef = useRef(null);
  const cursorRef = useRef(null);
  const wsRef = useRef(null);
  const retryRef = useRef(0);
  const cursorState = useRef({ x: 0, y: 0, opacity: 0, animFrame: null });
  const drawCursor = useCallback4((x, y) => {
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
  const connect = useCallback4(() => {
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
  useEffect3(() => {
    connect();
    return () => {
      wsRef.current?.close();
      const cs = cursorState.current;
      if (cs.animFrame !== null) cancelAnimationFrame(cs.animFrame);
    };
  }, [connect]);
  const displayW = Math.floor(W * SCALE);
  const displayH = Math.floor(H * SCALE);
  return /* @__PURE__ */ jsxs5("div", { style: {
    position: "relative",
    width: "100%",
    maxWidth: displayW,
    aspectRatio: `${W} / ${H}`,
    margin: "0 auto"
  }, children: [
    /* @__PURE__ */ jsx5(
      "canvas",
      {
        ref: frameRef,
        width: W,
        height: H,
        style: { width: "100%", height: "100%", display: "block", background: "#111" }
      }
    ),
    /* @__PURE__ */ jsx5(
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
    /* @__PURE__ */ jsxs5("div", { style: {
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

// src/features/browser-sessions/SessionsCard.tsx
import { jsx as jsx6, jsxs as jsxs6 } from "react/jsx-runtime";
function elapsed(created_at) {
  const start = new Date(created_at).getTime();
  const secs = Math.floor((Date.now() - start) / 1e3);
  if (secs < 60) return `${secs}s`;
  if (secs < 3600) return `${Math.floor(secs / 60)}m ${secs % 60}s`;
  return `${Math.floor(secs / 3600)}h ${Math.floor(secs % 3600 / 60)}m`;
}
function StatusDot2({ status }) {
  const color = status === "active" ? "bg-green-500" : status === "idle" ? "bg-yellow-500" : "bg-gray-400";
  return /* @__PURE__ */ jsx6("span", { className: `inline-block w-2 h-2 rounded-full ${color} mr-1`, title: status });
}
function SessionsCard() {
  const { get, post } = useSndApi();
  const [sessions, setSessions] = useState4([]);
  const [openSid, setOpenSid] = useState4(null);
  const [stopping, setStopping] = useState4(/* @__PURE__ */ new Set());
  const timerRef = useRef2(null);
  const [tick, setTick] = useState4(0);
  useEffect4(() => {
    const fetchSessions = () => {
      get("/browser/sessions").then((d) => {
        const updated = d?.sessions ?? [];
        setSessions(updated);
        setOpenSid((prev) => prev && updated.some((s) => s.session_id === prev) ? prev : null);
      }).catch(() => setSessions([]));
    };
    fetchSessions();
    const poll = setInterval(fetchSessions, 5e3);
    return () => clearInterval(poll);
  }, []);
  useEffect4(() => {
    const t = setInterval(() => setTick((n) => n + 1), 1e3);
    return () => clearInterval(t);
  }, []);
  const stopSession = async (sid) => {
    setStopping((prev) => new Set(prev).add(sid));
    try {
      await fetch(`/api/apps/servicenow/browser/sessions/${sid}`, { method: "DELETE" });
      setSessions((prev) => prev.filter((s) => s.session_id !== sid));
      if (openSid === sid) setOpenSid(null);
    } catch (_) {
    }
    setStopping((prev) => {
      const n = new Set(prev);
      n.delete(sid);
      return n;
    });
  };
  return /* @__PURE__ */ jsxs6(Card3, { children: [
    /* @__PURE__ */ jsx6("div", { className: "flex items-center justify-between mb-2", children: /* @__PURE__ */ jsxs6(CardTitle3, { children: [
      "Active Sessions",
      sessions.length > 0 && /* @__PURE__ */ jsx6(CountBadge, { count: sessions.length })
    ] }) }),
    sessions.length === 0 ? /* @__PURE__ */ jsx6("p", { className: "text-xs text-muted py-2", children: "No active browser sessions" }) : /* @__PURE__ */ jsxs6("div", { className: openSid ? "flex flex-col gap-2" : "flex flex-col gap-2 max-h-40 overflow-y-auto snd-scroll", children: [
      openSid && /* @__PURE__ */ jsx6(
        "button",
        {
          onClick: () => setOpenSid(null),
          className: "self-start mb-1 px-2 py-0.5 rounded text-xs bg-muted/20 hover:bg-muted/40 transition-colors",
          children: "\u2190 Back to all sessions"
        }
      ),
      (openSid ? sessions.filter((s) => s.session_id === openSid) : sessions).map((s) => /* @__PURE__ */ jsxs6("div", { className: "border border-border rounded-md overflow-hidden", children: [
        /* @__PURE__ */ jsxs6("div", { className: "flex items-center gap-2 px-3 py-2 text-xs", children: [
          /* @__PURE__ */ jsx6(StatusDot2, { status: s.status }),
          /* @__PURE__ */ jsx6("span", { className: "font-mono text-muted", title: s.session_id, children: s.session_id.slice(0, 8) }),
          /* @__PURE__ */ jsx6("span", { className: "text-muted", children: "\xB7" }),
          /* @__PURE__ */ jsx6("span", { className: "text-muted", children: s.agent }),
          /* @__PURE__ */ jsx6("span", { className: "flex-1 truncate text-muted max-w-xs", title: s.current_url, children: s.current_url || "\u2014" }),
          /* @__PURE__ */ jsx6("span", { className: "text-muted tabular-nums", children: elapsed(s.created_at) }),
          /* @__PURE__ */ jsxs6("div", { className: "ml-auto flex items-center gap-1", children: [
            /* @__PURE__ */ jsx6(
              "button",
              {
                onClick: (e) => {
                  e.stopPropagation();
                  e.preventDefault();
                  window.open("/api/apps/servicenow/session-view?id=" + s.session_id, "_blank", "noopener,noreferrer");
                },
                className: "px-2 py-0.5 rounded text-xs bg-muted/20 hover:bg-muted/40 transition-colors",
                title: "Open live stream in a new tab",
                children: "\u2197"
              }
            ),
            /* @__PURE__ */ jsx6(
              "button",
              {
                onClick: () => setOpenSid(openSid === s.session_id ? null : s.session_id),
                className: `px-2 py-0.5 rounded text-xs transition-colors ${openSid === s.session_id ? "bg-blue-500/20 text-blue-400" : "bg-muted/20 hover:bg-muted/40"}`,
                title: openSid === s.session_id ? "Collapse stream" : "View live stream",
                children: openSid === s.session_id ? "\u25BE Hide" : "\u25B8 View"
              }
            ),
            /* @__PURE__ */ jsx6(
              "button",
              {
                onClick: () => stopSession(s.session_id),
                disabled: stopping.has(s.session_id),
                className: "px-2 py-0.5 rounded text-xs bg-red-500/15 text-red-400 hover:bg-red-500/25 disabled:opacity-40 transition-colors",
                title: "Stop this browser session",
                children: "\u25A0 Stop"
              }
            )
          ] })
        ] }),
        openSid === s.session_id && /* @__PURE__ */ jsx6("div", { className: "border-t border-border bg-black flex justify-center py-2", children: /* @__PURE__ */ jsx6(BrowserStream, { sessionId: s.session_id }) })
      ] }, s.session_id))
    ] })
  ] });
}

// src/features/browser-sessions/SavedSessionsCard.tsx
import { useEffect as useEffect5, useState as useState5 } from "react";
import { Card as Card4, CardTitle as CardTitle4 } from "@kirocrew/app-sdk/ui";
import { jsx as jsx7, jsxs as jsxs7 } from "react/jsx-runtime";
function duration(created_at, closed_at) {
  const ms = new Date(closed_at).getTime() - new Date(created_at).getTime();
  const secs = Math.floor(ms / 1e3);
  if (secs < 60) return `${secs}s`;
  if (secs < 3600) return `${Math.floor(secs / 60)}m ${secs % 60}s`;
  return `${Math.floor(secs / 3600)}h ${Math.floor(secs % 3600 / 60)}m`;
}
function formatDate(iso) {
  const d = new Date(iso);
  return d.toLocaleDateString() + " " + d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}
function mediaUrl(path) {
  return `/api/apps/servicenow/browser/sessions/media?path=${encodeURIComponent(path)}`;
}
function ScreenshotGallery({ dir }) {
  const { get } = useSndApi();
  const [paths, setPaths] = useState5([]);
  const [selected, setSelected] = useState5(null);
  useEffect5(() => {
    get(`/browser/sessions/screenshots?dir=${encodeURIComponent(dir)}`).then((d) => setPaths(d?.files ?? [])).catch(() => setPaths([]));
  }, [dir]);
  if (paths.length === 0) {
    return /* @__PURE__ */ jsx7("p", { className: "text-xs text-muted p-2", children: "No screenshots found in this session folder." });
  }
  return /* @__PURE__ */ jsxs7("div", { className: "p-2", children: [
    selected && /* @__PURE__ */ jsx7("div", { className: "mb-2", children: /* @__PURE__ */ jsx7(
      "img",
      {
        src: mediaUrl(selected),
        alt: "screenshot",
        className: "max-w-full rounded border border-border",
        style: { maxHeight: 400 }
      }
    ) }),
    /* @__PURE__ */ jsx7("div", { className: "flex flex-wrap gap-1", children: paths.map((p) => /* @__PURE__ */ jsx7(
      "img",
      {
        src: mediaUrl(p),
        alt: "thumb",
        onClick: () => setSelected(p === selected ? null : p),
        className: `h-16 w-24 object-cover rounded border cursor-pointer transition-opacity ${p === selected ? "border-blue-500 opacity-100" : "border-border opacity-70 hover:opacity-100"}`
      },
      p
    )) })
  ] });
}
function SavedSessionsCard() {
  const { get } = useSndApi();
  const [sessions, setSessions] = useState5([]);
  const [openSid, setOpenSid] = useState5(null);
  const [openMode, setOpenMode] = useState5(null);
  useEffect5(() => {
    get("/browser/sessions/history").then((d) => setSessions(d?.sessions ?? [])).catch(() => setSessions([]));
  }, []);
  const toggle = (sid, mode) => {
    if (openSid === sid && openMode === mode) {
      setOpenSid(null);
      setOpenMode(null);
    } else {
      setOpenSid(sid);
      setOpenMode(mode);
    }
  };
  return /* @__PURE__ */ jsxs7(Card4, { children: [
    /* @__PURE__ */ jsx7("div", { className: "flex items-center justify-between mb-2", children: /* @__PURE__ */ jsxs7(CardTitle4, { children: [
      "Saved Sessions",
      sessions.length > 0 && /* @__PURE__ */ jsx7(CountBadge, { count: sessions.length })
    ] }) }),
    sessions.length === 0 ? /* @__PURE__ */ jsx7("p", { className: "text-xs text-muted py-2", children: "No saved browser sessions yet" }) : /* @__PURE__ */ jsxs7("div", { className: openSid ? "flex flex-col gap-1" : "flex flex-col gap-1 max-h-80 overflow-y-auto snd-scroll", children: [
      openSid && /* @__PURE__ */ jsx7(
        "button",
        {
          onClick: () => {
            setOpenSid(null);
            setOpenMode(null);
          },
          className: "self-start mb-1 px-2 py-0.5 rounded text-xs bg-muted/20 hover:bg-muted/40 transition-colors",
          children: "\u2190 Back to all sessions"
        }
      ),
      (openSid ? sessions.filter((s) => s.session_id === openSid) : sessions).map((s) => /* @__PURE__ */ jsxs7("div", { className: "rounded border border-border/40 overflow-hidden", children: [
        /* @__PURE__ */ jsxs7("div", { className: "flex items-center gap-2 px-2 py-1.5 text-xs", children: [
          /* @__PURE__ */ jsx7("span", { className: "font-mono text-muted", title: s.session_id, children: s.session_id.slice(0, 8) }),
          /* @__PURE__ */ jsx7("span", { className: "text-muted", children: "\xB7" }),
          /* @__PURE__ */ jsx7("span", { className: "text-muted", children: s.agent }),
          /* @__PURE__ */ jsx7("span", { className: "text-muted", children: "\xB7" }),
          /* @__PURE__ */ jsx7("span", { className: "text-muted font-medium", children: s.instance || "\u2014" }),
          /* @__PURE__ */ jsx7("span", { className: "text-muted", children: "\xB7" }),
          /* @__PURE__ */ jsx7("span", { className: "text-muted", title: s.closed_at, children: formatDate(s.closed_at) }),
          /* @__PURE__ */ jsx7("span", { className: "text-muted tabular-nums", children: duration(s.created_at, s.closed_at) }),
          /* @__PURE__ */ jsxs7("div", { className: "ml-auto flex items-center gap-1", children: [
            s.video_path && /* @__PURE__ */ jsx7(
              "button",
              {
                onClick: () => toggle(s.session_id, "video"),
                className: `px-2 py-0.5 rounded text-xs transition-colors ${openSid === s.session_id && openMode === "video" ? "bg-blue-500/20 text-blue-400" : "bg-muted/20 hover:bg-muted/40"}`,
                title: "Play session recording",
                children: "\u{1F3AC}"
              }
            ),
            s.screenshot_dir && /* @__PURE__ */ jsx7(
              "button",
              {
                onClick: () => toggle(s.session_id, "screenshots"),
                className: `px-2 py-0.5 rounded text-xs transition-colors ${openSid === s.session_id && openMode === "screenshots" ? "bg-blue-500/20 text-blue-400" : "bg-muted/20 hover:bg-muted/40"}`,
                title: "View screenshots",
                children: "\u{1F4F8}"
              }
            )
          ] })
        ] }),
        openSid === s.session_id && openMode === "video" && s.video_path && /* @__PURE__ */ jsx7("div", { className: "border-t border-border bg-black p-2 flex justify-center", children: /* @__PURE__ */ jsx7(
          "video",
          {
            src: mediaUrl(s.video_path),
            controls: true,
            style: { maxWidth: "100%", maxHeight: 400, borderRadius: 4 }
          }
        ) }),
        openSid === s.session_id && openMode === "screenshots" && s.screenshot_dir && /* @__PURE__ */ jsx7("div", { className: "border-t border-border", children: /* @__PURE__ */ jsx7(ScreenshotGallery, { dir: s.screenshot_dir }) })
      ] }, s.session_id))
    ] })
  ] });
}

// src/features/activity-log/ActivityLog.tsx
import { Card as Card5, CardTitle as CardTitle5 } from "@kirocrew/app-sdk/ui";
import { useCallback as useCallback5, useEffect as useEffect6, useState as useState6 } from "react";
import { Fragment as Fragment2, jsx as jsx8, jsxs as jsxs8 } from "react/jsx-runtime";
var OPS2 = ["", "create", "update", "delete"];
var OUTCOMES = ["", "success", "failure"];
function ActivityLog({ reloadKey }) {
  const { get } = useSndApi();
  const [entries, setEntries] = useState6([]);
  const [op, setOp] = useState6("");
  const [outcome, setOutcome] = useState6("");
  const [table, setTable] = useState6("");
  const [fromDate, setFromDate] = useState6("");
  const [toDate, setToDate] = useState6("");
  const [openIdx, setOpenIdx] = useState6(null);
  const load = useCallback5(() => {
    const qs = new URLSearchParams();
    if (op) qs.set("op", op);
    if (outcome) qs.set("outcome", outcome);
    if (table) qs.set("table", table);
    if (fromDate) {
      const t = Date.parse(fromDate + "T00:00:00");
      if (!Number.isNaN(t)) qs.set("since", String(Math.floor(t / 1e3)));
    }
    if (toDate) {
      const t = Date.parse(toDate + "T23:59:59");
      if (!Number.isNaN(t)) qs.set("until", String(Math.floor(t / 1e3)));
    }
    get(`/activity?${qs.toString()}`).then((d) => {
      setEntries(d.entries ?? []);
      setOpenIdx(null);
    }).catch(() => {
      setEntries([]);
      setOpenIdx(null);
    });
  }, [get, op, outcome, table, fromDate, toDate]);
  useEffect6(load, [load, reloadKey]);
  return /* @__PURE__ */ jsxs8(Card5, { children: [
    /* @__PURE__ */ jsxs8(CardTitle5, { children: [
      "Activity log ",
      /* @__PURE__ */ jsx8(CountBadge, { count: entries.length })
    ] }),
    /* @__PURE__ */ jsxs8("div", { className: "mb-3 flex flex-wrap items-center gap-2 text-xs", children: [
      /* @__PURE__ */ jsx8("select", { value: op, onChange: (e) => setOp(e.target.value), className: "rounded border border-border bg-transparent px-2 py-1", children: OPS2.map((o) => /* @__PURE__ */ jsx8("option", { value: o, children: o || "all ops" }, o)) }),
      /* @__PURE__ */ jsx8("select", { value: outcome, onChange: (e) => setOutcome(e.target.value), className: "rounded border border-border bg-transparent px-2 py-1", children: OUTCOMES.map((o) => /* @__PURE__ */ jsx8("option", { value: o, children: o || "all outcomes" }, o)) }),
      /* @__PURE__ */ jsx8(
        "input",
        {
          value: table,
          onChange: (e) => setTable(e.target.value),
          placeholder: "filter table\u2026",
          className: "rounded border border-border bg-transparent px-2 py-1"
        }
      ),
      /* @__PURE__ */ jsxs8("label", { className: "flex items-center gap-1 text-muted", children: [
        "from",
        /* @__PURE__ */ jsx8(
          "input",
          {
            type: "date",
            value: fromDate,
            onChange: (e) => setFromDate(e.target.value),
            className: "rounded border border-border bg-transparent px-2 py-1"
          }
        )
      ] }),
      /* @__PURE__ */ jsxs8("label", { className: "flex items-center gap-1 text-muted", children: [
        "to",
        /* @__PURE__ */ jsx8(
          "input",
          {
            type: "date",
            value: toDate,
            onChange: (e) => setToDate(e.target.value),
            className: "rounded border border-border bg-transparent px-2 py-1"
          }
        )
      ] }),
      (fromDate || toDate) && /* @__PURE__ */ jsx8(
        "button",
        {
          type: "button",
          onClick: () => {
            setFromDate("");
            setToDate("");
          },
          className: "rounded border border-border px-2 py-1 text-muted hover:bg-muted/20",
          children: "clear dates"
        }
      )
    ] }),
    entries.length === 0 ? /* @__PURE__ */ jsx8("p", { className: "text-sm text-muted", children: "No activity recorded yet." }) : /* @__PURE__ */ jsx8("div", { className: "overflow-x-auto", children: /* @__PURE__ */ jsxs8("table", { className: "w-full text-left text-xs", children: [
      /* @__PURE__ */ jsx8("thead", { className: "text-muted", children: /* @__PURE__ */ jsxs8("tr", { children: [
        /* @__PURE__ */ jsx8("th", { className: "py-1 pr-3 w-4" }),
        /* @__PURE__ */ jsx8("th", { className: "py-1 pr-3", children: "When" }),
        /* @__PURE__ */ jsx8("th", { className: "py-1 pr-3", children: "Instance" }),
        /* @__PURE__ */ jsx8("th", { className: "py-1 pr-3", children: "Op" }),
        /* @__PURE__ */ jsx8("th", { className: "py-1 pr-3", children: "Table" }),
        /* @__PURE__ */ jsx8("th", { className: "py-1 pr-3", children: "Scope" }),
        /* @__PURE__ */ jsx8("th", { className: "py-1 pr-3", children: "Update set" }),
        /* @__PURE__ */ jsx8("th", { className: "py-1 pr-3", children: "Outcome" })
      ] }) }),
      /* @__PURE__ */ jsx8("tbody", { children: entries.map((e, idx) => {
        const hasDetail = !!(e.request && Object.keys(e.request).length) || !!(e.response && Object.keys(e.response).length);
        const isOpen = openIdx === idx;
        return /* @__PURE__ */ jsxs8(Fragment2, { children: [
          /* @__PURE__ */ jsxs8(
            "tr",
            {
              className: "cursor-pointer border-t border-border/50 hover:bg-muted/10",
              onClick: () => setOpenIdx(isOpen ? null : idx),
              title: "Click to view request / response payload",
              children: [
                /* @__PURE__ */ jsx8("td", { className: "py-1 pr-3 font-mono text-muted", children: isOpen ? "\u25BE" : "\u25B8" }),
                /* @__PURE__ */ jsx8("td", { className: "py-1 pr-3 font-mono", children: fmt(e.timestamp) }),
                /* @__PURE__ */ jsx8("td", { className: "py-1 pr-3", children: e.instance }),
                /* @__PURE__ */ jsx8("td", { className: "py-1 pr-3 font-mono", children: e.op }),
                /* @__PURE__ */ jsx8("td", { className: "py-1 pr-3 font-mono", children: e.table }),
                /* @__PURE__ */ jsx8("td", { className: "py-1 pr-3 font-mono", children: short(e.scope) }),
                /* @__PURE__ */ jsx8("td", { className: "py-1 pr-3 font-mono", children: short(e.update_set) }),
                /* @__PURE__ */ jsx8("td", { className: "py-1 pr-3", children: /* @__PURE__ */ jsx8(StatusPill, { ok: e.outcome === "success", label: e.outcome }) })
              ]
            },
            idx
          ),
          isOpen && /* @__PURE__ */ jsxs8("tr", { className: "border-t border-border/30 bg-muted/5", children: [
            /* @__PURE__ */ jsx8("td", {}),
            /* @__PURE__ */ jsx8("td", { colSpan: 7, className: "py-2 pr-3", children: hasDetail ? /* @__PURE__ */ jsxs8("div", { className: "space-y-2", children: [
              /* @__PURE__ */ jsxs8("div", { className: "mb-1 text-muted", children: [
                "sys_id: ",
                /* @__PURE__ */ jsx8("span", { className: "font-mono", children: e.sys_id || "\u2014" })
              ] }),
              /* @__PURE__ */ jsx8(PayloadViewer, { label: "Request", value: e.request }),
              /* @__PURE__ */ jsx8(PayloadViewer, { label: "Response", value: e.response }),
              /* @__PURE__ */ jsx8("p", { className: "text-[10px] text-muted", children: "Sensitive fields are redacted before storage." })
            ] }) : /* @__PURE__ */ jsx8("p", { className: "text-muted", children: "No payload captured for this entry." }) })
          ] }, `${idx}-detail`)
        ] });
      }) })
    ] }) })
  ] });
}
function fmt(ts) {
  if (!ts) return "\u2014";
  return new Date(ts * 1e3).toLocaleString();
}
function short(v) {
  return v ? v.slice(0, 8) + "\u2026" : "\u2014";
}
function pretty(v) {
  try {
    return JSON.stringify(v ?? {}, null, 2);
  } catch {
    return String(v);
  }
}
var PREVIEW_LINES = 12;
function PayloadViewer({ label, value }) {
  const [query, setQuery] = useState6("");
  const [expanded, setExpanded] = useState6(false);
  const text = pretty(value);
  const allLines = text.split("\n");
  const q = query.trim().toLowerCase();
  const matched = q ? allLines.map((line, i) => ({ line, n: i + 1 })).filter((r) => r.line.toLowerCase().includes(q)) : allLines.map((line, i) => ({ line, n: i + 1 }));
  const shown = expanded || q ? matched : matched.slice(0, PREVIEW_LINES);
  const truncated = !expanded && !q && matched.length > PREVIEW_LINES;
  return /* @__PURE__ */ jsxs8("div", { className: "rounded border border-border/50 bg-background/50", children: [
    /* @__PURE__ */ jsxs8("div", { className: "flex items-center gap-2 border-b border-border/40 px-2 py-1 text-[11px]", children: [
      /* @__PURE__ */ jsx8("span", { className: "text-muted", children: label }),
      /* @__PURE__ */ jsxs8("span", { className: "text-muted/60", children: [
        allLines.length,
        " lines"
      ] }),
      /* @__PURE__ */ jsx8(
        "input",
        {
          value: query,
          onChange: (ev) => setQuery(ev.target.value),
          placeholder: "search\u2026",
          className: "ml-auto w-28 rounded border border-border/50 bg-transparent px-1.5 py-0.5"
        }
      ),
      /* @__PURE__ */ jsx8(
        "button",
        {
          type: "button",
          onClick: () => setExpanded((x) => !x),
          className: "rounded border border-border/50 px-1.5 py-0.5 hover:bg-muted/20",
          title: expanded ? "Collapse" : "Expand",
          children: expanded ? "Collapse" : "Expand"
        }
      )
    ] }),
    /* @__PURE__ */ jsxs8("div", { className: "max-h-80 overflow-y-auto font-mono text-[11px] leading-relaxed snd-scroll", children: [
      shown.length === 0 ? /* @__PURE__ */ jsx8("div", { className: "px-2 py-1 text-muted", children: "no matching lines" }) : shown.map((r) => /* @__PURE__ */ jsxs8("div", { className: "flex", children: [
        /* @__PURE__ */ jsx8("span", { className: "select-none border-r border-border/30 px-2 text-right text-muted/50", style: { minWidth: "3ch" }, children: r.n }),
        /* @__PURE__ */ jsx8("span", { className: "whitespace-pre-wrap break-all px-2", children: highlight(r.line, q) })
      ] }, r.n)),
      truncated && /* @__PURE__ */ jsxs8(
        "button",
        {
          type: "button",
          onClick: () => setExpanded(true),
          className: "w-full px-2 py-1 text-left text-muted hover:bg-muted/20",
          children: [
            "\u2026",
            matched.length - PREVIEW_LINES,
            " more lines \u2014 expand"
          ]
        }
      )
    ] })
  ] });
}
function highlight(line, q) {
  if (!q) return line;
  const idx = line.toLowerCase().indexOf(q);
  if (idx === -1) return line;
  return /* @__PURE__ */ jsxs8(Fragment2, { children: [
    line.slice(0, idx),
    /* @__PURE__ */ jsx8("mark", { className: "bg-yellow-400/40", children: line.slice(idx, idx + q.length) }),
    line.slice(idx + q.length)
  ] });
}

// src/App.tsx
import { Fragment as Fragment3, jsx as jsx9, jsxs as jsxs9 } from "react/jsx-runtime";
var SESSION_OPEN_EVENT = "snd:open-session";
function ServiceNow() {
  const [reloadKey, setReloadKey] = useState7(0);
  const [streamSession, setStreamSession] = useState7(null);
  const bump = () => setReloadKey((k) => k + 1);
  useEffect7(() => {
    const handler = (e) => {
      const sid = e.detail;
      if (sid) setStreamSession(sid);
    };
    window.addEventListener(SESSION_OPEN_EVENT, handler);
    return () => window.removeEventListener(SESSION_OPEN_EVENT, handler);
  }, []);
  if (streamSession) {
    return /* @__PURE__ */ jsxs9("div", { style: {
      position: "fixed",
      inset: 0,
      background: "#000",
      zIndex: 1e3,
      display: "flex",
      flexDirection: "column",
      alignItems: "center"
    }, children: [
      /* @__PURE__ */ jsxs9("div", { style: {
        width: "100%",
        display: "flex",
        alignItems: "center",
        justifyContent: "space-between",
        padding: "8px 16px",
        background: "rgba(0,0,0,0.8)",
        borderBottom: "1px solid #222"
      }, children: [
        /* @__PURE__ */ jsxs9("span", { style: { color: "#888", fontSize: 11, fontFamily: "monospace" }, children: [
          "Browser Session \xB7 ",
          streamSession.slice(0, 8),
          " \xB7 live"
        ] }),
        /* @__PURE__ */ jsx9(
          "button",
          {
            onClick: () => setStreamSession(null),
            style: {
              background: "transparent",
              border: "1px solid #444",
              color: "#aaa",
              borderRadius: 4,
              padding: "2px 10px",
              cursor: "pointer",
              fontSize: 12
            },
            children: "\u2715 Close"
          }
        )
      ] }),
      /* @__PURE__ */ jsx9("div", { style: { flex: 1, width: "100%", display: "flex", alignItems: "center", justifyContent: "center" }, children: /* @__PURE__ */ jsx9(BrowserStream, { sessionId: streamSession }) })
    ] });
  }
  return /* @__PURE__ */ jsxs9(Fragment3, { children: [
    /* @__PURE__ */ jsx9("style", { children: `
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
    /* @__PURE__ */ jsx9(
      PageHeader,
      {
        title: "ServiceNow",
        subtitle: "Agent activity on your ServiceNow instances"
      }
    ),
    /* @__PURE__ */ jsxs9("div", { className: "px-6 pb-8 overflow-y-auto flex-1 min-h-0 space-y-4 snd-scroll", children: [
      /* @__PURE__ */ jsxs9("div", { className: "grid grid-cols-1 items-stretch gap-4 md:grid-cols-2", children: [
        /* @__PURE__ */ jsx9(InstanceSwitcher, { onSwitch: bump }),
        /* @__PURE__ */ jsx9(AgentsCard, {})
      ] }),
      /* @__PURE__ */ jsxs9("div", { className: "grid grid-cols-1 gap-4 md:grid-cols-2", children: [
        /* @__PURE__ */ jsx9(SessionsCard, {}),
        /* @__PURE__ */ jsx9(SavedSessionsCard, {})
      ] }),
      /* @__PURE__ */ jsx9(ActivityLog, { reloadKey })
    ] })
  ] });
}
export {
  SESSION_OPEN_EVENT,
  ServiceNow as default
};
