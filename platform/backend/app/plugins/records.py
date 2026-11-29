"""Records of plugins (Aftertime 1.20.0, modular structure; migration 0075_plugin_records).

A plugin keeps its own documents here instead of adding tables and migrations to the core: a record is a JSON document
in a named collection of the plugin (``plugin_id``, ``collection``, ``key``), every change keeps the previous content
as a numbered version (history, diff, who changed it). Records are never deleted, only archived: the data stays.

    store = RecordStore(db, "mockups", "forms")
    row = store.put("order", {"title": "..."}, author="person")          # creates version 1
    row = store.put("order", {...}, author="agent", expect_version=1)    # 409 if someone saved version 2 meanwhile
    store.history("order")                                              # newest first
"""

from __future__ import annotations

import json
from datetime import datetime
from typing import Any

from fastapi import HTTPException
from sqlalchemy import Boolean, DateTime, ForeignKey, Integer, String, Text, UniqueConstraint, func, select
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, Session, mapped_column

from app.db import Base
from app.models import new_id

MAX_DOCUMENT_BYTES = 2_000_000


class PluginRecord(Base):
    __tablename__ = "plugin_records"
    __table_args__ = (UniqueConstraint("plugin_id", "collection", "key", name="uq_plugin_records_key"),)
    id: Mapped[str] = mapped_column(String(40), primary_key=True, default=new_id)
    plugin_id: Mapped[str] = mapped_column(String(32), index=True)
    collection: Mapped[str] = mapped_column(String(40))
    key: Mapped[str] = mapped_column(String(120))
    data: Mapped[dict] = mapped_column(JSONB, default=dict)
    version: Mapped[int] = mapped_column(Integer, default=1, server_default="1")
    archived: Mapped[bool] = mapped_column(Boolean, default=False, server_default="false")
    created_by: Mapped[str] = mapped_column(String(80), default="", server_default="")
    updated_by: Mapped[str] = mapped_column(String(80), default="", server_default="")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now())


class PluginRecordVersion(Base):
    __tablename__ = "plugin_record_versions"
    __table_args__ = (UniqueConstraint("record_id", "version", name="uq_plugin_record_versions"),)
    id: Mapped[str] = mapped_column(String(40), primary_key=True, default=new_id)
    record_id: Mapped[str] = mapped_column(ForeignKey("plugin_records.id", ondelete="CASCADE"), index=True)
    version: Mapped[int] = mapped_column(Integer)
    data: Mapped[dict] = mapped_column(JSONB, default=dict)
    author: Mapped[str] = mapped_column(String(80), default="", server_default="")
    note: Mapped[str | None] = mapped_column(Text)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


def record_view(row: PluginRecord) -> dict[str, Any]:
    return {
        "key": row.key,
        "data": row.data or {},
        "version": row.version,
        "archived": row.archived,
        "created_by": row.created_by,
        "updated_by": row.updated_by,
        "created_at": row.created_at.isoformat() if row.created_at else None,
        "updated_at": row.updated_at.isoformat() if row.updated_at else None,
    }


class RecordStore:
    """Documents of one collection of one plugin."""

    def __init__(self, db: Session, plugin_id: str, collection: str):
        self.db, self.plugin_id, self.collection = db, plugin_id, collection

    def _query(self):
        return select(PluginRecord).where(PluginRecord.plugin_id == self.plugin_id, PluginRecord.collection == self.collection)

    def get(self, key: str) -> PluginRecord | None:
        return self.db.scalars(self._query().where(PluginRecord.key == key)).first()

    def require(self, key: str) -> PluginRecord:
        row = self.get(key)
        if row is None:
            raise HTTPException(404, "Запис не знайдено")
        return row

    def list(self, archived: bool = False) -> list[PluginRecord]:
        query = self._query() if archived else self._query().where(PluginRecord.archived.is_(False))
        return list(self.db.scalars(query.order_by(PluginRecord.updated_at.desc())))

    def put(self, key: str, data: dict[str, Any], author: str = "", note: str | None = None,
            expect_version: int | None = None) -> PluginRecord:
        """Creates or replaces a document; the new content becomes the next version. ``expect_version`` - optimistic lock."""
        if len(json.dumps(data, ensure_ascii=False).encode("utf-8")) > MAX_DOCUMENT_BYTES:
            raise HTTPException(413, "Документ завеликий")
        row = self.get(key)
        if row is None:
            if expect_version not in (None, 0):
                raise HTTPException(409, "Запис уже видалено або ще не створено")
            row = PluginRecord(plugin_id=self.plugin_id, collection=self.collection, key=key, data=data, version=1,
                               created_by=author, updated_by=author)
            self.db.add(row)
            self.db.flush()
        else:
            if expect_version is not None and expect_version != row.version:
                raise HTTPException(409, f"Запис уже змінено (версія {row.version}, а ви правили {expect_version}). Оновіть і повторіть.")
            if row.data == data and not row.archived:
                return row
            row.data, row.version, row.updated_by, row.archived = data, row.version + 1, author, False
        self.db.add(PluginRecordVersion(record_id=row.id, version=row.version, data=data, author=author, note=note))
        self.db.commit()
        self.db.refresh(row)
        return row

    def archive(self, key: str, author: str = "", archived: bool = True) -> PluginRecord:
        row = self.require(key)
        row.archived, row.updated_by = archived, author
        self.db.commit()
        self.db.refresh(row)
        return row

    def history(self, key: str) -> list[dict[str, Any]]:
        row = self.require(key)
        versions = self.db.scalars(select(PluginRecordVersion).where(PluginRecordVersion.record_id == row.id)
                                   .order_by(PluginRecordVersion.version.desc()))
        return [{"version": item.version, "data": item.data, "author": item.author, "note": item.note,
                 "created_at": item.created_at.isoformat() if item.created_at else None} for item in versions]

    def version(self, key: str, version: int) -> dict[str, Any]:
        row = self.require(key)
        item = self.db.scalars(select(PluginRecordVersion).where(PluginRecordVersion.record_id == row.id,
                                                                 PluginRecordVersion.version == version)).first()
        if item is None:
            raise HTTPException(404, "Версію не знайдено")
        return {"version": item.version, "data": item.data, "author": item.author, "note": item.note,
                "created_at": item.created_at.isoformat() if item.created_at else None}
