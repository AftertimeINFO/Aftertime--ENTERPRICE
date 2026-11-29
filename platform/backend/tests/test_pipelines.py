from pathlib import Path
from types import SimpleNamespace

import pytest

from app.services import pipelines as p

SOURCE = (Path(__file__).parent / "fixtures-gitlab-ci.yml").read_text(encoding="utf-8")


def test_rules_like_gitlab():
    v = {"CI_PIPELINE_SOURCE": "merge_request_event", "CI_MERGE_REQUEST_TARGET_BRANCH_NAME": "DEV", "CI_MERGE_REQUEST_LABELS": "a,skip-e2e"}
    assert p.evaluate('$CI_PIPELINE_SOURCE == "merge_request_event" && $CI_MERGE_REQUEST_TARGET_BRANCH_NAME == "DEV"', v)
    assert p.evaluate("$CI_MERGE_REQUEST_LABELS =~ /(^|,)(skip-e2e|hotfix-test)(,|$)/", v)
    assert not p.evaluate("$CI_MERGE_REQUEST_LABELS !~ /(^|,)(skip-e2e)(,|$)/", v)
    assert p.evaluate('$NOPE !~ /x/', v) and not p.evaluate('$NOPE =~ /x/', v)
    assert p.evaluate('($CI_PIPELINE_SOURCE == "web" || $CI_PIPELINE_SOURCE == "merge_request_event") && $CI_MERGE_REQUEST_TARGET_BRANCH_NAME', v)
    assert p.evaluate("$CI_MERGE_REQUEST_TARGET_BRANCH_NAME =~ /^dev$/i", v)
    with pytest.raises(p.PipelineError):
        p.evaluate('$A == ', v)


def test_parse_real_file_with_local_part():
    d = p.parse(SOURCE)
    assert d["stages"] == ["check", "e2e", "deploy"]
    assert [job["name"] for job in d["jobs"]][:3] == ["main-from-dev", "version-check", "auto-merge"]
    assert d["gitlab"] == "https://gitlab.bukovel.dev" and d["project"] == "ski_hire/test/core"
    assert {event["id"] for event in d["events"]} >= {"mr-dev", "push-dev", "push-main", "manual-dev"}
    assert next(job for job in d["jobs"] if job["name"] == "e2e-full")["timeout_s"] == 5 * 3600


def plan_of(event: str) -> dict[str, dict]:
    d = p.parse(SOURCE)
    variables = next(item for item in d["events"] if item["id"] == event)["variables"]
    return {job["name"]: job for job in p.plan(d, variables)}


def test_mr_to_dev_runs_checks_and_e2e_locally():
    jobs = plan_of("mr-dev")
    assert set(jobs) == {"version-check", "auto-merge", "e2e-full"}
    assert jobs["version-check"]["mode"] == "local" and "check-version-local" in jobs["version-check"]["script"][0]
    assert jobs["auto-merge"]["mode"] == "skip"
    assert jobs["e2e-full"]["mode"] == "script" and jobs["e2e-full"]["when"] == "manual"


def test_labels_and_branches():
    assert set(plan_of("mr-dev-skip-e2e")) == {"version-check", "auto-merge", "e2e-skip"}
    assert set(plan_of("mr-main")) == {"main-from-dev"}
    deploy = plan_of("push-dev")["deploy-test"]
    assert deploy["mode"] == "local" and deploy["when"] == "manual" and "release-from-dev" in deploy["script"][0]
    assert plan_of("push-main")["deploy-server"]["mode"] == "gitlab"
    assert set(plan_of("manual-dev")) == {"deploy-test", "check-access"}


def job(name, stage_index, status, position=0):
    return SimpleNamespace(name=name, stage_index=stage_index, status=status, position=position, reason="")


def test_order_and_settle():
    jobs = [job("a", 0, "pending", 0), job("b", 0, "manual", 1), job("c", 1, "pending", 2)]
    assert p.next_job(jobs).name == "a"
    jobs[0].status = "running"
    assert p.next_job(jobs) is None and p.settle(jobs) == "running"
    jobs[0].status = "success"
    assert p.next_job(jobs).name == "c"  # a manual job does not hold the next stage
    jobs[0].status = "failed"
    assert p.next_job(jobs) is None
    assert p.settle(jobs) == "failed" and jobs[2].status == "skipped"
    assert p.settle([job("x", 0, "manual")]) == "manual"
    assert p.settle([job("x", 0, "success"), job("y", 1, "manual")]) == "success"
