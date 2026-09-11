from backend.domains.audit.service import AuditService


def _svc():
    t = [0]

    def clock():
        t[0] += 1
        return float(t[0])

    return AuditService(clock=clock)


def test_record_shape():
    svc = _svc()
    e = svc.record(instance="dev", tool="sn_record", op="create", table="x_a_thing",
                   sys_id="abc", scope="s1", update_set="u1")
    d = e.to_dict()
    for k in ("instance", "tool", "op", "table", "sys_id", "scope", "update_set",
              "outcome", "timestamp"):
        assert k in d
    assert d["instance"] == "dev" and d["outcome"] == "success"


def test_filtering():
    svc = _svc()
    svc.record(instance="dev", tool="sn_record", op="create", table="a")
    svc.record(instance="dev", tool="sn_record", op="update", table="b")
    svc.record(instance="prod", tool="sn_record", op="create", table="a", outcome="failure")

    assert len(svc.query()) == 3
    assert len(svc.query(instance="dev")) == 2
    assert len(svc.query(op="create")) == 2
    assert len(svc.query(table="a")) == 2
    assert len(svc.query(outcome="failure")) == 1
    assert len(svc.query(instance="prod", op="create")) == 1


def test_file_backed_cross_instance_visibility(tmp_path):
    # A write recorded by one service instance is visible to a SECOND instance on
    # the same path — this is the cross-process (MCP-writes / routes-reads) case.
    p = tmp_path / "audit.jsonl"
    writer = AuditService(path=str(p))
    writer.record(instance="PDI", tool="sn_record", op="create", table="incident",
                  sys_id="abc")
    reader = AuditService(path=str(p))
    rows = reader.query()
    assert len(rows) == 1 and rows[0]["table"] == "incident"
    assert reader.query(op="update") == []


def test_file_backed_tolerates_malformed_trailing_line(tmp_path):
    p = tmp_path / "audit.jsonl"
    svc = AuditService(path=str(p))
    svc.record(instance="PDI", tool="sn_record", op="create", table="incident")
    with open(p, "a", encoding="utf-8") as fh:
        fh.write("{ this is a torn append\n")
    assert len(svc.query()) == 1  # malformed line skipped, good row kept


def test_file_backed_persists_across_new_instance(tmp_path):
    p = tmp_path / "audit.jsonl"
    AuditService(path=str(p)).record(instance="PDI", tool="sn_record", op="update",
                                     table="incident")
    # a brand-new service (simulating a gateway restart) still sees it
    assert len(AuditService(path=str(p)).query()) == 1


def test_payload_captured_and_queryable(tmp_path):
    p = tmp_path / "audit.jsonl"
    svc = AuditService(path=str(p))
    svc.record(instance="PDI", tool="sn_record", op="create", table="incident",
               sys_id="x1", request={"short_description": "help"},
               response={"sys_id": "x1", "number": "INC001"})
    row = AuditService(path=str(p)).query()[0]
    assert row["request"]["short_description"] == "help"
    assert row["response"]["number"] == "INC001"


def test_payload_redacted_on_disk(tmp_path):
    p = tmp_path / "audit.jsonl"
    svc = AuditService(path=str(p), redact_fields=["ssn"])
    svc.record(instance="PDI", tool="sn_record", op="create", table="incident",
               request={"client_secret": "sk_live", "ssn": "123", "ok": "keep"},
               response={})
    raw = p.read_text()
    assert "sk_live" not in raw and "123" not in raw  # secrets never hit disk
    assert "redacted" in raw and "keep" in raw
    row = AuditService(path=str(p)).query()[0]
    assert row["request"]["client_secret"] == "***redacted***"
    assert row["request"]["ssn"] == "***redacted***"
    assert row["request"]["ok"] == "keep"


def test_no_payload_record_defaults_empty(tmp_path):
    p = tmp_path / "audit.jsonl"
    svc = AuditService(path=str(p))
    svc.record(instance="PDI", tool="sn_record", op="delete", table="incident", sys_id="x2")
    row = AuditService(path=str(p)).query()[0]
    assert row["request"] == {} and row["response"] == {}
