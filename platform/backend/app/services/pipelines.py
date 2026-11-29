"""CI/CD pipelines of the stand: the .gitlab-ci.yml GitLab runs, read as it is, and its local twin.

The same file describes both.  GitLab ignores hidden keys (those starting with a dot), so the local part lives in
``.aftertime-local`` next to the jobs::

    .aftertime-local:
      gitlab: https://gitlab.example          # whose health is watched and whose pipelines are read
      project: group/project                  # the project the pipelines run in
      events:                                 # what starts a pipeline in GitLab, to start the same one locally
        mr-dev: {title: "MR у DEV", variables: {CI_PIPELINE_SOURCE: merge_request_event, CI_MERGE_REQUEST_TARGET_BRANCH_NAME: DEV}}
      jobs:
        auto-merge: {skip: "автозлиття MR - функція GitLab"}
        deploy-test: {manual: true, script: ['& "$env:DEV_ROOT\\Tools\\release-from-dev.ps1"'], title: "реліз з бази DEV"}
        deploy-server: {gitlab: true}         # needs GitLab, no local way: skipped locally

Locally a job runs its own ``script`` unless the local part gives another one (``script``), skips it (``skip``) or says
it needs GitLab (``gitlab: true``).  ``manual: true`` makes a job wait for a click even if GitLab would start it.
Rules (``rules: - if:``) are evaluated the way GitLab does for the subset the file uses: ``$VAR``, ``==``, ``!=``,
``=~ /re/flags``, ``!~``, ``&&``, ``||`` and parentheses; the first rule that matches decides ``when``.
"""

from __future__ import annotations

import hashlib
import re
from typing import Any

import yaml

RESERVED = {"variables", "stages", "default", "include", "workflow", "image", "services", "cache", "before_script",
            "after_script", "pages"}
LOCAL_KEY = ".aftertime-local"
DEFAULT_STAGES = [".pre", "build", "test", "deploy", ".post"]
FINAL = {"success", "failed", "skipped", "canceled"}


class PipelineError(ValueError):
    pass


def digest(text: str) -> str:
    return hashlib.sha256(text.encode("utf-8")).hexdigest()


# ---------------------------------------------------------------- rules


_TOKEN = re.compile(r"""\s*(?:(?P<var>\$[A-Za-z_][A-Za-z0-9_]*)|(?P<str>"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*')|(?P<re>/(?:[^/\\]|\\.)*/[a-z]*)|(?P<op>==|!=|=~|!~|&&|\|\||\(|\))|(?P<null>null))""")


def _tokens(expression: str) -> list[tuple[str, str]]:
    position, result = 0, []
    text = expression.strip()
    while position < len(text):
        match = _TOKEN.match(text, position)
        if not match or match.end() == position:
            raise PipelineError(f"правило не розібрано біля «{text[position:position + 30]}»")
        position = match.end()
        kind = match.lastgroup or ""
        result.append((kind, match.group(kind)))
    return result


def evaluate(expression: str, variables: dict[str, Any]) -> bool:
    """A ``rules: if`` expression of GitLab CI against the variables of a pipeline."""
    tokens = _tokens(expression)
    position = 0

    def peek() -> tuple[str, str] | None:
        return tokens[position] if position < len(tokens) else None

    def take() -> tuple[str, str]:
        nonlocal position
        if position >= len(tokens):
            raise PipelineError(f"правило обірвано: {expression}")
        position += 1
        return tokens[position - 1]

    def value(token: tuple[str, str]) -> Any:
        kind, text = token
        if kind == "var":
            found = variables.get(text[1:])
            return None if found is None else str(found)
        if kind == "str":
            return bytes(text[1:-1], "utf-8").decode("unicode_escape") if "\\" in text else text[1:-1]
        if kind == "null":
            return None
        raise PipelineError(f"очікувалось значення, а не {text}")

    def regex(token: tuple[str, str]) -> re.Pattern[str]:
        kind, text = token
        if kind != "re":
            raise PipelineError(f"після =~ має бути /регулярний вираз/, а не {text}")
        body, flags = text[1:text.rindex("/")], text[text.rindex("/") + 1:]
        return re.compile(body, re.IGNORECASE if "i" in flags else 0)

    def primary() -> bool:
        token = take()
        if token == ("op", "("):
            result = disjunction()
            if take() != ("op", ")"):
                raise PipelineError(f"немає «)» у правилі: {expression}")
            return result
        left = value(token)
        following = peek()
        if following and following[0] == "op" and following[1] in ("==", "!=", "=~", "!~"):
            operator = take()[1]
            if operator in ("==", "!="):
                right = value(take())
                return (left == right) if operator == "==" else (left != right)
            pattern = regex(take())
            found = left is not None and pattern.search(left) is not None
            return found if operator == "=~" else not found
        return left not in (None, "")

    def conjunction() -> bool:
        result = primary()
        while peek() == ("op", "&&"):
            take()
            result = primary() and result
        return result

    def disjunction() -> bool:
        result = conjunction()
        while peek() == ("op", "||"):
            take()
            result = conjunction() or result
        return result

    result = disjunction()
    if position != len(tokens):
        raise PipelineError(f"зайве в правилі: {tokens[position][1]}")
    return result


# ---------------------------------------------------------------- definition


def _script(value: Any) -> list[str]:
    if value is None:
        return []
    return [str(item) for item in value] if isinstance(value, list) else [str(value)]


def _seconds(value: Any) -> int:
    """GitLab timeouts: "5h", "30m", "1h 30m", "90" (minutes in GitLab are written as 90m; a bare number - seconds)."""
    if value is None:
        return 3600
    total = 0
    for amount, unit in re.findall(r"(\d+)\s*([hms]?)", str(value)):
        total += int(amount) * {"h": 3600, "m": 60, "s": 1, "": 1}[unit]
    return total or 3600


def parse(source: str) -> dict[str, Any]:
    """The pipeline as Aftertime shows and runs it: stages, jobs (rules, script, local way), events, GitLab."""
    try:
        data = yaml.safe_load(source) or {}
    except yaml.YAMLError as error:
        raise PipelineError(f"YAML: {error}") from error
    if not isinstance(data, dict):
        raise PipelineError("Файл пайплайна має бути об'єктом YAML")
    local = data.get(LOCAL_KEY) or {}
    stages = [str(item) for item in data.get("stages") or DEFAULT_STAGES]
    global_variables = {str(key): str(value) for key, value in (data.get("variables") or {}).items()}
    jobs = []
    for name, body in data.items():
        if not isinstance(body, dict) or name in RESERVED or str(name).startswith("."):
            continue
        stage = str(body.get("stage") or "test")
        own = (local.get("jobs") or {}).get(name) or {}
        rules = []
        for rule in body.get("rules") or []:
            if isinstance(rule, dict):
                rules.append({"if": rule.get("if"), "when": rule.get("when", "on_success"), "variables": rule.get("variables") or {}})
        needs = [item if isinstance(item, str) else item.get("job") for item in body.get("needs") or []]
        jobs.append({
            "name": name,
            "stage": stage,
            "stage_index": stages.index(stage) if stage in stages else len(stages),
            "rules": rules,
            "when": body.get("when", "on_success"),
            "needs": [item for item in needs if item],
            "script": _script(body.get("script")),
            "after_script": _script(body.get("after_script")),
            "variables": {str(key): str(value) for key, value in (body.get("variables") or {}).items()},
            "timeout_s": _seconds(body.get("timeout")),
            "resource_group": body.get("resource_group"),
            "tags": body.get("tags") or [],
            "local": {
                "skip": own.get("skip"),
                "script": _script(own.get("script")),
                "gitlab": bool(own.get("gitlab")),
                "manual": bool(own.get("manual")),
                "title": own.get("title") or "",
                "variables": {str(key): str(value) for key, value in (own.get("variables") or {}).items()},
            },
            "description": own.get("description") or "",
        })
    events = []
    for key, event in (local.get("events") or {}).items():
        if isinstance(event, dict):
            events.append({"id": str(key), "title": event.get("title") or key, "description": event.get("description") or "",
                           "variables": {str(name): str(value) for name, value in (event.get("variables") or {}).items()}})
    return {
        "stages": stages,
        "variables": global_variables,
        "jobs": sorted(jobs, key=lambda job: (job["stage_index"], list(data).index(job["name"]))),
        "events": events,
        "gitlab": str(local.get("gitlab") or "").rstrip("/"),
        "project": str(local.get("project") or ""),
        "local_variables": {str(key): str(value) for key, value in (local.get("variables") or {}).items()},
    }


def decide(job: dict[str, Any], variables: dict[str, Any]) -> tuple[bool, str, str]:
    """Whether a job is in the pipeline for these variables, its ``when`` and which rule said so."""
    scope = {**variables, **job["variables"]}
    if not job["rules"]:
        when = job["when"]
        return when != "never", when, "без правил"
    for index, rule in enumerate(job["rules"]):
        condition = rule.get("if")
        if condition is None or evaluate(str(condition), scope):
            when = rule.get("when") or "on_success"
            return when != "never", when, f"правило {index + 1}" + (f": {condition}" if condition else "")
    return False, "never", "жодне правило не підійшло"


def plan(definition: dict[str, Any], variables: dict[str, Any], gitlab_up: bool = False) -> list[dict[str, Any]]:
    """Jobs of a local run for the variables of an event: how each would run here and why."""
    scope = {**definition["variables"], **definition.get("local_variables", {}), **variables}
    result = []
    for job in definition["jobs"]:
        included, when, why = decide(job, scope)
        if not included:
            continue
        local = job["local"]
        if local["skip"]:
            mode, reason, script = "skip", str(local["skip"]), []
        elif local["script"]:
            mode, reason, script = "local", local["title"] or "локальний скрипт замість кроків GitLab", local["script"]
        elif local["gitlab"]:
            mode, reason, script = "gitlab", "потрібен GitLab: локально не виконується", []
        else:
            mode, reason, script = "script", "той самий скрипт, що в GitLab", job["script"]
        manual = when == "manual" or local["manual"]
        result.append({
            "name": job["name"], "stage": job["stage"], "stage_index": job["stage_index"], "mode": mode,
            "when": "manual" if manual and mode in ("script", "local") else when, "reason": reason, "rule": why,
            "script": script, "variables": {**job["variables"], **local["variables"]}, "timeout_s": job["timeout_s"],
            "gitlab_up": gitlab_up,
        })
    return result


# ---------------------------------------------------------------- order of a run


def next_job(jobs: list[Any]) -> Any | None:
    """The job a local run should start now: stages in order, a failed stage stops the rest (they are skipped)."""
    for stage_index in sorted({job.stage_index for job in jobs}):
        stage = [job for job in jobs if job.stage_index == stage_index]
        waiting = [job for job in stage if job.status == "pending"]
        if any(job.status == "running" for job in stage):
            return None
        if waiting:
            return sorted(waiting, key=lambda job: job.position)[0]
        if any(job.status == "failed" for job in stage):
            return None
    return None


def settle(jobs: list[Any]) -> str:
    """The status of a run from its jobs; jobs after a failed stage become skipped (as GitLab does)."""
    failed_stage = None
    for stage_index in sorted({job.stage_index for job in jobs}):
        stage = [job for job in jobs if job.stage_index == stage_index]
        if failed_stage is not None:
            for job in stage:
                if job.status in ("created", "pending", "manual"):
                    job.status, job.reason = "skipped", (job.reason + "; " if job.reason else "") + "попередній етап упав"
        elif any(job.status == "failed" for job in stage) and not any(job.status in ("pending", "running") for job in stage):
            failed_stage = stage_index
    statuses = {job.status for job in jobs}
    if "running" in statuses or "pending" in statuses:
        return "running"
    if "failed" in statuses:
        return "failed"
    if statuses <= {"canceled", "skipped", "manual"} and "canceled" in statuses:
        return "canceled"
    if "manual" in statuses and not statuses & {"success", "failed"}:
        return "manual"
    return "success"
