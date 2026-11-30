"""Pictures of a person's message to the agent (1.31.0): pasted from the clipboard, dropped or attached.

The browser sends them in the message as base64 (``data:`` URL or ``{name, media_type, data}``); Aftertime keeps
the files next to the reports (``<REPORTS_DIR>/agent-images/<session>/<id>.<ext>``), the ``user`` event of the turn
carries only their description, and the runner gets them with the turn as image blocks of the prompt of Claude Code.
"""

from __future__ import annotations

import base64
import binascii
import re
import uuid
from pathlib import Path
from typing import Any

from fastapi import HTTPException

from app.services.reports import reports_dir

#: what the Messages API accepts as an image block
TYPES = {"image/png": "png", "image/jpeg": "jpg", "image/gif": "gif", "image/webp": "webp"}
#: the limit of one image of the API is 5 MB (decoded); the browser shrinks bigger screenshots before sending
MAX_BYTES = 5 * 1024 * 1024
MAX_COUNT = 10
DATA_URL = re.compile(r"^data:(?P<type>[\w.+/-]+);base64,(?P<data>.*)$", re.S)
ID = re.compile(r"^[0-9a-f]{32}$")
SESSION = re.compile(r"^[\w-]{1,40}$")
SIGNATURES = {"image/png": (b"\x89PNG\r\n\x1a\n",), "image/jpeg": (b"\xff\xd8\xff",),
              "image/gif": (b"GIF87a", b"GIF89a"), "image/webp": (b"RIFF",)}


def folder(session_id: str) -> Path:
    if not SESSION.match(session_id or ""):
        raise HTTPException(422, "Неправильний ідентифікатор сесії")
    return reports_dir() / "agent-images" / session_id


def _decode(item: Any, index: int) -> tuple[str, str, bytes]:
    """(media type, name, bytes) of one picture of the request; 422 with the reason otherwise."""
    if isinstance(item, str):
        item = {"data": item}
    if not isinstance(item, dict):
        raise HTTPException(422, f"Картинка {index}: очікується data:-адреса або {{name, media_type, data}}")
    data = str(item.get("data") or "")
    media = str(item.get("media_type") or "")
    found = DATA_URL.match(data)
    if found:
        media, data = media or found["type"], found["data"]
    media = media.lower()
    if media not in TYPES:
        raise HTTPException(422, f"Картинка {index}: тип {media or 'невідомий'} не підтримується (PNG, JPEG, GIF, WebP)")
    try:
        raw = base64.b64decode(data, validate=True)
    except (binascii.Error, ValueError):
        raise HTTPException(422, f"Картинка {index}: дані не base64") from None
    if not raw:
        raise HTTPException(422, f"Картинка {index}: порожня")
    if len(raw) > MAX_BYTES:
        raise HTTPException(422, f"Картинка {index}: {len(raw) // 1024} КБ - більше за 5 МБ, які приймає Claude")
    if not raw.startswith(SIGNATURES[media]) or (media == "image/webp" and raw[8:12] != b"WEBP"):
        raise HTTPException(422, f"Картинка {index}: вміст не відповідає типу {media}")
    name = re.sub(r"[^\w.() -]+", "_", str(item.get("name") or ""))[:120].strip() or f"image-{index}.{TYPES[media]}"
    return media, name, raw


def check(items: Any) -> list[tuple[str, str, bytes]]:
    """The pictures of a request decoded and checked (422 with the reason); called before anything is created."""
    if not items:
        return []
    if not isinstance(items, list):
        raise HTTPException(422, "images: очікується список картинок")
    if len(items) > MAX_COUNT:
        raise HTTPException(422, f"Не більше {MAX_COUNT} картинок в одному повідомленні")
    return [_decode(item, index) for index, item in enumerate(items, 1)]


def store(session_id: str, items: Any) -> list[dict[str, Any]]:
    """Checks and saves the pictures of a message; their descriptions for the ``user`` event."""
    decoded = check(items)  # all checked before any is written
    if not decoded:
        return []
    target = folder(session_id)
    target.mkdir(parents=True, exist_ok=True)
    saved = []
    for media, name, raw in decoded:
        image_id = uuid.uuid4().hex
        (target / f"{image_id}.{TYPES[media]}").write_bytes(raw)
        saved.append({"id": image_id, "name": name, "media_type": media, "size": len(raw)})
    return saved


def path(session_id: str, image_id: str) -> Path | None:
    if not ID.match(image_id or ""):
        return None
    for ext in TYPES.values():
        candidate = folder(session_id) / f"{image_id}.{ext}"
        if candidate.is_file():
            return candidate
    return None


def for_runner(session_id: str, described: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """The pictures of a turn as the runner sends them to Claude Code (base64); a missing file is skipped."""
    out = []
    for item in described or []:
        found = path(session_id, str(item.get("id") or ""))
        if found is None:
            continue
        out.append({"id": item["id"], "name": item.get("name") or found.name, "media_type": item.get("media_type"),
                    "data": base64.b64encode(found.read_bytes()).decode("ascii")})
    return out


def media_of(found: Path) -> str:
    ext = found.suffix.lstrip(".").lower()
    return next((media for media, known in TYPES.items() if known == ext), "application/octet-stream")
