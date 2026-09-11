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
    row = AuditService(path=str(p)).query()[0]
    # secrets must never hit disk — check the parsed request values, and that the
    # raw secret STRINGS are absent (avoid bare-substring checks that can match a
    # timestamp, e.g. '123' inside 1789123422.28).
    assert "sk_live" not in raw
    assert row["request"]["client_secret"] == "***redacted***"
    assert row["request"]["ssn"] == "***redacted***"
    assert row["request"]["ok"] == "keep"
    assert "redacted" in raw and "keep" in raw


def test_no_payload_record_defaults_empty(tmp_path):
    p = tmp_path / "audit.jsonl"
    svc = AuditService(path=str(p))
    svc.record(instance="PDI", tool="sn_record", op="delete", table="incident", sys_id="x2")
    row = AuditService(path=str(p)).query()[0]
    assert row["request"] == {} and row["response"] == {}


def _fixed_clock(t):
    return lambda: t


def test_prune_removes_old_keeps_recent(tmp_path):
    import json
    p = tmp_path / "audit.jsonl"
    now = 1_000_000.0
    svc = AuditService(path=str(p), clock=_fixed_clock(now))
    svc.record(instance="PDI", tool="sn_record", op="create", table="recent", sys_id="1")
    # hand-write an entry 100 days old
    with open(p, "a", encoding="utf-8") as fh:
        fh.write(json.dumps({"instance": "PDI", "tool": "sn_record", "op": "create",
                             "table": "ancient", "sys_id": "2",
                             "timestamp": now - 100 * 86400}) + "\n")
    pr = AuditService(path=str(p), clock=_fixed_clock(now))
    removed = pr.prune(90)
    rows = AuditService(path=str(p)).query()
    assert removed == 1
    assert len(rows) == 1 and rows[0]["table"] == "recent"


def test_prune_noop_when_disabled_or_missing(tmp_path):
    p = tmp_path / "audit.jsonl"
    svc = AuditService(path=str(p))
    svc.record(instance="PDI", tool="sn_record", op="create", table="x", sys_id="1")
    assert svc.prune(0) == 0        # disabled
    assert svc.prune(-5) == 0       # disabled
    assert len(AuditService(path=str(p)).query()) == 1  # nothing removed
    # missing file
    assert AuditService(path=str(tmp_path / "nope.jsonl")).prune(90) == 0


def test_prune_leaves_valid_jsonl_no_tmp(tmp_path):
    import json, os
    p = tmp_path / "audit.jsonl"
    now = 1_000_000.0
    svc = AuditService(path=str(p), clock=_fixed_clock(now))
    with open(p, "w", encoding="utf-8") as fh:
        for i in range(3):
            fh.write(json.dumps({"instance": "PDI", "op": "create", "table": f"t{i}",
                                 "timestamp": now - 200 * 86400}) + "\n")
        fh.write(json.dumps({"instance": "PDI", "op": "create", "table": "keep",
                             "timestamp": now}) + "\n")
    AuditService(path=str(p), clock=_fixed_clock(now)).prune(90)
    rows = AuditService(path=str(p)).query()
    assert len(rows) == 1 and rows[0]["table"] == "keep"
    assert not os.path.exists(str(p) + ".tmp")
