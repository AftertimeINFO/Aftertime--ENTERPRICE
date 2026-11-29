import shutil
import sys

import pytest

from e2e_bridge import pipelines as p

pytestmark = pytest.mark.skipif(sys.platform != "win32" or not shutil.which("pwsh"), reason="jobs run with pwsh on Windows")


class FakeAftertime:
    url = "http://aftertime.test/api/v1"

    def __init__(self, cancel_after: int | None = None):
        self.calls = []
        self.cancel_after = cancel_after

    def _call(self, method, path, body=None):
        self.calls.append((method, path, body))
        if path.endswith("/log"):
            logs = [call for call in self.calls if call[1].endswith("/log")]
            return {"canceled": self.cancel_after is not None and len(logs) >= self.cancel_after}
        if path == "/lab/pipelines/definition":
            return {"id": "x", "new": True}
        return None

    def log(self):
        return "".join(call[2].get("text", "") for call in self.calls if call[1].endswith("/log"))

    def exit_code(self):
        return next((call[2]["exit_code"] for call in self.calls if call[1].endswith("/log") and "exit_code" in call[2]), None)


def job(script, **extra):
    return {"run_id": "run12345abc", "job_id": "j1", "name": "demo", "mode": "script", "script": script,
            "variables": {"GREETING": "Привіт"}, "timeout_s": 60, **extra}


def test_job_output_variables_and_exit_code(tmp_path):
    fake = FakeAftertime()
    worker = p.PipelineWorker(fake, tmp_path / ".gitlab-ci.yml", tmp_path, lambda event: None, extra_env={"DEV_ROOT": "D:\\X"})
    assert worker.run_job(job(["Write-Output \"$env:GREETING з $env:DEV_ROOT, API $env:AFTERTIME_API\""])) == 0
    assert "Привіт з D:\\X, API http://aftertime.test/api/v1" in fake.log()
    assert fake.exit_code() == 0


def test_failed_line_stops_the_job(tmp_path):
    fake = FakeAftertime()
    worker = p.PipelineWorker(fake, tmp_path / "x.yml", tmp_path, lambda event: None)
    assert worker.run_job(job(["Write-Output one", "exit 7", "Write-Output never"])) == 7
    assert "one" in fake.log() and "never" not in fake.log() and fake.exit_code() == 7


def test_canceled_job_is_killed(tmp_path):
    fake = FakeAftertime(cancel_after=1)
    worker = p.PipelineWorker(fake, tmp_path / "x.yml", tmp_path, lambda event: None)
    assert worker.run_job(job(["Write-Output start", "Start-Sleep 60", "Write-Output late"])) == -1
    assert fake.exit_code() is None


def test_definition_sent_once_while_unchanged(tmp_path):
    file = tmp_path / ".gitlab-ci.yml"
    file.write_text("stages: [check]\n", encoding="utf-8")
    fake = FakeAftertime()
    worker = p.PipelineWorker(fake, file, tmp_path, lambda event: None)
    assert worker.publish() and not worker.publish()
    file.write_text("stages: [check, e2e]\n", encoding="utf-8")
    assert worker.publish()
