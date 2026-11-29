"""Local CI/CD pipelines: the bridge sends the .gitlab-ci.yml of the stand to Aftertime and runs the jobs it is given.

GitLab may be down; the same jobs then run here, on the machine the GitLab Runner uses, with the scripts of the stand.
Aftertime decides which jobs a run has and how each runs (its own script, a local one, skipped); the bridge only runs
the PowerShell it receives, streams the output back and stops a job that was canceled or ran past its timeout.
"""

from __future__ import annotations

import hashlib
import os
import subprocess
import threading
import time
from pathlib import Path
from typing import Any, Callable

LOG_EVERY = 2.0
PUBLISH_EVERY = 30.0


def git_info(folder: Path) -> dict[str, Any]:
    def git(*args: str) -> str:
        try:
            return subprocess.run(["git", "-C", str(folder), *args], capture_output=True, text=True, timeout=20,
                                  encoding="utf-8", errors="replace").stdout.strip()
        except (OSError, subprocess.SubprocessError):
            return ""
    return {"head": git("rev-parse", "HEAD"), "branch": git("rev-parse", "--abbrev-ref", "HEAD"),
            "subject": git("log", "-1", "--format=%s"), "dirty": bool(git("status", "--porcelain", "--untracked-files=no"))}


def script_text(lines: list[str]) -> str:
    """A job as one PowerShell file: UTF-8 output, every line of ``script`` in turn, a failed line ends the job."""
    body = ["$ErrorActionPreference = 'Continue'", "[Console]::OutputEncoding = [Text.Encoding]::UTF8", "$OutputEncoding = [Text.Encoding]::UTF8"]
    for line in lines:
        body += [line, "if (-not $?) { if ($LASTEXITCODE) { exit $LASTEXITCODE } else { exit 1 } }"]
    body.append("exit 0")
    return "\n".join(body) + "\n"


def kill_tree(pid: int) -> None:
    subprocess.run(["taskkill", "/T", "/F", "/PID", str(pid)], capture_output=True)


class PipelineWorker:
    def __init__(self, aftertime: Any, file: Path, work_dir: Path, echo: Callable[[dict], None],
                 shell: list[str] | None = None, extra_env: dict[str, str] | None = None) -> None:
        self.aftertime = aftertime
        self.file = file
        self.work_dir = work_dir
        self.echo = echo
        self.shell = shell or ["pwsh", "-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-File"]
        self.extra_env = extra_env or {}
        self._sent: tuple[str, str] | None = None
        self._last_publish = 0.0

    # ------------------------------------------------------------ definition

    def publish(self, force: bool = False) -> bool:
        if not self.file.exists():
            return False
        text = self.file.read_text(encoding="utf-8")
        info = git_info(self.file.parent)
        key = (hashlib.sha256(text.encode("utf-8")).hexdigest(), info.get("head", ""))
        if not force and key == self._sent and time.monotonic() - self._last_publish < 600:
            return False
        answer = self.aftertime._call("PUT", "/lab/pipelines/definition", {"source": text, "path": str(self.file), "git": info})
        self._sent, self._last_publish = key, time.monotonic()
        if answer and answer.get("new"):
            self.echo({"type": "pipeline-definition", "id": answer.get("id"), "problem": answer.get("problem")})
        return True

    # ------------------------------------------------------------ jobs

    def run_job(self, job: dict[str, Any]) -> int:
        folder = self.work_dir / job["run_id"][:8] / job["name"]
        folder.mkdir(parents=True, exist_ok=True)
        script = folder / "job.ps1"
        script.write_text(script_text(job.get("script") or []), encoding="utf-8-sig")
        env = {**os.environ, **self.extra_env, **{key: str(value) for key, value in (job.get("variables") or {}).items()}}
        env["AFTERTIME_API"] = getattr(self.aftertime, "url", env.get("AFTERTIME_API", ""))
        self.echo({"type": "pipeline-job", "job": job["name"], "run": job["run_id"], "mode": job.get("mode")})
        header = f"$ {job['name']} ({job.get('mode')}) у {folder}\n"
        process = subprocess.Popen([*self.shell, str(script)], cwd=folder, env=env, stdout=subprocess.PIPE, stderr=subprocess.STDOUT)
        chunks: list[bytes] = []
        lock = threading.Lock()

        def read() -> None:
            for line in iter(process.stdout.readline, b""):
                with lock:
                    chunks.append(line)

        reader = threading.Thread(target=read, daemon=True)
        reader.start()
        started = time.monotonic()
        pending = header
        canceled = False
        while True:
            done = process.poll() is not None
            with lock:
                text, chunks[:] = b"".join(chunks).decode("utf-8", errors="replace"), []
            pending += text
            if pending:
                try:
                    canceled = bool((self.aftertime._call("POST", f"/lab/pipelines/agent/jobs/{job['job_id']}/log", {"text": pending}) or {}).get("canceled"))
                    pending = ""
                except OSError as exc:
                    self.echo({"type": "error", "message": f"журнал job не передано: {exc}"})
            if canceled and not done:
                kill_tree(process.pid)
                process.wait()
                self.echo({"type": "pipeline-job-canceled", "job": job["name"]})
                return -1
            if not done and time.monotonic() - started > int(job.get("timeout_s") or 3600):
                kill_tree(process.pid)
                process.wait()
                reader.join(5)
                self._finish(job, f"\nJob перевищив тайм-аут {job.get('timeout_s')} с і зупинений\n", 124)
                return 124
            if done:
                reader.join(10)
                with lock:
                    rest = b"".join(chunks).decode("utf-8", errors="replace")
                code = process.returncode
                self._finish(job, rest + f"\nJob завершено з кодом {code}\n", code)
                return code
            time.sleep(LOG_EVERY)

    def _finish(self, job: dict[str, Any], text: str, code: int) -> None:
        for attempt in range(5):
            try:
                self.aftertime._call("POST", f"/lab/pipelines/agent/jobs/{job['job_id']}/log", {"text": text, "exit_code": code})
                return
            except OSError as exc:
                self.echo({"type": "error", "message": f"результат job не передано (спроба {attempt + 1}): {exc}"})
                time.sleep(5)

    def step(self) -> bool:
        """Publish the definition when it changed and run one job if Aftertime has one; True when a job ran."""
        try:
            if time.monotonic() - self._last_publish > PUBLISH_EVERY or self._sent is None:
                self.publish()
            job = self.aftertime._call("POST", "/lab/pipelines/agent/claim", {})
        except OSError as exc:
            self.echo({"type": "error", "message": f"пайплайни: Aftertime недоступний: {exc}"})
            return False
        if not job:
            return False
        self.run_job(job)
        return True

    def serve(self, poll: float = 5.0) -> None:
        while True:
            try:
                ran = self.step()
            except Exception as exc:  # a job that broke the worker must not stop the bridge
                self.echo({"type": "error", "message": f"пайплайни: {type(exc).__name__}: {exc}"})
                ran = False
            if not ran:
                time.sleep(poll)
