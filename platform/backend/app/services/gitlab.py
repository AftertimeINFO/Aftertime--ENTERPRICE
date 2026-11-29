"""GitLab seen from Aftertime: is it up, what pipelines it ran, and the results of local runs given back to it.

Reading needs a token with ``read_api`` (secret ``GITLAB_READ_TOKEN``); giving a local result back as a commit status
needs ``api`` (secret ``GITLAB_STATUS_TOKEN``).  Both are entered by a person in «Контури → Секрети».
"""

from __future__ import annotations

import time
import urllib.parse
from datetime import datetime
from typing import Any

import httpx

TIMEOUT = 10.0
STATE = {"success": "success", "failed": "failed", "canceled": "canceled", "skipped": "skipped", "running": "running",
         "pending": "pending", "manual": "manual", "created": "created"}


def check(base_url: str, token: str | None = None) -> dict[str, Any]:
    """Up when GitLab answers its API at all (401 without a token counts: the server is there); down otherwise."""
    started = time.monotonic()
    try:
        response = httpx.get(f"{base_url}/api/v4/version", headers={"PRIVATE-TOKEN": token} if token else {}, timeout=TIMEOUT)
    except httpx.HTTPError as error:
        return {"status": "down", "ms": int((time.monotonic() - started) * 1000), "detail": f"{type(error).__name__}: {error}"[:500]}
    ms = int((time.monotonic() - started) * 1000)
    if response.status_code >= 500:
        return {"status": "down", "ms": ms, "detail": f"HTTP {response.status_code}"}
    detail = f"HTTP {response.status_code}"
    if response.status_code == 200:
        try:
            detail += f", GitLab {response.json().get('version')}"
        except ValueError:
            pass
    return {"status": "up", "ms": ms, "detail": detail}


def _project(path: str) -> str:
    return urllib.parse.quote(path, safe="")


def _when(value: str | None) -> datetime | None:
    return datetime.fromisoformat(value.replace("Z", "+00:00")) if value else None


def pipelines(base_url: str, project: str, token: str, limit: int = 20) -> list[dict[str, Any]]:
    """The latest pipelines of the project with their jobs."""
    headers = {"PRIVATE-TOKEN": token}
    api = f"{base_url}/api/v4/projects/{_project(project)}"
    with httpx.Client(timeout=30, headers=headers) as client:
        response = client.get(f"{api}/pipelines", params={"per_page": limit, "order_by": "id", "sort": "desc"})
        response.raise_for_status()
        result = []
        for pipeline in response.json():
            jobs = client.get(f"{api}/pipelines/{pipeline['id']}/jobs", params={"per_page": 100, "include_retried": "false"})
            jobs.raise_for_status()
            result.append({
                "id": pipeline["id"], "status": STATE.get(pipeline.get("status"), pipeline.get("status")), "ref": pipeline.get("ref") or "",
                "sha": pipeline.get("sha") or "", "source": pipeline.get("source") or "", "web_url": pipeline.get("web_url") or "",
                "created_at": _when(pipeline.get("created_at")), "updated_at": _when(pipeline.get("updated_at")),
                "jobs": [{
                    "id": job["id"], "name": job.get("name"), "stage": job.get("stage") or "", "status": STATE.get(job.get("status"), job.get("status")),
                    "web_url": job.get("web_url") or "", "started_at": _when(job.get("started_at")), "finished_at": _when(job.get("finished_at")),
                } for job in jobs.json()],
            })
        return result


def push_status(base_url: str, project: str, token: str, sha: str, name: str, state: str, description: str, target_url: str = "") -> dict[str, Any]:
    """A commit status in GitLab for a job of a local run (pending, running, success, failed, canceled)."""
    gitlab_state = {"success": "success", "failed": "failed", "canceled": "canceled", "running": "running",
                    "pending": "pending", "skipped": "canceled", "manual": "pending", "created": "pending"}.get(state, "pending")
    body = {"state": gitlab_state, "name": name[:255], "description": description[:255]}
    if target_url:
        body["target_url"] = target_url
    response = httpx.post(f"{base_url}/api/v4/projects/{_project(project)}/statuses/{sha}", headers={"PRIVATE-TOKEN": token},
                          json=body, timeout=30)
    if response.status_code >= 400:
        raise RuntimeError(f"HTTP {response.status_code}: {response.text[:300]}")
    return response.json()
