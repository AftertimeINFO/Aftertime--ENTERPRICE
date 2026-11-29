"""Plugin «Документація» (vault 0.1.0, Aftertime 1.11.0): a folder of markdown read as an Obsidian vault.

Read-only: notes are listed, rendered by the frontend, linked (``[[wikilinks]]``, ``![[embeds]]``, relative markdown
links), and searched. Link resolution follows Obsidian: a path relative to the vault, else the note whose name matches
(the shortest path wins). The index is rebuilt when a file under the vault changes (modification times).
"""

from __future__ import annotations

import mimetypes
import os
import re
import threading
from dataclasses import dataclass, field
from pathlib import Path, PurePosixPath
from typing import Any
from urllib.parse import unquote

import yaml
from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import FileResponse
from sqlalchemy.orm import Session

from app.db import get_db

NOTE_EXT = ".md"
ATTACHMENT_EXT = {".png", ".jpg", ".jpeg", ".gif", ".svg", ".webp", ".pdf", ".bmp"}
WIKILINK = re.compile(r"(!?)\[\[([^\[\]|#^]*)(#[^\[\]|]*)?(?:\|([^\[\]]*))?\]\]")
MDLINK = re.compile(r"(!?)\[([^\]]*)\]\(([^)\s]+)(?:\s+\"[^\"]*\")?\)")
TAG = re.compile(r"(?:^|\s)#([\w/-]*[^\W\d_][\w/-]*)", re.UNICODE)
HEADING = re.compile(r"^#\s+(.+?)\s*#*\s*$", re.M)
FENCE = re.compile(r"^(```|~~~).*?^\1", re.M | re.S)


@dataclass
class Note:
    path: str                      # relative, with forward slashes, e.g. "Projects/Diia/v2/ARCHITECTURE.md"
    title: str
    size: int
    mtime: float
    frontmatter: dict[str, Any] = field(default_factory=dict)
    tags: list[str] = field(default_factory=list)
    links: list[dict[str, Any]] = field(default_factory=list)   # {target, kind: note|attachment|missing|external, embed, text}


def split_frontmatter(text: str) -> tuple[dict[str, Any], str]:
    if not text.startswith("---"):
        return {}, text
    end = text.find("\n---", 3)
    if end < 0:
        return {}, text
    try:
        data = yaml.safe_load(text[3:end]) or {}
    except yaml.YAMLError:
        data = {}
    body = text[end + 4:].lstrip("\r\n")
    return (data if isinstance(data, dict) else {}), body


class Vault:
    """Index of one vault folder: notes, attachments and their links."""

    def __init__(self, root: Path, exclude: set[str], max_bytes: int):
        self.root, self.exclude, self.max_bytes = root, exclude, max_bytes
        self.notes: dict[str, Note] = {}
        self.attachments: dict[str, int] = {}
        self.by_name: dict[str, list[str]] = {}       # lowercase name without extension -> paths (notes and attachments)
        self.signature: tuple[int, float] = (0, 0.0)

    # ------------------------------------------------------------------ scanning
    def _walk(self) -> list[tuple[str, os.stat_result]]:
        found = []
        for folder, dirs, files in os.walk(self.root):
            dirs[:] = sorted(name for name in dirs if name not in self.exclude)
            for name in files:
                full = Path(folder) / name
                if full.suffix.lower() in ATTACHMENT_EXT | {NOTE_EXT}:
                    found.append((full.relative_to(self.root).as_posix(), full.stat()))
        return found

    def refresh(self) -> None:
        if not self.root.is_dir():
            raise HTTPException(409, f"Теку vault «{self.root}» не знайдено: змонтуйте її (AFTERTIME_VAULT_DIR) або змініть налаштування")
        files = self._walk()
        signature = (len(files), max((stat.st_mtime for _, stat in files), default=0.0))
        if signature == self.signature:
            return
        notes: dict[str, Note] = {}
        attachments: dict[str, int] = {}
        by_name: dict[str, list[str]] = {}
        for rel, stat in files:
            stem = PurePosixPath(rel)
            if stem.suffix.lower() == NOTE_EXT:
                notes[rel] = Note(rel, stem.stem, stat.st_size, stat.st_mtime)
                by_name.setdefault(stem.stem.lower(), []).append(rel)
            else:
                attachments[rel] = stat.st_size
                by_name.setdefault(stem.name.lower(), []).append(rel)
        self.notes, self.attachments, self.by_name = notes, attachments, by_name
        for note in notes.values():
            self._parse(note)
        self.signature = signature

    def _parse(self, note: Note) -> None:
        if note.size > self.max_bytes:
            return
        text = (self.root / note.path).read_text(encoding="utf-8", errors="replace")
        meta, body = split_frontmatter(text)
        note.frontmatter = meta
        heading = HEADING.search(body)
        note.title = str(meta.get("title") or (heading.group(1) if heading else note.title)).strip()
        plain = FENCE.sub("", body)
        tags = {tag.lower() for tag in TAG.findall(plain)}
        raw_tags = meta.get("tags") or []
        for tag in [raw_tags] if isinstance(raw_tags, str) else raw_tags:
            tags.add(str(tag).lstrip("#").lower())
        note.tags = sorted(tags)
        links = []
        for match in WIKILINK.finditer(plain):
            target = match.group(2).strip()
            links.append({**self.resolve(target, note.path), "embed": bool(match.group(1)),
                          "raw": match.group(0), "heading": (match.group(3) or "")[1:], "text": match.group(4) or ""})
        for match in MDLINK.finditer(plain):
            href = match.group(3)
            if re.match(r"^[a-z][a-z0-9+.-]*:", href, re.I):
                links.append({"target": href, "kind": "external", "embed": bool(match.group(1)), "raw": match.group(0), "text": match.group(2)})
                continue
            target = unquote(href.split("#", 1)[0])
            if not target:
                continue
            links.append({**self.resolve(target, note.path, relative=True), "embed": bool(match.group(1)),
                          "raw": match.group(0), "heading": href.split("#", 1)[1] if "#" in href else "", "text": match.group(2)})
        note.links = links

    # ------------------------------------------------------------------ links
    def resolve(self, target: str, source: str, relative: bool = False) -> dict[str, Any]:
        """Where a link of ``source`` points: an existing note or attachment, or a missing note."""
        target = target.strip().replace("\\", "/")
        if not target:
            return {"target": source, "kind": "note"}
        candidates = []
        base = PurePosixPath(source).parent
        for raw in ([str(base / target)] if relative else []) + [target, str(base / target)]:
            parts: list[str] = []
            for part in PurePosixPath(raw).parts:
                if part == "..":
                    if parts:
                        parts.pop()
                elif part not in (".", "/"):
                    parts.append(part)
            path = "/".join(parts)
            candidates += [path, path + NOTE_EXT]
        for path in candidates:
            if path in self.notes:
                return {"target": path, "kind": "note"}
            if path in self.attachments:
                return {"target": path, "kind": "attachment"}
        name = PurePosixPath(target).name.lower()
        options = self.by_name.get(name.removesuffix(NOTE_EXT)) or self.by_name.get(name) or []
        if options:
            path = sorted(options, key=lambda item: (item.count("/"), item))[0]
            return {"target": path, "kind": "note" if path in self.notes else "attachment"}
        return {"target": target, "kind": "missing"}

    def backlinks(self, path: str) -> list[dict[str, Any]]:
        found = []
        for note in self.notes.values():
            count = sum(1 for link in note.links if link.get("target") == path and link["kind"] in ("note", "attachment"))
            if count and note.path != path:
                found.append({"path": note.path, "title": note.title, "count": count})
        return sorted(found, key=lambda item: item["title"].lower())

    def graph(self, center: str | None = None, depth: int = 1, attachments: bool = False) -> dict[str, Any]:
        edges: dict[tuple[str, str], int] = {}
        for note in self.notes.values():
            for link in note.links:
                if link["kind"] == "note" or (attachments and link["kind"] == "attachment"):
                    if link["target"] != note.path:
                        key = (note.path, link["target"])
                        edges[key] = edges.get(key, 0) + 1
        keep: set[str]
        if center:
            keep, frontier = {center}, {center}
            for _ in range(max(1, min(depth, 3))):
                frontier = {b for a, b in edges if a in frontier} | {a for a, b in edges if b in frontier}
                frontier -= keep
                keep |= frontier
        else:
            keep = set(self.notes) | ({b for _, b in edges} if attachments else set())
        degree: dict[str, int] = {}
        for a, b in edges:
            if a in keep and b in keep:
                degree[a] = degree.get(a, 0) + 1
                degree[b] = degree.get(b, 0) + 1
        nodes = [{"id": path, "title": self.notes[path].title if path in self.notes else PurePosixPath(path).name,
                  "kind": "note" if path in self.notes else "attachment", "folder": str(PurePosixPath(path).parent),
                  "degree": degree.get(path, 0)} for path in sorted(keep)]
        return {"center": center, "nodes": nodes,
                "edges": [{"source": a, "target": b, "count": n} for (a, b), n in edges.items() if a in keep and b in keep]}

    def search(self, query: str, limit: int = 50) -> list[dict[str, Any]]:
        words = [word for word in re.split(r"\s+", query.lower().strip()) if word]
        if not words:
            return []
        hits = []
        for note in self.notes.values():
            if note.size > self.max_bytes:
                continue
            text = (self.root / note.path).read_text(encoding="utf-8", errors="replace")
            lower, title = text.lower(), f"{note.title} {note.path}".lower()
            if not all(word in lower or word in title for word in words):
                continue
            score = sum(5 for word in words if word in title) + sum(min(lower.count(word), 20) for word in words)
            at = min((lower.find(word) for word in words if word in lower), default=0)
            snippet = re.sub(r"\s+", " ", text[max(0, at - 80): at + 160]).strip()
            hits.append({"path": note.path, "title": note.title, "score": score, "snippet": snippet})
        return sorted(hits, key=lambda item: -item["score"])[:limit]

    def safe(self, path: str) -> Path:
        rel = PurePosixPath(path.replace("\\", "/"))
        if rel.is_absolute() or ".." in rel.parts or any(part in self.exclude for part in rel.parts):
            raise HTTPException(404, "Документ не знайдено")
        full = (self.root / rel).resolve()
        if not full.is_relative_to(self.root.resolve()) or not full.is_file():
            raise HTTPException(404, "Документ не знайдено")
        return full


class Indexer:
    """Builds the index in the background and keeps serving the last one: a vault on a mounted Windows folder takes
    tens of seconds to walk (each folder costs ~45 ms through Docker Desktop), far too long for a request."""

    def __init__(self) -> None:
        self.lock = threading.Lock()
        self.key: tuple[str, str, int] | None = None
        self.current: Vault | None = None
        self.building = False
        self.scanned_at = 0.0
        self.error = ""

    def _build(self, key: tuple[str, str, int], exclude: set[str]) -> None:
        import time

        try:
            fresh = Vault(Path(key[0]), exclude, key[2] * 1024)
            if self.current is not None and self.key == key:
                fresh.signature = self.current.signature    # unchanged files: keep the parsed index
                fresh.notes, fresh.attachments, fresh.by_name = self.current.notes, self.current.attachments, self.current.by_name
            fresh.refresh()
            with self.lock:
                if self.key == key:
                    self.current, self.error = fresh, ""
        except HTTPException as error:
            with self.lock:
                self.error = str(error.detail)
        except Exception as error:  # a broken file must not leave the view waiting forever
            with self.lock:
                self.error = f"{type(error).__name__}: {error}"
        finally:
            with self.lock:
                self.building, self.scanned_at = False, time.monotonic()

    def get(self, key: tuple[str, str, int], exclude: set[str], rescan_seconds: float, force: bool = False) -> Vault:
        import time

        with self.lock:
            if self.key != key:
                self.key, self.current, self.error, self.scanned_at = key, None, "", 0.0
            stale = force or time.monotonic() - self.scanned_at > rescan_seconds
            if stale and not self.building:
                self.building = True
                threading.Thread(target=self._build, args=(key, exclude), daemon=True, name="vault-index").start()
            if self.current is None:
                if self.error and not self.building:
                    raise HTTPException(409, self.error)
                raise HTTPException(503, "Документація індексується (перший раз - до хвилини), спробуйте за кілька секунд")
            return self.current

    def status(self) -> dict[str, Any]:
        with self.lock:
            return {"building": self.building, "ready": self.current is not None, "error": self.error,
                    "notes": len(self.current.notes) if self.current else 0}


def router(ctx: Any) -> APIRouter:
    api = APIRouter()
    indexer = Indexer()

    def vault(db: Session, force: bool = False) -> Vault:
        settings = ctx.settings(db)
        exclude = {part.strip() for part in str(settings.get("exclude") or "").split(",") if part.strip()}
        key = (str(settings.get("root") or "/vault"), ",".join(sorted(exclude)), int(settings.get("max_file_kb") or 2048))
        return indexer.get(key, exclude, float(settings.get("rescan_seconds") or 120), force)

    @api.get("/status")
    def status() -> dict[str, Any]:
        return indexer.status()

    @api.post("/reindex")
    def reindex(db: Session = Depends(get_db)) -> dict[str, Any]:
        try:
            vault(db, force=True)
        except HTTPException as error:
            if error.status_code != 503:
                raise
        return indexer.status()

    @api.get("/tree")
    def tree(db: Session = Depends(get_db)) -> dict[str, Any]:
        item = vault(db)
        return {"root": str(item.root), "notes": [{"path": note.path, "title": note.title, "mtime": note.mtime, "tags": note.tags}
                                                   for note in sorted(item.notes.values(), key=lambda n: n.path.lower())],
                "attachments": len(item.attachments),
                "tags": sorted({tag for note in item.notes.values() for tag in note.tags})}

    @api.get("/note")
    def note(path: str, db: Session = Depends(get_db)) -> dict[str, Any]:
        item = vault(db)
        found = item.notes.get(path)
        if not found:
            raise HTTPException(404, "Документ не знайдено")
        full = item.safe(path)
        if found.size > item.max_bytes:
            raise HTTPException(413, f"Документ більший за {item.max_bytes // 1024} КБ")
        meta, body = split_frontmatter(full.read_text(encoding="utf-8", errors="replace"))
        return {"path": path, "title": found.title, "frontmatter": meta, "markdown": body, "tags": found.tags,
                "mtime": found.mtime, "links": found.links, "backlinks": item.backlinks(path)}

    @api.get("/file")
    def attachment(path: str, db: Session = Depends(get_db)) -> FileResponse:
        item = vault(db)
        full = item.safe(path)
        if full.suffix.lower() not in ATTACHMENT_EXT:
            raise HTTPException(404, "Документ не знайдено")
        media = mimetypes.guess_type(full.name)[0] or "application/octet-stream"
        # svg from the vault is shown as an image (<img>), where scripts do not run; still, forbid them outright
        return FileResponse(full, media_type=media, headers={"Content-Security-Policy": "script-src 'none'", "X-Content-Type-Options": "nosniff"})

    @api.get("/search")
    def search(q: str, db: Session = Depends(get_db)) -> list[dict[str, Any]]:
        return vault(db).search(q)

    @api.get("/graph")
    def graph(path: str | None = None, depth: int = 1, attachments: bool = False, db: Session = Depends(get_db)) -> dict[str, Any]:
        item = vault(db)
        if path and path not in item.notes:
            raise HTTPException(404, "Документ не знайдено")
        return item.graph(path, depth, attachments)

    return api
