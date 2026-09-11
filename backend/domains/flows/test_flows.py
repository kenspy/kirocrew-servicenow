from backend.domains._fakes import FakeClient
from backend.domains.flows.service import FlowsService

FLOW = "0123456789abcdef0123456789abcdef"
SUB = "ffffffffffffffffffffffffffffffff"


def test_classic_workflow_detected_and_flagged():
    client = FakeClient()
    # a wf_workflow record exists at this sys_id → detect classic, do not misread as flow
    client.get_responses[("wf_workflow", FLOW)] = {"sys_id": FLOW, "name": "Legacy WF"}
    out = FlowsService(client).get(FLOW)
    assert out["kind"] == "classic_workflow"
    assert "different engine" in out["note"]


def test_flow_graph_orders_steps_and_reads_alias_only():
    client = FakeClient()
    client.get_responses[("wf_workflow", FLOW)] = None
    client.get_responses[("sys_hub_flow", FLOW)] = {
        "sys_id": FLOW, "name": "Jira Flow", "sys_scope": {"value": "s"}, "active": "true"
    }
    client.list_responses["sys_hub_action_instance"] = [
        {"sys_id": "a2", "order": "200", "label": "Second", "action_type_id": {"value": "t2"}},
        {"sys_id": "a1", "order": "100", "label": "First", "action_type_id": {"value": "t1"}},
    ]
    client.list_responses["sys_hub_trigger_instance"] = [
        {"trigger_type": "record", "table": "incident"}
    ]
    client.list_responses["sys_variable_value"] = []
    # connections surface ALIASES only — no password/token fields present
    client.list_responses["sys_alias"] = [
        {"sys_id": "c1", "name": "Jira Connection", "type": "connection"}
    ]
    out = FlowsService(client).get(FLOW, include_io=False)
    assert out["kind"] == "flow"
    assert [s["label"] for s in out["steps"]] == ["First", "Second"]  # ordered by `order`
    assert out["connections"] == [{"sys_id": "c1", "alias": "Jira Connection", "type": "connection"}]
    # ensure we never queried a secret-bearing field set on sys_connection
    assert not any(c[1] == "sys_connection" for c in client.calls)


def test_cycle_guard_stops_infinite_subflow_recursion():
    client = FakeClient()
    client.get_responses[("wf_workflow", FLOW)] = None
    client.get_responses[("sys_hub_flow", FLOW)] = {"sys_id": FLOW, "name": "A", "active": "true"}
    client.get_responses[("wf_workflow", SUB)] = None
    # A's step calls back into A (self-cycle) via sub_flow
    client.list_responses["sys_hub_action_instance"] = [
        {"sys_id": "a1", "order": "100", "label": "loop", "sub_flow": {"value": FLOW}},
    ]
    client.list_responses["sys_hub_trigger_instance"] = []
    client.list_responses["sys_variable_value"] = []
    client.list_responses["sys_alias"] = []
    out = FlowsService(client).get(FLOW, depth=3, include_io=False)
    # the recursive subflow should be guarded, not infinite
    assert out["subflows"][0].get("truncated") is True


def test_list_index_shape():
    client = FakeClient()
    client.list_responses["sys_hub_flow"] = [
        {"sys_id": FLOW, "name": "F1", "sys_scope": {"value": "s"}, "active": "true",
         "trigger_type": "record"}
    ]
    client.list_responses["sys_hub_action_instance"] = [{"sys_id": "a1"}]
    out = FlowsService(client).list()
    assert out["flows"][0]["name"] == "F1"
    assert out["flows"][0]["active"] is True
    assert out["flows"][0]["step_count"] == 1
