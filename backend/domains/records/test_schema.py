from backend.domains._fakes import FakeClient
from backend.domains.records.schema_service import SchemaService


def test_describe_reports_tracking_true():
    client = FakeClient()
    client.list_responses["sys_dictionary"] = [
        {"element": "short_description", "internal_type": {"value": "string"}}
    ]
    client.list_responses["sys_update_object"] = [{"sys_id": "x"}]  # tracked
    out = SchemaService(client).describe_table("incident")
    assert out["update_set_tracked"] is True
    assert out["columns"][0]["name"] == "short_description"


def test_describe_reports_tracking_false():
    client = FakeClient()
    client.list_responses["sys_dictionary"] = []
    client.list_responses["sys_update_object"] = []  # not tracked
    out = SchemaService(client).describe_table("u_data")
    assert out["update_set_tracked"] is False


def test_atf_results_parsing():
    client = FakeClient()
    client.list_responses["sys_atf_test_suite_result"] = [
        {"sys_id": "r1", "test_suite": {"value": "s1"}, "status": "success",
         "passed": "5", "failed": "0", "sys_created_on": "2026-01-01"}
    ]
    out = SchemaService(client).get_atf_results()
    assert out["results"][0]["passed"] == 5
    assert out["results"][0]["suite"] == "s1"
