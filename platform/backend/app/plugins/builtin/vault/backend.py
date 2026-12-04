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
from app.plugins import hooks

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


# 1.90.0: documentation of blocks written from the interface
ID_RE = re.compile(r"^[A-Za-z0-9][A-Za-z0-9_.-]{0,79}$")
SPEC_EXT = {".yaml", ".yml", ".json"}       # 1.100.0: OpenAPI specifications of the APIs of blocks (served as text)
UPLOAD_EXT = ATTACHMENT_EXT | {NOTE_EXT} | SPEC_EXT


def clean_name(name: str) -> str:
    """A file name safe on Windows and in Docker: letters (any alphabet), digits, space, «-_.()», at most 120 chars."""
    base = os.path.basename(name.replace("\\", "/")).strip()
    base = re.sub(r"[^\w\s.()\-]", "_", base, flags=re.UNICODE).strip(" .") or "документ"
    return base[:120]


def fresh_note(item: Any, path: str) -> dict[str, Any] | None:
    """A note on disk that the index does not have yet (just written): its text without resolved links."""
    if not path.lower().endswith(NOTE_EXT):
        return None
    try:
        full = item.safe(path)
    except HTTPException:
        return None
    meta, body = split_frontmatter(full.read_text(encoding="utf-8", errors="replace"))
    first = next((line[2:].strip() for line in body.splitlines() if line.startswith("# ")), "")
    return {"path": path, "title": str(meta.get("title") or first or full.stem), "frontmatter": meta, "markdown": body, "tags": [],
            "mtime": full.stat().st_mtime, "links": [], "backlinks": []}


# ---------------------------------------------------------------- the index of the documentation of blocks (1.93.0)

INDEX_NAME = "Документація блоків.md"
COLLECTION_TITLE = {"people": "персонал", "systems": "система", "containers": "контейнер", "nodes": "вузол"}


def block_docs(db: Session) -> list[dict[str, Any]]:
    """Every block of every contour with documents: contour, collection, id, name, type, host, docs."""
    from sqlalchemy import select

    from app.models import LabEnvironment

    out: list[dict[str, Any]] = []
    for row in db.scalars(select(LabEnvironment).order_by(LabEnvironment.position, LabEnvironment.id)):
        model = row.model or {}
        for collection in ("systems", "containers", "nodes", "people"):
            for item in model.get(collection) or []:
                if not isinstance(item, dict):
                    continue
                docs = [doc for doc in item.get("docs") or [] if isinstance(doc, dict) and str(doc.get("target") or "").strip()]
                if not docs:
                    continue
                params = item.get("params") if isinstance(item.get("params"), dict) else {}
                host = next((str(value).strip() for value in params.values() if isinstance(value, str) and re.match(r"^https?://", value.strip(), re.I)), "")
                out.append({"contour": row.id, "contour_title": row.title, "collection": collection, "id": item.get("id"), "name": item.get("name") or item.get("id"),
                            "system_type": item.get("system_type") or "", "host": host,
                            "docs": [{"title": str(doc.get("title") or "").strip(), "target": str(doc["target"]).strip(),
                                      "copy": str(doc.get("copy") or "").strip(), "copied_at": str(doc.get("copied_at") or "")[:10]} for doc in docs]})
    return out


def host_path(target: str) -> str:
    """Where an agent on the host finds a document: the folder of AFTERTIME_VAULT_DIR + the path; a link stays a link."""
    if re.match(r"^https?://", target, re.I):
        return target
    base = os.environ.get("AFTERTIME_VAULT_DIR", "")
    if base and re.match(r"^[A-Za-z]:[\\/]", base):
        return base.rstrip("\\/") + "\\" + target.replace("/", "\\")
    return target


def render_index(blocks: list[dict[str, Any]], folder: str) -> str:
    """The index in markdown: contours, their blocks and the documents (links relative to the index for Obsidian)."""
    lines = ["# Документація блоків контурів", "",
             "> Згенеровано Aftertime з моделей контурів (поле «Документація» блоків) при кожному збереженні контуру - не редагуйте вручну:",
             "> документи додаються у формі блоку на схемі (Контури → Діаграми C4 → блок → «Документація»).",
             "> Для ШІ: перш ніж змінювати інтеграцію чи блок, прочитайте його документи нижче (файли - у цій теці, посилання - у мережі).", ""]
    contour = None
    for block in blocks:
        if block["contour"] != contour:
            contour = block["contour"]
            lines += [f"## {block['contour_title']} (`{contour}`)", ""]
        extra = " · ".join(part for part in (COLLECTION_TITLE.get(block["collection"], block["collection"]), block["system_type"] and f"тип `{block['system_type']}`",
                                                block["host"] and f"хост {block['host']}") if part)
        lines.append(f"### {block['name']} (`{block['id']}`)")
        lines.append(f"{extra}" if extra else "")
        for doc in block["docs"]:
            target = doc["target"]
            if re.match(r"^https?://", target, re.I) and doc.get("copy"):
                rel = os.path.relpath(doc["copy"], folder or ".").replace(os.sep, "/")
                lines.append(f"- [{doc['title'] or target}](<{rel}>) - локальна копія `{doc['copy']}` від {doc.get('copied_at') or '?'} · [оригінал]({target})")
            elif re.match(r"^https?://", target, re.I):
                lines.append(f"- [{doc['title'] or target}]({target}) - лише посилання (локальної копії немає)")
            else:
                rel = os.path.relpath(target, folder or ".").replace(os.sep, "/")
                lines.append(f"- [{doc['title'] or os.path.basename(target)}](<{rel}>) - `{target}`")
        lines.append("")
    if not blocks:
        lines.append("Документації блоків ще немає.")
    return "\n".join(lines).rstrip() + "\n"


def router(ctx: Any) -> APIRouter:
    api = APIRouter()
    indexer = Indexer()

    def vault(db: Session, force: bool = False) -> Vault:
        settings = ctx.settings(db)
        exclude = {part.strip() for part in str(settings.get("exclude") or "").split(",") if part.strip()}
        key = (str(settings.get("root") or "/vault"), ",".join(sorted(exclude)), int(settings.get("max_file_kb") or 2048))
        return indexer.get(key, exclude, float(settings.get("rescan_seconds") or 120), force)

    def disk(db: Session) -> Vault:
        """1.90.0: the folder itself, without the index (files and fresh notes open while the index is being built)."""
        settings = ctx.settings(db)
        exclude = {part.strip() for part in str(settings.get("exclude") or "").split(",") if part.strip()}
        return Vault(Path(str(settings.get("root") or "/vault")), exclude, int(settings.get("max_file_kb") or 2048) * 1024)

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
        try:
            item = vault(db)
        except HTTPException as error:
            fresh = fresh_note(disk(db), path) if error.status_code == 503 else None   # 1.90.0: while indexing
            if fresh is not None:
                return fresh
            raise
        found = item.notes.get(path)
        if not found:
            fresh = fresh_note(item, path)      # 1.90.0: a note added from the interface, before the index has it
            if fresh is not None:
                return fresh
            raise HTTPException(404, "Документ не знайдено")
        full = item.safe(path)
        if found.size > item.max_bytes:
            raise HTTPException(413, f"Документ більший за {item.max_bytes // 1024} КБ")
        meta, body = split_frontmatter(full.read_text(encoding="utf-8", errors="replace"))
        return {"path": path, "title": found.title, "frontmatter": meta, "markdown": body, "tags": found.tags,
                "mtime": found.mtime, "links": found.links, "backlinks": item.backlinks(path)}

    @api.get("/file")
    def attachment(path: str, db: Session = Depends(get_db)) -> FileResponse:
        full = disk(db).safe(path)          # 1.90.0: a file needs no index (opens right after a restart too)
        if full.suffix.lower() in SPEC_EXT:      # 1.100.0: a specification of an API - text, never run by the browser
            return FileResponse(full, media_type="text/plain; charset=utf-8",
                                headers={"Content-Security-Policy": "default-src 'none'", "X-Content-Type-Options": "nosniff"})
        if full.suffix.lower() not in ATTACHMENT_EXT:
            raise HTTPException(404, "Документ не знайдено")
        media = mimetypes.guess_type(full.name)[0] or "application/octet-stream"
        # svg from the vault is shown as an image (<img>), where scripts do not run; still, forbid them outright
        return FileResponse(full, media_type=media, headers={"Content-Security-Policy": "script-src 'none'", "X-Content-Type-Options": "nosniff"})

    # ------------------------------------------------------------ 1.90.0: documentation of the blocks of contours

    def blocks_root(db: Session) -> tuple[Path, str]:
        """The folder of the documentation of blocks inside the vault (setting «Тека документації блоків»)."""
        settings = ctx.settings(db)
        root = Path(str(settings.get("root") or "/vault"))
        folder = str(settings.get("blocks_folder") or "Architecture").replace("\\", "/").strip("/")
        rel = PurePosixPath(folder)
        if rel.is_absolute() or ".." in rel.parts:
            raise HTTPException(409, "Тека документації блоків: шлях усередині vault, без «..»")
        return root, folder

    def target_dir(db: Session, environment: str, element: str) -> tuple[Path, str]:
        for part, title in ((environment, "контур"), (element, "блок")):
            if not ID_RE.match(part or ""):
                raise HTTPException(400, f"{title}: латиниця, цифри, «_», «-», «.»")
        root, folder = blocks_root(db)
        rel = f"{folder}/{environment}/{element}" if folder else f"{environment}/{element}"
        full = (root / rel).resolve()
        if not full.is_relative_to(root.resolve()):
            raise HTTPException(400, "Шлях поза vault")
        return full, rel

    def free_name(directory: Path, name: str) -> str:
        stem, suffix = os.path.splitext(name)
        candidate, number = name, 2
        while (directory / candidate).exists():
            candidate, number = f"{stem} ({number}){suffix}", number + 1
        return candidate

    def written(db: Session, rel: str) -> dict[str, Any]:
        try:
            vault(db, force=True)       # the index picks the new file up in the background
        except HTTPException:
            pass
        return {"path": rel}

    def write_index(db: Session) -> dict[str, Any]:
        """1.93.0: rewrite <folder>/Документація блоків.md (only when it changed); a read-only vault is not an error."""
        root, folder = blocks_root(db)
        blocks = block_docs(db)
        text = render_index(blocks, folder)
        rel = f"{folder}/{INDEX_NAME}" if folder else INDEX_NAME
        full = root / rel
        written_now = False
        try:
            if not full.is_file() or full.read_text(encoding="utf-8") != text:
                full.parent.mkdir(parents=True, exist_ok=True)
                full.write_text(text, encoding="utf-8")
                written_now = True
        except OSError as error:
            return {"path": rel, "blocks": len(blocks), "written": False, "error": f"{type(error).__name__}"}
        return {"path": rel, "host_path": host_path(rel), "blocks": len(blocks), "written": written_now}

    @api.get("/blocks/index")
    def blocks_index(db: Session = Depends(get_db)) -> dict[str, Any]:
        """All blocks with documents (all contours) and where the index file is."""
        _, folder = blocks_root(db)
        rel = f"{folder}/{INDEX_NAME}" if folder else INDEX_NAME
        return {"path": rel, "host_path": host_path(rel), "blocks": block_docs(db)}

    @api.post("/blocks/index")
    def blocks_index_write(db: Session = Depends(get_db)) -> dict[str, Any]:
        return write_index(db)

    # 1.93.0: the index follows every save of a contour; an agent learns where the documentation of its contour is
    def on_saved(db: Session, _environment_id: str) -> None:
        write_index(db)

    def agent_paragraph(db: Session, session: dict[str, Any], _profile: dict[str, Any]) -> str | None:
        contour = str(session.get("contour") or "")
        _, folder = blocks_root(db)
        rel = f"{folder}/{INDEX_NAME}" if folder else INDEX_NAME
        blocks = [block for block in block_docs(db) if not contour or block["contour"] == contour]
        lines = [f"Документація блоків контурів (інтеграції, обладнання, вузли): зведення - {host_path(rel)}."
                 " Перш ніж змінювати чи діагностувати інтеграцію або блок, прочитай його документи; нову документацію блоку додає людина"
                 " у формі блоку на схемі Aftertime (Контури → Діаграми C4)."]
        if blocks:
            lines.append(f"Документи блоків контуру {contour or 'усіх контурів'}:")
            for block in blocks[:60]:
                docs = "; ".join(f"{doc['title'] or os.path.basename(doc['target'])} - "
                                 + (f"{host_path(doc['copy'])} (локальна копія від {doc.get('copied_at') or '?'}, оригінал {doc['target']})" if doc.get("copy") else host_path(doc["target"]))
                                 for doc in block["docs"][:8])
                lines.append(f"- {block['name']} ({block['id']}{', хост ' + block['host'] if block['host'] else ''}): {docs}")
        return "\n".join(lines)

    hooks.register(ctx.id, "contour_saved", on_saved)
    hooks.register(ctx.id, "agent_prompt", agent_paragraph)

    @api.post("/blocks/copy")
    def blocks_copy(body: dict[str, Any], db: Session = Depends(get_db)) -> dict[str, Any]:
        """1.94.0: a local copy of a document given by a link. 1.96.0: a page of a site brings its whole section
        (<folder>/<contour>/<block>/копії/<site>/…, ``_site.json`` lists the pages); a PDF stays one file. The same link
        refreshes its copy; pages the site no longer has are removed from the copy."""
        import json as _json

        from . import mirror

        directory, rel = target_dir(db, str(body.get("environment") or ""), str(body.get("element") or ""))
        url = str(body.get("url") or "").strip()
        try:
            copy = mirror.copy_site(url, str(body.get("title") or "").strip()[:200],
                                    max_pages=int(ctx.settings(db).get("site_pages") or mirror.MAX_PAGES))
        except mirror.CopyError as error:
            raise HTTPException(422, f"Копію не зроблено: {error}") from error
        try:
            if copy["kind"] == "file":
                name = mirror.file_stem(url) + copy["suffix"]
                (directory / "копії").mkdir(parents=True, exist_ok=True)
                (directory / "копії" / name).write_bytes(copy["content"])
                return {**written(db, f"{rel}/копії/{name}"), "copied_at": copy["copied_at"], "title": copy["title"]}
            site = directory / "копії" / copy["folder"]
            manifest_file = site / "_site.json"
            old: set[str] = set()
            if manifest_file.is_file():
                try:
                    old = {str(item.get("path")) for item in _json.loads(manifest_file.read_text(encoding="utf-8")).get("pages", [])}
                    old |= set(_json.loads(manifest_file.read_text(encoding="utf-8")).get("files", []))
                except (ValueError, AttributeError):
                    old = set()
            for name, content in copy["files"].items():
                full = (site / name).resolve()
                if not full.is_relative_to(site.resolve()):
                    continue
                full.parent.mkdir(parents=True, exist_ok=True)
                full.write_bytes(content)
            for name in old - set(copy["files"]):
                full = (site / name).resolve()
                if full.is_relative_to(site.resolve()) and full.is_file():
                    full.unlink()           # a page the site no longer has (only files of this copy)
            manifest_file.write_text(_json.dumps({**copy["manifest"], "files": sorted(copy["files"])}, ensure_ascii=False, indent=1), encoding="utf-8")
        except OSError as error:
            raise HTTPException(409, f"Не записано ({type(error).__name__}): чи змонтовано vault на запис?") from error
        result = written(db, f"{rel}/копії/{copy['folder']}/{copy['start']}")
        # every page of the section by its address: other links of the block to the same site get their copies too
        copies = {item["url"]: f"{rel}/копії/{copy['folder']}/{item['path']}" for item in copy["manifest"]["pages"]}
        return {**result, "copied_at": copy["copied_at"], "title": copy["title"], "pages": len(copy["manifest"]["pages"]),
                "copies": copies, "skipped": copy["manifest"]["skipped"][:10]}

    @api.get("/blocks/site")
    def blocks_site(path: str, db: Session = Depends(get_db)) -> dict[str, Any]:
        """1.96.0: the pages of the copied site section a note belongs to (for the menu of the documentation viewer)."""
        import json as _json

        root, _ = blocks_root(db)
        parts = PurePosixPath(path.replace("\\", "/")).parts
        if ".." in parts:
            raise HTTPException(400, "Шлях поза vault")
        for depth in range(len(parts) - 1, max(0, len(parts) - 6), -1):
            folder = PurePosixPath(*parts[:depth])
            manifest = root / folder / "_site.json"
            if manifest.is_file() and (root / folder).resolve().is_relative_to(root.resolve()):
                try:
                    data = _json.loads(manifest.read_text(encoding="utf-8"))
                except ValueError:
                    break
                return {"folder": folder.as_posix(), "source": data.get("source"), "copied_at": data.get("copied_at"),
                        "pages": [{"path": f"{folder.as_posix()}/{item['path']}", "title": item.get("title") or item["path"], "url": item.get("url")}
                                  for item in data.get("pages", []) if item.get("path")]}
        return {"folder": "", "pages": []}

    @api.get("/blocks/config")
    def blocks_config(db: Session = Depends(get_db)) -> dict[str, Any]:
        root, folder = blocks_root(db)
        writable = root.is_dir() and os.access(root, os.W_OK)
        return {"folder": folder, "writable": writable, "max_mb": int(ctx.settings(db).get("max_upload_mb") or 25),
                "accept": sorted(UPLOAD_EXT)}

    @api.post("/blocks/upload")
    def blocks_upload(body: dict[str, Any], db: Session = Depends(get_db)) -> dict[str, Any]:
        """A file of a block (PDF, picture, markdown) into <folder>/<contour>/<block>/; base64 in JSON."""
        import base64
        import binascii

        directory, rel = target_dir(db, str(body.get("environment") or ""), str(body.get("element") or ""))
        name = clean_name(str(body.get("name") or ""))
        if os.path.splitext(name)[1].lower() not in UPLOAD_EXT:
            raise HTTPException(400, f"Файл: {', '.join(sorted(UPLOAD_EXT))}")
        try:
            content = base64.b64decode(str(body.get("content") or ""), validate=True)
        except (binascii.Error, ValueError) as error:
            raise HTTPException(400, "Вміст файлу: base64") from error
        limit = int(ctx.settings(db).get("max_upload_mb") or 25) * 1024 * 1024
        if not content or len(content) > limit:
            raise HTTPException(413, f"Файл порожній або більший за {limit // 1024 // 1024} МБ")
        try:
            directory.mkdir(parents=True, exist_ok=True)
            name = free_name(directory, name)
            (directory / name).write_bytes(content)
        except OSError as error:
            raise HTTPException(409, f"Не записано ({type(error).__name__}): чи змонтовано vault на запис (compose.yaml, без :ro)?") from error
        return written(db, f"{rel}/{name}")

    @api.post("/blocks/note")
    def blocks_note(body: dict[str, Any], db: Session = Depends(get_db)) -> dict[str, Any]:
        """A markdown note of a block, written in the interface, into <folder>/<contour>/<block>/<title>.md."""
        directory, rel = target_dir(db, str(body.get("environment") or ""), str(body.get("element") or ""))
        title = str(body.get("title") or "").strip()[:120]
        if not title:
            raise HTTPException(400, "Потрібна назва нотатки")
        markdown = str(body.get("markdown") or "")
        if len(markdown.encode("utf-8")) > 2 * 1024 * 1024:
            raise HTTPException(413, "Нотатка більша за 2 МБ")
        text = markdown if markdown.lstrip().startswith("#") else f"# {title}\n\n{markdown}"
        try:
            directory.mkdir(parents=True, exist_ok=True)
            name = free_name(directory, clean_name(title) + ".md")
            (directory / name).write_text(text, encoding="utf-8")
        except OSError as error:
            raise HTTPException(409, f"Не записано ({type(error).__name__}): чи змонтовано vault на запис (compose.yaml, без :ro)?") from error
        return written(db, f"{rel}/{name}")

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
