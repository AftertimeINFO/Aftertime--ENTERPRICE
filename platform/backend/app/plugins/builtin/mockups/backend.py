"""Plugin «Макети інтерфейсу» (mockups 0.2.0, Aftertime 1.23.0; 0.1.0 - 1.21.0).

0.2.0 (architecture v2): a mockup is a specification in YAML in the terms of 1C (``spec.py``): the real form imported from
EDT is the base (0.7.0: ``formbase.py`` - read from ``Form.form`` by the reader of the core ``app.forms``, the same one the
plugin «EDT (веб)» uses; before - ``edt.py``, EDT-MCP), the task's changes are operations over it (add / modify / remove / move by
element names), the mock layer (data, state, conditional appearance, behaviour) and scenarios of the acceptance plan make
it testable on the «Тестування» tab; after the implementation the real form is imported again and compared with the
expected one (``verify``). 0.1.0 mockups (text of «Накидка», ``text``) still open and draw as before.

Who calls: the interface sends ``X-Aftertime-Actor: person``; an agent is told to send ``X-Aftertime-Actor: agent``.
Approval and rejection are refused to an agent. The header is a convention, not authentication: the permission rules of
the agents plugin are what keeps an agent from pretending to be a person.
"""

from __future__ import annotations

import os
import re
import uuid
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

from fastapi import APIRouter, Depends, Header, HTTPException, Request
from fastapi.responses import PlainTextResponse
from sqlalchemy.orm import Session

from app.db import get_db
from app.plugins import hooks
from app.plugins.records import RecordStore, record_view

from . import edt, formbase, spec

PLUGIN_ID = "mockups"
COLLECTION = "forms"
STATUSES = {"draft": "Чернетка", "review": "На погодженні", "approved": "Погоджено", "rejected": "Відхилено"}
PERSON_ONLY = {"approved", "rejected"}
LANGUAGE = Path(__file__).with_name("LANGUAGE.md")
SPEC_GUIDE = Path(__file__).with_name("SPEC.md")
EXAMPLES_DIR = Path(__file__).with_name("examples")
EXAMPLES = {
    "task-26089": {
        "title": "#26089 Склад: кнопка на РМОП і вікно залишків",
        "task_id": 26089,
        "task_title": "[CHANGE]: Вдосконалення обізнаності працівників про поточні залишки спорядження на складі",
        "description": ("Кнопка «Склад» на РМОП (загальна - весь склад; біля столу - під замовлення клієнта) і нове вікно залишків: "
                        "режими, чіпи клієнтів з найгіршим статусом, 7 вкладок (матриці ростовка × категорія, плитки, картки), "
                        "світлофор, конфлікти групи, права панель одиниць. Дані тестові. Відкрите питання до постановника: "
                        "колір для 1 і 5 вільних одиниць (у задачі: 0 - сірий, 2-4 - жовтий, 6+ - зелений); у макеті 1-5 - жовтий."),
    },
}
MAX_TEXT = 200_000


def language() -> str:
    """The memo for people and agents: the v2 specification first, then the sketch language of «Накидка»."""
    return SPEC_GUIDE.read_text(encoding="utf-8") + "\n\n---\n\n" + LANGUAGE.read_text(encoding="utf-8")


def actor_of(value: str | None) -> str:
    value = (value or "").strip().lower()
    return value if value in ("person", "agent") else "api"


def session_task(request: Request, db: Session) -> tuple[bool, int | None]:
    """0.6.0 (Aftertime 1.68.0): ``(True, task)`` for a call with the token of an agent session (``AFTERTIME_SESSION_TOKEN``) -
    the Bitrix24 task of that session; ``(False, None)`` for anyone else."""
    identity = getattr(request.state, "identity", None)
    if identity is None or getattr(identity, "kind", "") != "agent-session":
        return False, None
    from app.plugins.builtin.agents.models import AgentSession  # noqa: PLC0415 - the plugin «Агенти ШІ» owns the table
    row = db.get(AgentSession, identity.subject)
    return True, (row.task_id if row is not None else None)


def scoped_actor(request: Request, db: Session, task_id: Any, header: str | None) -> str:
    """The author of a change. An agent session is always «agent» (not «person» by a header) and writes only the
    mockups of its own task."""
    is_session, own = session_task(request, db)
    if not is_session:
        return actor_of(header)
    if not own:
        raise HTTPException(403, "Сесія агента без задачі Bitrix24: макети змінюються лише в сесії задачі")
    if task_id != own:
        raise HTTPException(403, f"Сесія агента змінює лише макети своєї задачі #{own} (у цього макета - #{task_id or 'без задачі'})")
    return "agent"


def new_key() -> str:
    return "m-" + uuid.uuid4().hex[:10]


def now() -> str:
    return datetime.now(UTC).isoformat()


def clean(body: dict[str, Any], current: dict[str, Any] | None = None) -> dict[str, Any]:
    """The editable fields of a mockup from a request, over the current document."""
    data = dict(current or {})
    if "title" in body:
        title = str(body.get("title") or "").strip()
        if not title:
            raise HTTPException(422, "Назва макета обов'язкова")
        data["title"] = title[:200]
    for key in ("text", "spec"):
        if key in body:
            text = str(body.get(key) or "")
            if len(text) > (spec.MAX_TEXT if key == "spec" else MAX_TEXT):
                raise HTTPException(413, "Текст макета завеликий")
            data[key] = text.replace("\r\n", "\n")
    if "spec" in body:
        data["format"] = 2
    if "description" in body:
        data["description"] = str(body.get("description") or "")[:20000]
    if "task_id" in body:
        raw = body.get("task_id")
        if raw in (None, ""):
            data["task_id"] = None
        else:
            try:
                data["task_id"] = int(str(raw).strip().lstrip("#"))
            except ValueError:
                raise HTTPException(422, "task_id: номер задачі Bitrix24") from None
    if "task_title" in body:
        data["task_title"] = str(body.get("task_title") or "")[:300]
    data.setdefault("title", "Без назви")
    data.setdefault("text", "")
    data.setdefault("description", "")
    data.setdefault("task_id", None)
    data.setdefault("status", "draft")
    return data


def view(row, with_text: bool = True) -> dict[str, Any]:
    item = record_view(row)
    data = item.pop("data")
    item.update({
        "title": data.get("title", ""),
        "format": data.get("format", 1),
        "task_id": data.get("task_id"),
        "task_title": data.get("task_title", ""),
        "status": data.get("status", "draft"),
        "status_title": STATUSES.get(data.get("status", "draft"), ""),
        "decision": data.get("decision"),
        "description": data.get("description", ""),
        "bases": {fqn: {"fqn": fqn, "title": base.get("title"), "imported_at": base.get("imported_at"), "imported_by": base.get("imported_by"),
                        "elements": len(spec.expected_names(base.get("items") or []))} for fqn, base in (data.get("bases") or {}).items()},
        "verification": data.get("verification"),
        "tests": data.get("tests"),
    })
    if with_text:
        item["text"] = data.get("text", "")
        item["spec"] = data.get("spec", "")
    else:
        item["lines"] = len((data.get("spec") or data.get("text") or "").splitlines())
    return item


def agent_markdown(row, settings: dict[str, Any]) -> str:
    """The file an agent reads: state, description, expected forms with change marks, the plan, scenarios, checks."""
    item = view(row)
    data = row.data or {}
    ui = str(settings.get("ui_base") or "").rstrip("/")
    lines = [f"# Макет «{item['title']}»", ""]
    lines.append(f"- Стан: {item['status_title']} (версія {item['version']}, змінено {item['updated_at'] or ''}, ким: {item['updated_by'] or '-'})")
    if item.get("task_id"):
        lines.append(f"- Задача Bitrix24: #{item['task_id']} {item.get('task_title') or ''}".rstrip())
    if ui:
        lines.append(f"- Відкрити в Aftertime: {ui}/#/dev/mockups/forms/{item['key']} (перевірка - {ui}/#/dev/mockups/test/{item['key']})")
    decision = item.get("decision") or {}
    if decision.get("comment"):
        lines.append(f"- Коментар до рішення ({STATUSES.get(decision.get('status'), '')}): {decision['comment']}")
    if item["status"] != "approved":
        lines += ["", "**Макет ще не погоджено:** не починай за ним змін форм у конфігурації, доки людина його не погодить."]
    if item.get("description"):
        lines += ["", "## Опис", "", item["description"]]
    if item["format"] == 2:
        compiled = spec.compile_spec(data.get("spec") or "", data.get("bases") or {})
        parsed, _ = spec.load(data.get("spec") or "")
        for form, source in zip(compiled["forms"], parsed.get("forms") or []):
            lines += ["", f"## Форма «{form['title']}» ({form['id']})", ""]
            lines.append(f"Реальна форма: `{form['source']}` (база імпортована з EDT)" if form.get("source") else "Нова форма (бази в EDT немає)")
            steps = spec.plan(source, form)
            if steps:
                lines += ["", "### Що реалізувати", ""] + [f"{index}. {step}" for index, step in enumerate(steps, 1)]
            lines += ["", "### Очікувана форма (позначки: [+ нове], [~ змінене], [- прибрати], [> перенесене])", "", "```text"]
            lines += spec.outline(form["children"]) + ["```"]
        if compiled["problems"]:
            lines += ["", "### Проблеми специфікації", ""] + [f"- {problem}" for problem in compiled["problems"]]
        lines += ["", "## Специфікація (YAML)", "", "```yaml", (data.get("spec") or "").rstrip(), "```"]
        tests = data.get("tests") or {}
        if tests.get("results"):
            lines += ["", f"## Останній прогін сценаріїв ({tests.get('at')}, {tests.get('by')})", ""]
            lines += [f"- {'✓' if result.get('ok') else '✗'} {result.get('name')}" + (f": {result.get('error')}" if result.get("error") else "") for result in tests["results"]]
        verification = data.get("verification") or {}
        if verification.get("forms"):
            lines += ["", f"## Перевірка реалізації ({verification.get('at')})", ""]
            for form in verification["forms"]:
                report = form.get("report") or {}
                lines.append(f"- {form.get('id')}: {'відповідає' if report.get('ok') else 'НЕ відповідає'} ({report.get('failed', 0)} з {report.get('checked', 0)} розбіжностей)" + (f" - {form['error']}" if form.get("error") else ""))
                lines += [f"  - {row['name']}: {'; '.join(row['problems'])}" for row in report.get("rows") or [] if not row["ok"]]
        lines += ["", language()]
    else:
        lines += ["", "## Текст макета (ескіз «Накидки», формат 0.1)", "", "```text", item.get("text", "").rstrip(), "```", "", LANGUAGE.read_text(encoding="utf-8")]
    return "\n".join(lines) + "\n"


def feature(row) -> str:
    """A draft of a Vanessa feature from the scenarios of a mockup: a starting point for the E2E after the implementation."""
    data = row.data or {}
    parsed, _ = spec.load(data.get("spec") or "")
    titles = {}
    for form in parsed.get("forms") or []:
        for item in (form.get("elements") or []) + [op["add"] for op in form.get("changes") or [] if isinstance(op, dict) and isinstance(op.get("add"), dict)]:
            stack = [item]
            while stack:
                node = stack.pop()
                if isinstance(node, dict):
                    titles[node.get("name")] = node.get("title") or node.get("name")
                    stack += node.get("children") or []
    out = ["# language: ru", "# Чернетка з макета Aftertime «%s» (%s); кроки перевірити й доповнити в Aftertime." % (data.get("title", ""), row.key), "",
           f"Функционал: {data.get('title', '')}", ""]
    for scenario in parsed.get("scenarios") or []:
        out.append(f"Сценарий: {scenario.get('name', '')}")
        first = True
        for step in scenario.get("steps") or []:
            word = "Когда" if first else "И"
            first = False
            if not isinstance(step, dict):
                continue
            if "open" in step:
                out.append(f"\t{word} открылось окно '{step['open']}'  # TODO: заголовок вікна 1С")
            elif "click" in step:
                target = step["click"]
                if isinstance(target, dict):
                    out.append(f"\t{word} в таблице '{target.get('table')}' я перехожу к строке '{target.get('row')}'  # колонка {target.get('col')}")
                else:
                    out.append(f"\t{word} я нажимаю на кнопку с именем '{target}'  # «{titles.get(target, target)}»")
            elif "select" in step:
                select = step["select"] or {}
                out.append(f"\t{word} из выпадающего списка с именем '{select.get('element')}' я выбираю точное значение '{select.get('value')}'")
            elif "set" in step:
                out.append(f"\t{word} # стан макета: {step['set']} (у 1С - дані тестової бази)")
            elif "expect" in step:
                out.append(f"\tТогда # перевірка: {step['expect']}" + (f" - {step['note']}" if step.get("note") else ""))
        out.append("")
    return "\n".join(out)


def router(ctx) -> APIRouter:
    api = APIRouter()

    def store(db: Session) -> RecordStore:
        return RecordStore(db, PLUGIN_ID, COLLECTION)

    def client(db: Session) -> edt.EdtClient:
        settings = ctx.settings(db)
        return edt.EdtClient(str(settings.get("edt_mcp_url") or "http://host.docker.internal:8765/mcp"), str(settings.get("edt_project") or "CORE_DEV"))

    def src_root(db: Session) -> str:
        """0.4.0: the src of the EDT project on disk (read-only mount ``/edt`` = workspace of EDT) - layout of forms."""
        settings = ctx.settings(db)
        project = str(settings.get("edt_project") or "CORE_DEV")
        return str(settings.get("edt_src_dir") or f"{os.environ.get('AFTERTIME_EDT_DIR', '/edt')}/{project}/src")

    def prompt(db: Session, session: dict[str, Any], profile: dict[str, Any]) -> str | None:
        settings = ctx.settings(db)
        base = str(settings.get("api_base") or "").rstrip("/") + "/plugins/mockups"
        task_id = session.get("task_id")
        rows = [row for row in store(db).list() if task_id and (row.data or {}).get("task_id") == task_id]
        # 0.7.0: with the sign-in required the API answers 401 without the token of the session
        head = (f"Макети інтерфейсу (плагін Aftertime «Макети»): API {base}; у кожному запиті додавай заголовки "
                f"«X-Aftertime-Actor: agent» і «Authorization: Bearer $AFTERTIME_SESSION_TOKEN» (змінна середовища, задає Aftertime; "
                f"без неї - 401). Токен діє на макети лише задачі цієї сесії. Формат і правила: GET {base}/language.")
        if rows:
            listed = "; ".join(f"«{(row.data or {}).get('title', '')}» - {STATUSES.get((row.data or {}).get('status', 'draft'), '')}, "
                               f"GET {base}/forms/{row.key}/agent.md" for row in rows)
            body = (f"У задачі є макети: {listed}. Реалізуй саме погоджений макет (розділ «Що реалізувати»); після реалізації й оновлення "
                    f"EDT запусти POST {base}/forms/<key>/verify і виправ розбіжності.")
        else:
            body = (f"Якщо задача змінює чи додає форму 1С, спершу склади макет v2 (YAML; реальну форму - POST {base}/forms/<key>/import "
                    f"з {{\"fqn\"}}): POST {base}/forms з {{\"title\", \"task_id\", \"spec\", \"description\"}}, сценарії плану приймання - "
                    f"у scenarios; перевір POST {base}/forms/<key>/compile (problems порожній), потім POST {base}/forms/<key>/status "
                    "{\"status\": \"review\"} і дай людині посилання з відповіді.")
        if settings.get("mockup_first", True):
            body += " Зміни форм у EDT починай лише після того, як людина погодить макет (стан «Погоджено»)."
        return head + "\n" + body

    hooks.register(ctx.id, "agent_prompt", prompt)

    def bump(records: RecordStore, key: str, data: dict[str, Any], actor: str, note: str, expect: Any = None):
        return records.put(key, data, author=actor, note=note, expect_version=int(expect) if expect is not None else None)

    @api.get("/language", response_class=PlainTextResponse)
    def get_language() -> str:
        return language()

    @api.get("/pictures/{name}")
    def get_picture(name: str, db: Session = Depends(get_db)) -> Any:
        """0.4.0: a common picture of the configuration (``CommonPictures/<name>/Picture.*`` of the EDT project, read-only) -
        the icons of buttons in the mockup are the ones of 1C."""
        from fastapi.responses import FileResponse
        if not re.fullmatch(r"[\wЀ-ӿ]{1,120}", name):
            raise HTTPException(422, "Ім'я картинки: літери, цифри, _")
        folder = Path(src_root(db)) / "CommonPictures" / name
        for ext, media in (("png", "image/png"), ("svg", "image/svg+xml"), ("gif", "image/gif"), ("jpg", "image/jpeg"),
                           ("bmp", "image/bmp"), ("ico", "image/x-icon")):
            path = folder / f"Picture.{ext}"
            if path.is_file():
                return FileResponse(path, media_type=media, headers={"Cache-Control": "max-age=3600"})
        raise HTTPException(404, f"Картинки {name} у проєкті EDT немає (або проєкт не підключено до API)")

    @api.get("/examples/{name}")
    def get_example(name: str) -> dict[str, Any]:
        """A ready mockup to start from (the spec of a real task); the real forms are imported after creating it."""
        meta = EXAMPLES.get(name)
        if meta is None:
            raise HTTPException(404, "Прикладу немає")
        return {**meta, "spec": (EXAMPLES_DIR / f"{name}.yaml").read_text(encoding="utf-8")}

    @api.get("/forms")
    def list_forms(task_id: int | None = None, archived: bool = False, db: Session = Depends(get_db)) -> list[dict[str, Any]]:
        rows = store(db).list(archived=archived)
        if task_id is not None:
            rows = [row for row in rows if (row.data or {}).get("task_id") == task_id]
        return [view(row, with_text=False) for row in rows]

    @api.post("/forms")
    def create_form(body: dict[str, Any], request: Request, db: Session = Depends(get_db),
                    x_aftertime_actor: str | None = Header(default=None)) -> dict[str, Any]:
        data = clean({"title": body.get("title") or "", **body})
        is_session, own = session_task(request, db)
        if is_session and data.get("task_id") is None:
            data["task_id"] = own  # 0.7.0: the agent's mockup belongs to the task of its session
        actor = scoped_actor(request, db, data.get("task_id"), x_aftertime_actor)
        data["status"] = "draft"
        row = store(db).put(new_key(), data, author=actor, note="створено")
        result = view(row)
        result["url"] = _url(ctx.settings(db), row.key)
        return result

    @api.get("/forms/{key}")
    def get_form(key: str, db: Session = Depends(get_db)) -> dict[str, Any]:
        return view(store(db).require(key))

    @api.get("/forms/{key}/agent.md", response_class=PlainTextResponse)
    def get_agent_markdown(key: str, db: Session = Depends(get_db)) -> str:
        return agent_markdown(store(db).require(key), ctx.settings(db))

    @api.get("/forms/{key}/feature", response_class=PlainTextResponse)
    def get_feature(key: str, db: Session = Depends(get_db)) -> str:
        return feature(store(db).require(key))

    @api.put("/forms/{key}")
    def save_form(key: str, body: dict[str, Any], request: Request, db: Session = Depends(get_db),
                  x_aftertime_actor: str | None = Header(default=None)) -> dict[str, Any]:
        records = store(db)
        row = records.require(key)
        current = dict(row.data or {})
        actor = scoped_actor(request, db, current.get("task_id"), x_aftertime_actor)
        data = clean(body, current)
        if actor == "agent" and session_task(request, db)[0]:
            data["task_id"] = current.get("task_id")  # 0.7.0: an agent session does not move a mockup to another task
        note = str(body.get("note") or "") or None
        changed = data.get("text") != current.get("text") or data.get("spec") != current.get("spec")
        if changed and current.get("status") in ("approved", "review"):
            data["status"] = "draft"
            data["decision"] = None
            note = (note + "; " if note else "") + "текст змінено - погодження знято"
        return view(bump(records, key, data, actor, note or "", body.get("expect_version")))

    @api.post("/forms/{key}/status")
    def set_status(key: str, body: dict[str, Any], request: Request, db: Session = Depends(get_db),
                   x_aftertime_actor: str | None = Header(default=None)) -> dict[str, Any]:
        status = str(body.get("status") or "")
        if status not in STATUSES:
            raise HTTPException(422, f"status: один з {', '.join(STATUSES)}")
        records = store(db)
        row = records.require(key)
        data = dict(row.data or {})
        actor = scoped_actor(request, db, data.get("task_id"), x_aftertime_actor)
        if status in PERSON_ONLY and actor != "person":
            raise HTTPException(403, "Погоджує й відхиляє макет лише людина в інтерфейсі Aftertime")
        if not ((data.get("text") or "").strip() or (data.get("spec") or "").strip()) and status != "draft":
            raise HTTPException(422, "Порожній макет не можна передати на погодження")
        data["status"] = status
        data["decision"] = ({"status": status, "by": actor, "at": now(), "comment": str(body.get("comment") or "")[:4000]}
                            if status in PERSON_ONLY else None)
        return view(bump(records, key, data, actor, f"стан: {STATUSES[status]}", body.get("expect_version")))

    @api.post("/forms/{key}/import")
    def import_base(key: str, body: dict[str, Any], request: Request, db: Session = Depends(get_db),
                    x_aftertime_actor: str | None = Header(default=None)) -> dict[str, Any]:
        """Reads the real form from the EDT project on disk (``Form.form``, the reader of the core ``app.forms`` - the same as
        the plugin «EDT (веб)»; 0.7.0) and keeps it in the mockup as the base of ``source: <fqn>``."""
        fqn = str(body.get("fqn") or "").strip()
        if not fqn:
            raise HTTPException(422, "fqn: форма в EDT, напр. DataProcessor.X.Forms.Y або Document.X.Forms.ФормаДокумента")
        x_aftertime_actor = scoped_actor(request, db, (store(db).require(key).data or {}).get("task_id"), x_aftertime_actor)
        try:
            base = formbase.import_form(src_root(db), fqn)  # 0.7.0: from Form.form by app.forms, no EDT-MCP
        except formbase.FormImportError as error:
            raise HTTPException(502, str(error)) from None
        actor = actor_of(x_aftertime_actor)
        records = store(db)
        row = records.require(key)
        data = dict(row.data or {})
        base.update({"imported_at": now(), "imported_by": actor})
        data["bases"] = {**(data.get("bases") or {}), fqn: base}
        data["format"] = 2
        return view(bump(records, key, data, actor, f"імпорт реальної форми {fqn} з EDT"))

    @api.post("/forms/{key}/compile")
    def compile_form(key: str, request: Request, body: dict[str, Any] | None = None, db: Session = Depends(get_db)) -> dict[str, Any]:
        """Forms to draw and run: the text from the body (not saved yet) or the saved one, over the imported bases."""
        row = store(db).require(key)
        data = row.data or {}
        scoped_actor(request, db, data.get("task_id"), None)
        text = (body or {}).get("spec")
        return spec.compile_spec(data.get("spec") or "" if text is None else str(text), data.get("bases") or {})

    @api.post("/forms/{key}/tests")
    def save_tests(key: str, body: dict[str, Any], request: Request, db: Session = Depends(get_db),
                   x_aftertime_actor: str | None = Header(default=None)) -> dict[str, Any]:
        """Results of the scenarios run on the «Тестування» tab (by a person or an agent)."""
        results = body.get("results")
        if not isinstance(results, list):
            raise HTTPException(422, "results: список {name, ok, error?}")
        records = store(db)
        row = records.require(key)
        data = dict(row.data or {})
        actor = scoped_actor(request, db, data.get("task_id"), x_aftertime_actor)
        clean_results = [{"name": str(item.get("name") or "")[:300], "ok": bool(item.get("ok")), "error": str(item.get("error") or "")[:1000],
                          "steps": int(item.get("steps") or 0)} for item in results[:200] if isinstance(item, dict)]
        data["tests"] = {"at": now(), "by": actor, "version": row.version, "results": clean_results,
                         "passed": sum(1 for item in clean_results if item["ok"]), "total": len(clean_results)}
        passed = data["tests"]["passed"]
        return view(bump(records, key, data, actor, f"сценарії: {passed} з {len(clean_results)}"))

    @api.post("/forms/{key}/verify")
    def verify_form(key: str, request: Request, db: Session = Depends(get_db),
                    x_aftertime_actor: str | None = Header(default=None)) -> dict[str, Any]:
        """After the implementation: reads every source form from EDT again and compares it with the expected one."""
        records = store(db)
        row = records.require(key)
        data = dict(row.data or {})
        actor = scoped_actor(request, db, data.get("task_id"), x_aftertime_actor)
        compiled = spec.compile_spec(data.get("spec") or "", data.get("bases") or {})
        parsed, _ = spec.load(data.get("spec") or "")
        sources = {str(form.get("id")): form for form in parsed.get("forms") or [] if isinstance(form, dict)}
        forms = []
        for expected in compiled["forms"]:
            source = sources.get(str(expected["id"])) or {}
            fqn = source.get("implementation") or expected.get("source")
            if not fqn:
                forms.append({"id": expected["id"], "error": "нова форма: вкажіть implementation: <FQN форми в EDT> у специфікації"})
                continue
            try:
                real = formbase.import_form(src_root(db), fqn)  # 0.7.0: the same reader as the import
            except formbase.FormImportError as error:
                forms.append({"id": expected["id"], "fqn": fqn, "error": str(error)})
                continue
            # a new form has every element marked «added» (spec.expected_form): all of them must exist in the implementation
            forms.append({"id": expected["id"], "fqn": fqn, "report": spec.verify(expected, real)})
        data["verification"] = {"at": now(), "by": actor, "version": row.version, "forms": forms,
                                "ok": bool(forms) and all((form.get("report") or {}).get("ok") for form in forms)}
        row = bump(records, key, data, actor, "перевірка реалізації: " + ("відповідає" if data["verification"]["ok"] else "є розбіжності"))
        return view(row)

    @api.get("/forms/{key}/history")
    def history(key: str, db: Session = Depends(get_db)) -> list[dict[str, Any]]:
        return [{"version": item["version"], "author": item["author"], "note": item["note"], "created_at": item["created_at"],
                 "status": (item["data"] or {}).get("status"), "title": (item["data"] or {}).get("title"),
                 "text": (item["data"] or {}).get("text", ""), "spec": (item["data"] or {}).get("spec", "")} for item in store(db).history(key)]

    @api.delete("/forms/{key}")
    def archive(key: str, db: Session = Depends(get_db), x_aftertime_actor: str | None = Header(default=None)) -> dict[str, Any]:
        return view(store(db).archive(key, author=actor_of(x_aftertime_actor)))

    @api.post("/forms/{key}/restore")
    def restore(key: str, db: Session = Depends(get_db), x_aftertime_actor: str | None = Header(default=None)) -> dict[str, Any]:
        return view(store(db).archive(key, author=actor_of(x_aftertime_actor), archived=False))

    return api


def _url(settings: dict[str, Any], key: str) -> str:
    ui = str(settings.get("ui_base") or "").rstrip("/")
    return f"{ui}/#/dev/mockups/forms/{key}" if ui else ""
