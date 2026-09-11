// src/App.tsx
import { PageHeader } from "@kirocrew/app-sdk/ui";
import { useState as useState5 } from "react";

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
    tester_password: edit?.tester_password_masked ?? ""
  });
  const [tab, setTab] = useState("connection");
  const [perms, setPerms] = useState(
    edit?.permissions ?? { read: true, create: false, update: false, delete: false }
  );
  const [test, setTest] = useState(null);
  const [busy, setBusy] = useState(false);
  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }));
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
        field("client_id", "Client ID"),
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
      field("tester_username", "Impersonator username"),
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
    /* @__PURE__ */ jsx2("div", { className: "mt-2 space-y-2", children: test && /* @__PURE__ */ jsxs2("div", { className: "rounded px-2 py-1 text-xs " + (test.ok ? "bg-green-500/15 text-green-500" : "bg-red-500/15 text-red-500"), children: [
      test.ok ? "\u2713 " : "\u2715 ",
      test.message
    ] }) }),
    /* @__PURE__ */ jsxs2("div", { className: "mt-3 flex items-center justify-end gap-2", children: [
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
        ) : instances.length === 0 ? /* @__PURE__ */ jsx3("p", { className: "text-sm text-muted", children: "No instances registered yet." }) : /* @__PURE__ */ jsx3("ul", { className: "max-h-40 divide-y divide-border overflow-y-auto", children: instances.map((i) => /* @__PURE__ */ jsxs3("li", { className: "flex items-center justify-between py-2", children: [
          /* @__PURE__ */ jsxs3(
            "button",
            {
              onClick: () => setForm({ id: i.id, name: i.name, url: i.url, active: i.active, auth_kind: i.auth?.kind, client_id: i.auth?.client_id, secret_masked: i.secret_masked, tester_username: i.tester_username, tester_password_masked: i.tester_password_masked, permissions: i.permissions }),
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
    agents.length === 0 ? /* @__PURE__ */ jsx4("p", { className: "text-sm text-muted", children: "No agents bundled with this app." }) : /* @__PURE__ */ jsx4("ul", { className: "max-h-40 space-y-2 overflow-y-auto", children: agents.map((a) => /* @__PURE__ */ jsxs4(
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

// src/features/activity-log/ActivityLog.tsx
import { Card as Card3, CardTitle as CardTitle3 } from "@kirocrew/app-sdk/ui";
import { useCallback as useCallback4, useEffect as useEffect3, useState as useState4 } from "react";
import { Fragment as Fragment2, jsx as jsx5, jsxs as jsxs5 } from "react/jsx-runtime";
var OPS2 = ["", "create", "update", "delete"];
var OUTCOMES = ["", "success", "failure"];
function ActivityLog({ reloadKey }) {
  const { get } = useSndApi();
  const [entries, setEntries] = useState4([]);
  const [op, setOp] = useState4("");
  const [outcome, setOutcome] = useState4("");
  const [table, setTable] = useState4("");
  const [fromDate, setFromDate] = useState4("");
  const [toDate, setToDate] = useState4("");
  const [openIdx, setOpenIdx] = useState4(null);
  const load = useCallback4(() => {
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
  useEffect3(load, [load, reloadKey]);
  return /* @__PURE__ */ jsxs5(Card3, { children: [
    /* @__PURE__ */ jsxs5(CardTitle3, { children: [
      "Activity log ",
      /* @__PURE__ */ jsx5(CountBadge, { count: entries.length })
    ] }),
    /* @__PURE__ */ jsxs5("div", { className: "mb-3 flex flex-wrap items-center gap-2 text-xs", children: [
      /* @__PURE__ */ jsx5("select", { value: op, onChange: (e) => setOp(e.target.value), className: "rounded border border-border bg-transparent px-2 py-1", children: OPS2.map((o) => /* @__PURE__ */ jsx5("option", { value: o, children: o || "all ops" }, o)) }),
      /* @__PURE__ */ jsx5("select", { value: outcome, onChange: (e) => setOutcome(e.target.value), className: "rounded border border-border bg-transparent px-2 py-1", children: OUTCOMES.map((o) => /* @__PURE__ */ jsx5("option", { value: o, children: o || "all outcomes" }, o)) }),
      /* @__PURE__ */ jsx5(
        "input",
        {
          value: table,
          onChange: (e) => setTable(e.target.value),
          placeholder: "filter table\u2026",
          className: "rounded border border-border bg-transparent px-2 py-1"
        }
      ),
      /* @__PURE__ */ jsxs5("label", { className: "flex items-center gap-1 text-muted", children: [
        "from",
        /* @__PURE__ */ jsx5(
          "input",
          {
            type: "date",
            value: fromDate,
            onChange: (e) => setFromDate(e.target.value),
            className: "rounded border border-border bg-transparent px-2 py-1"
          }
        )
      ] }),
      /* @__PURE__ */ jsxs5("label", { className: "flex items-center gap-1 text-muted", children: [
        "to",
        /* @__PURE__ */ jsx5(
          "input",
          {
            type: "date",
            value: toDate,
            onChange: (e) => setToDate(e.target.value),
            className: "rounded border border-border bg-transparent px-2 py-1"
          }
        )
      ] }),
      (fromDate || toDate) && /* @__PURE__ */ jsx5(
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
    entries.length === 0 ? /* @__PURE__ */ jsx5("p", { className: "text-sm text-muted", children: "No activity recorded yet." }) : /* @__PURE__ */ jsx5("div", { className: "overflow-x-auto", children: /* @__PURE__ */ jsxs5("table", { className: "w-full text-left text-xs", children: [
      /* @__PURE__ */ jsx5("thead", { className: "text-muted", children: /* @__PURE__ */ jsxs5("tr", { children: [
        /* @__PURE__ */ jsx5("th", { className: "py-1 pr-3 w-4" }),
        /* @__PURE__ */ jsx5("th", { className: "py-1 pr-3", children: "When" }),
        /* @__PURE__ */ jsx5("th", { className: "py-1 pr-3", children: "Instance" }),
        /* @__PURE__ */ jsx5("th", { className: "py-1 pr-3", children: "Op" }),
        /* @__PURE__ */ jsx5("th", { className: "py-1 pr-3", children: "Table" }),
        /* @__PURE__ */ jsx5("th", { className: "py-1 pr-3", children: "Scope" }),
        /* @__PURE__ */ jsx5("th", { className: "py-1 pr-3", children: "Update set" }),
        /* @__PURE__ */ jsx5("th", { className: "py-1 pr-3", children: "Outcome" })
      ] }) }),
      /* @__PURE__ */ jsx5("tbody", { children: entries.map((e, idx) => {
        const hasDetail = !!(e.request && Object.keys(e.request).length) || !!(e.response && Object.keys(e.response).length);
        const isOpen = openIdx === idx;
        return /* @__PURE__ */ jsxs5(Fragment2, { children: [
          /* @__PURE__ */ jsxs5(
            "tr",
            {
              className: "cursor-pointer border-t border-border/50 hover:bg-muted/10",
              onClick: () => setOpenIdx(isOpen ? null : idx),
              title: "Click to view request / response payload",
              children: [
                /* @__PURE__ */ jsx5("td", { className: "py-1 pr-3 font-mono text-muted", children: isOpen ? "\u25BE" : "\u25B8" }),
                /* @__PURE__ */ jsx5("td", { className: "py-1 pr-3 font-mono", children: fmt(e.timestamp) }),
                /* @__PURE__ */ jsx5("td", { className: "py-1 pr-3", children: e.instance }),
                /* @__PURE__ */ jsx5("td", { className: "py-1 pr-3 font-mono", children: e.op }),
                /* @__PURE__ */ jsx5("td", { className: "py-1 pr-3 font-mono", children: e.table }),
                /* @__PURE__ */ jsx5("td", { className: "py-1 pr-3 font-mono", children: short(e.scope) }),
                /* @__PURE__ */ jsx5("td", { className: "py-1 pr-3 font-mono", children: short(e.update_set) }),
                /* @__PURE__ */ jsx5("td", { className: "py-1 pr-3", children: /* @__PURE__ */ jsx5(StatusPill, { ok: e.outcome === "success", label: e.outcome }) })
              ]
            },
            idx
          ),
          isOpen && /* @__PURE__ */ jsxs5("tr", { className: "border-t border-border/30 bg-muted/5", children: [
            /* @__PURE__ */ jsx5("td", {}),
            /* @__PURE__ */ jsx5("td", { colSpan: 7, className: "py-2 pr-3", children: hasDetail ? /* @__PURE__ */ jsxs5("div", { className: "space-y-2", children: [
              /* @__PURE__ */ jsxs5("div", { className: "mb-1 text-muted", children: [
                "sys_id: ",
                /* @__PURE__ */ jsx5("span", { className: "font-mono", children: e.sys_id || "\u2014" })
              ] }),
              /* @__PURE__ */ jsx5(PayloadViewer, { label: "Request", value: e.request }),
              /* @__PURE__ */ jsx5(PayloadViewer, { label: "Response", value: e.response }),
              /* @__PURE__ */ jsx5("p", { className: "text-[10px] text-muted", children: "Sensitive fields are redacted before storage." })
            ] }) : /* @__PURE__ */ jsx5("p", { className: "text-muted", children: "No payload captured for this entry." }) })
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
  const [query, setQuery] = useState4("");
  const [expanded, setExpanded] = useState4(false);
  const text = pretty(value);
  const allLines = text.split("\n");
  const q = query.trim().toLowerCase();
  const matched = q ? allLines.map((line, i) => ({ line, n: i + 1 })).filter((r) => r.line.toLowerCase().includes(q)) : allLines.map((line, i) => ({ line, n: i + 1 }));
  const shown = expanded || q ? matched : matched.slice(0, PREVIEW_LINES);
  const truncated = !expanded && !q && matched.length > PREVIEW_LINES;
  return /* @__PURE__ */ jsxs5("div", { className: "rounded border border-border/50 bg-background/50", children: [
    /* @__PURE__ */ jsxs5("div", { className: "flex items-center gap-2 border-b border-border/40 px-2 py-1 text-[11px]", children: [
      /* @__PURE__ */ jsx5("span", { className: "text-muted", children: label }),
      /* @__PURE__ */ jsxs5("span", { className: "text-muted/60", children: [
        allLines.length,
        " lines"
      ] }),
      /* @__PURE__ */ jsx5(
        "input",
        {
          value: query,
          onChange: (ev) => setQuery(ev.target.value),
          placeholder: "search\u2026",
          className: "ml-auto w-28 rounded border border-border/50 bg-transparent px-1.5 py-0.5"
        }
      ),
      /* @__PURE__ */ jsx5(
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
    /* @__PURE__ */ jsxs5("div", { className: "max-h-80 overflow-y-auto font-mono text-[11px] leading-relaxed", children: [
      shown.length === 0 ? /* @__PURE__ */ jsx5("div", { className: "px-2 py-1 text-muted", children: "no matching lines" }) : shown.map((r) => /* @__PURE__ */ jsxs5("div", { className: "flex", children: [
        /* @__PURE__ */ jsx5("span", { className: "select-none border-r border-border/30 px-2 text-right text-muted/50", style: { minWidth: "3ch" }, children: r.n }),
        /* @__PURE__ */ jsx5("span", { className: "whitespace-pre-wrap break-all px-2", children: highlight(r.line, q) })
      ] }, r.n)),
      truncated && /* @__PURE__ */ jsxs5(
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
  return /* @__PURE__ */ jsxs5(Fragment2, { children: [
    line.slice(0, idx),
    /* @__PURE__ */ jsx5("mark", { className: "bg-yellow-400/40", children: line.slice(idx, idx + q.length) }),
    line.slice(idx + q.length)
  ] });
}

// src/App.tsx
import { Fragment as Fragment3, jsx as jsx6, jsxs as jsxs6 } from "react/jsx-runtime";
function ServiceNow() {
  const [reloadKey, setReloadKey] = useState5(0);
  const bump = () => setReloadKey((k) => k + 1);
  return /* @__PURE__ */ jsxs6(Fragment3, { children: [
    /* @__PURE__ */ jsx6(
      PageHeader,
      {
        title: "ServiceNow",
        subtitle: "Agent activity on your ServiceNow instances"
      }
    ),
    /* @__PURE__ */ jsxs6("div", { className: "px-6 pb-8 overflow-y-auto flex-1 min-h-0 space-y-4", children: [
      /* @__PURE__ */ jsxs6("div", { className: "grid grid-cols-1 items-stretch gap-4 md:grid-cols-2", children: [
        /* @__PURE__ */ jsx6(InstanceSwitcher, { onSwitch: bump }),
        /* @__PURE__ */ jsx6(AgentsCard, {})
      ] }),
      /* @__PURE__ */ jsx6(ActivityLog, { reloadKey })
    ] })
  ] });
}
export {
  ServiceNow as default
};
