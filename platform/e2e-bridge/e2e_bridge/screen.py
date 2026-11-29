"""Screen of the machine under test during a run, sent to Aftertime frame by frame.

``SCREEN_COMMAND`` in ``bridge.env`` is a command that accepts ``-Action start|frame|stop|pack``;
``frame`` writes the latest JPEG to ``BRIDGE_FRAME_OUT``; ``pack`` writes the whole recording — a zip
of JPEG frames named by milliseconds since the recording started — to ``BRIDGE_RECORDING_OUT``.
How the screen is captured (inside a VM session, from a hypervisor, …) is the command's business.
Aftertime packs the recording into a video in the background.

``diag`` (optional, Aftertime 1.8.0) prints to stdout why the capture fails, empty when it does not; the bridge
asks for it when no frame came ``CHECK_AFTER`` seconds after the start and once more when the recording ends,
and puts the answer in the run's log. A command without ``diag`` (it fails) is simply not asked again.
"""

from __future__ import annotations

import os
import subprocess
import tempfile
import threading
import time
from datetime import datetime, timezone
from pathlib import Path
from typing import Callable

Send = Callable[[bytes, str], None]
SendRecording = Callable[[Path, str], None]


def _run(command: str, action: str, env: dict[str, str] | None = None, timeout: float = 60) -> bool:
    try:
        # No pipes: a recorder the command leaves running would hold them open and block the bridge.
        result = subprocess.run(f"{command} -Action {action}", shell=True, stdin=subprocess.DEVNULL,
                                stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
                                timeout=timeout, env={**os.environ, **(env or {})})
        return result.returncode == 0
    except subprocess.SubprocessError:
        return False


def _diagnose(command: str, env: dict[str, str] | None = None, timeout: float = 60) -> str | None:
    """Output of ``-Action diag``; None when the command has no such action or it failed."""
    try:
        # diag leaves nothing running, so its output can be read through a pipe
        result = subprocess.run(f"{command} -Action diag", shell=True, stdin=subprocess.DEVNULL,
                                capture_output=True, timeout=timeout, env={**os.environ, **(env or {})})
    except subprocess.SubprocessError:
        return None
    if result.returncode != 0:
        return None
    for encoding in ("utf-8", "cp1251"):
        try:
            return result.stdout.decode(encoding).strip()
        except UnicodeDecodeError:
            continue
    return result.stdout.decode("utf-8", "replace").strip()


CHECK_AFTER = 15.0


class ScreenRecorder:
    """Start capture, pull a frame every ``every`` seconds, stop on ``close``."""

    def __init__(
        self,
        command: str,
        send: Send,
        every: float = 3,
        runner: Callable[..., bool] = _run,
        send_recording: SendRecording | None = None,
        env: dict[str, str] | None = None,
        report: Callable[[str], None] | None = None,
        diagnose: Callable[..., str | None] = _diagnose,
        check_after: float = CHECK_AFTER,
    ) -> None:
        self.command = command
        # report: a line for the run's log (why the window gives no frames); diagnose: ``-Action diag``
        self.report = report
        self.diagnose = diagnose
        self.check_after = check_after
        self.diagnosed = False
        self.failures = 0
        self.send = send
        # BRIDGE_RECORDING_ID (and BRIDGE_CASE for a test of a suite) go to every action: a command keeps each
        # recording apart, so the next test can start recording while the previous one is still being packed.
        self.env = dict(env or {})
        self.send_recording = send_recording
        self.started_at = ""
        self.every = every
        self.runner = runner
        self.frames = 0
        self.recorded = False
        self._stop = threading.Event()
        self._thread: threading.Thread | None = None
        self._file = Path(tempfile.gettempdir()) / f"aftertime-frame-{os.getpid()}-{id(self)}.jpg"

    def _call(self, action: str, extra: dict[str, str] | None = None, timeout: float = 60) -> bool:
        env = {**self.env, **(extra or {})}
        if not env:
            return self.runner(self.command, action) if timeout == 60 else self.runner(self.command, action, None, timeout=timeout)
        return self.runner(self.command, action, env) if timeout == 60 else self.runner(self.command, action, env, timeout=timeout)

    def start(self) -> None:
        if not self._call("start"):
            return
        # The recording's own clock starts now; frames are offsets from this host time.
        self.started_at = datetime.now(timezone.utc).isoformat()
        self._thread = threading.Thread(target=self._loop, daemon=True)
        self._thread.start()

    def grab(self) -> None:
        captured = datetime.now(timezone.utc).isoformat()
        self._file.unlink(missing_ok=True)
        if self._call("frame", {"BRIDGE_FRAME_OUT": str(self._file)}) and self._file.exists():
            try:
                self.send(self._file.read_bytes(), captured)
                self.frames += 1
            except OSError:
                pass  # Aftertime briefly unavailable: the next frame will do
        else:
            self.failures += 1

    def explain(self, when: str) -> None:
        """Ask the command why there are no frames and put the answer in the run's log."""
        if not self.report:
            return
        env = {**self.env} or None
        try:
            text = self.diagnose(self.command, env)
        except Exception:  # noqa: BLE001 - a diagnosis must never stop a recording
            text = None
        self.diagnosed = True
        if text is None:
            # no diag: a window that has frames only sometimes (the web client in a 1C test) - nothing to say
            return
        if when == "start":
            head = f"кадрів немає через {self.check_after:.0f} с після старту запису"
        else:
            head = f"за запис кадрів {self.frames}, невдалих спроб {self.failures}"
        if text:
            self.report(f"{head}; причина: {text}")
        elif when == "start" or self.frames == 0:
            self.report(f"{head}; причину команда не повідомила")

    def _loop(self) -> None:
        started = time.monotonic()
        while not self._stop.wait(self.every):
            self.grab()
            if not self.diagnosed and self.frames == 0 and time.monotonic() - started >= self.check_after:
                self.explain("start")

    def close(self) -> None:
        """Last frame (the screen as the run ended) and stop capturing."""
        if self._thread is None:
            return
        self._stop.set()
        self._thread.join(timeout=self.every + 60)
        self.grab()
        # the whole recording: gaps (or none at all) are explained once more, now with how long they lasted
        if self.failures or self.frames == 0:
            self.explain("end")
        self._call("stop")
        self._file.unlink(missing_ok=True)
        if self.send_recording:
            archive = self._file.with_suffix(".zip")
            archive.unlink(missing_ok=True)
            started = archive.with_name(archive.name + ".started")
            started.unlink(missing_ok=True)
            if self._call("pack", {"BRIDGE_RECORDING_OUT": str(archive)}, timeout=600) and archive.exists():
                # a command that captured from before ``start`` (the test itself buffers its first frames)
                # says when its recording really began: <archive>.started, an ISO time
                try:
                    began = started.read_text(encoding="utf-8").strip() if started.exists() else ""
                    datetime.fromisoformat(began)
                except ValueError:
                    began = ""
                try:
                    self.send_recording(archive, began or self.started_at)
                    self.recorded = True
                except OSError:
                    pass
                finally:
                    archive.unlink(missing_ok=True)
                    started.unlink(missing_ok=True)
