"""1.90.0: documentation of blocks of contours written from the interface into the folder of the vault setting."""

import base64

import httpx as vault_httpx

from fastapi import FastAPI
from fastapi.testclient import TestClient

from app.db import get_db
from app.plugins.builtin.vault import backend as vault


class Ctx:
    id = "vault-test"

    def __init__(self, root):
        self.root = root

    def settings(self, _db):
        return {"root": str(self.root), "blocks_folder": "Architecture/ski_hire", "max_upload_mb": 1, "rescan_seconds": 3600, "exclude": ".git"}


def client(tmp_path):
    app = FastAPI()
    app.include_router(vault.router(Ctx(tmp_path)), prefix="/v")
    app.dependency_overrides[get_db] = lambda: None
    return TestClient(app)


def test_file_and_note_of_a_block(tmp_path):
    api = client(tmp_path)
    config = api.get("/v/blocks/config").json()
    assert config["folder"] == "Architecture/ski_hire" and config["writable"] and ".pdf" in config["accept"]
    pdf = base64.b64encode(b"%PDF-1.4 test").decode()
    first = api.post("/v/blocks/upload", json={"environment": "prod", "element": "pos", "name": "інструкція POS.pdf", "content": pdf})
    assert first.status_code == 200, first.text
    assert first.json()["path"] == "Architecture/ski_hire/prod/pos/інструкція POS.pdf"
    assert (tmp_path / "Architecture/ski_hire/prod/pos/інструкція POS.pdf").read_bytes() == b"%PDF-1.4 test"
    again = api.post("/v/blocks/upload", json={"environment": "prod", "element": "pos", "name": "інструкція POS.pdf", "content": pdf}).json()
    assert again["path"].endswith("інструкція POS (2).pdf")                       # never overwrites
    assert api.get("/v/file", params={"path": first.json()["path"]}).status_code in (200, 503)
    note = api.post("/v/blocks/note", json={"environment": "prod", "element": "pos", "title": "Як закрити день", "markdown": "Кроки…"}).json()
    assert note["path"] == "Architecture/ski_hire/prod/pos/Як закрити день.md"
    assert (tmp_path / note["path"]).read_text(encoding="utf-8").startswith("# Як закрити день")
    fresh = vault.fresh_note(vault.Vault(tmp_path, {".git"}, 2048 * 1024), note["path"])   # readable before the index has it
    assert fresh and fresh["title"] == "Як закрити день" and "Кроки" in fresh["markdown"]


def test_blocks_are_kept_inside_their_folder(tmp_path):
    api = client(tmp_path)
    pdf = base64.b64encode(b"%PDF").decode()
    assert api.post("/v/blocks/upload", json={"environment": "../x", "element": "pos", "name": "a.pdf", "content": pdf}).status_code == 400
    assert api.post("/v/blocks/upload", json={"environment": "prod", "element": "pos", "name": "a.exe", "content": pdf}).status_code == 400
    sneaky = api.post("/v/blocks/upload", json={"environment": "prod", "element": "pos", "name": "../../evil.pdf", "content": pdf}).json()
    assert sneaky["path"] == "Architecture/ski_hire/prod/pos/evil.pdf"                # the name loses its folders
    big = base64.b64encode(b"0" * (1024 * 1024 + 1)).decode()
    assert api.post("/v/blocks/upload", json={"environment": "prod", "element": "pos", "name": "big.pdf", "content": big}).status_code == 413
    assert api.post("/v/blocks/note", json={"environment": "prod", "element": "pos", "title": "", "markdown": "x"}).status_code == 400
    assert vault.clean_name('a<b>:"c|d?.md') == "a_b___c_d_.md"


def test_files_and_fresh_notes_open_while_indexing(tmp_path, monkeypatch):
    """1.90.0: right after a restart the index is not ready (503) - a file and a just written note still open."""
    api = client(tmp_path)
    note = api.post("/v/blocks/note", json={"environment": "dev", "element": "crm", "title": "N", "markdown": "text"}).json()
    (tmp_path / "Architecture/ski_hire/dev/crm/a.pdf").write_bytes(b"%PDF-1.4")

    def busy(*_args, **_kwargs):
        raise vault.HTTPException(503, "Документація індексується")

    monkeypatch.setattr(vault.Indexer, "get", busy)
    busy_api = client(tmp_path)
    assert busy_api.get("/v/note", params={"path": note["path"]}).json()["markdown"].endswith("text")
    pdf = busy_api.get("/v/file", params={"path": "Architecture/ski_hire/dev/crm/a.pdf"})
    assert pdf.status_code == 200 and pdf.content == b"%PDF-1.4"
    assert busy_api.get("/v/note", params={"path": "Architecture/ski_hire/dev/crm/none.md"}).status_code == 503


def test_index_of_block_documentation(tmp_path, monkeypatch):
    """1.93.0: the index of the documentation of blocks and the paragraph for agents."""
    blocks = [{"contour": "prod", "contour_title": "PROD", "collection": "systems", "id": "sms", "name": "SMS-провайдер", "system_type": "sms",
               "host": "https://api.hyber.im", "docs": [{"title": "GMS Hyber API", "target": "https://gms-hyber-api.readthedocs.io/en/latest/chapter2.html"},
                                                         {"title": "Нотатка", "target": "Architecture/ski_hire/prod/sms/SMS.md"}]}]
    text = vault.render_index(blocks, "Architecture/ski_hire")
    assert "## PROD (`prod`)" in text and "### SMS-провайдер (`sms`)" in text and "хост https://api.hyber.im" in text
    assert "- [GMS Hyber API](https://gms-hyber-api.readthedocs.io/en/latest/chapter2.html)" in text
    assert "- [Нотатка](<prod/sms/SMS.md>) - `Architecture/ski_hire/prod/sms/SMS.md`" in text
    monkeypatch.setenv("AFTERTIME_VAULT_DIR", "D:\DEV2\DOCS")
    assert vault.host_path("Architecture/ski_hire/prod/sms/SMS.md") == "D:\DEV2\DOCS\Architecture\ski_hire\prod\sms\SMS.md"
    assert vault.host_path("https://x.ua/a") == "https://x.ua/a"
    monkeypatch.setattr(vault, "block_docs", lambda _db: blocks)
    api = client(tmp_path)
    written = api.post("/v/blocks/index").json()
    assert written["written"] and written["blocks"] == 1 and (tmp_path / "Architecture/ski_hire" / vault.INDEX_NAME).read_text(encoding="utf-8") == text
    assert api.post("/v/blocks/index").json()["written"] is False          # unchanged: not rewritten
    from app.plugins import hooks
    paragraph = dict(hooks._registry["agent_prompt"])["vault-test"] if "vault-test" in dict(hooks._registry["agent_prompt"]) else None
    assert paragraph is not None
    out = paragraph(None, {"contour": "prod"}, {})
    assert "Документація блоків контурів" in out and "SMS-провайдер (sms, хост https://api.hyber.im)" in out and "chapter2.html" in out


# ---------------------------------------------------------------- 1.94.0: local copies of documents given by links

PAGE = """<html><head><title>Single messages sending — GMS</title><script>var x=1;</script></head><body>
<nav>menu <a href="/x">x</a></nav>
<div role="main"><h1>Single messages sending</h1><p>Send an <b>SMS</b> with <code>POST</code> to
<a href="chapter8.html">parameters</a>.</p><ul><li>phone_number</li><li>channels</li></ul>
<pre>{"phone_number": 380961111111}</pre>
<table><tr><th>Field</th><th>Type</th></tr><tr><td>ttl</td><td>int</td></tr></table></div>
<footer>© GMS</footer></body></html>"""


def test_copy_of_a_page_is_markdown_with_its_source():
    from app.plugins.builtin.vault import mirror

    def handler(request):
        if request.url.path.endswith("/old.html"):
            return vault_httpx.Response(301, headers={"location": "/en/latest/chapter2.html"})
        if request.url.path.endswith(".pdf"):
            return vault_httpx.Response(200, content=b"%PDF-1.7 doc", headers={"content-type": "application/pdf"})
        if request.url.path.endswith(".zip"):
            return vault_httpx.Response(200, content=b"PK", headers={"content-type": "application/zip"})
        return vault_httpx.Response(200, text=PAGE, headers={"content-type": "text/html; charset=utf-8"})

    transport = vault_httpx.MockTransport(handler)
    copy = mirror.copy_document("https://gms-hyber-api.readthedocs.io/en/latest/old.html", "", transport)
    text = copy["content"].decode("utf-8")
    assert copy["suffix"] == ".md" and copy["title"] == "Single messages sending — GMS"
    assert "source: https://gms-hyber-api.readthedocs.io/en/latest/old.html" in text and "Оригінал:" in text
    assert "# Single messages sending" in text and "**SMS**" in text and "`POST`" in text
    assert "[parameters](https://gms-hyber-api.readthedocs.io/en/latest/chapter8.html)" in text   # links absolute
    assert "- phone_number" in text and '{"phone_number": 380961111111}' in text and "| ttl | int |" in text
    assert "var x" not in text and "menu" not in text and "© GMS" not in text                     # only the main part
    assert mirror.copy_document("https://x.ua/doc.pdf", "PDF", transport)["suffix"] == ".pdf"
    try:
        mirror.copy_document("https://x.ua/a.zip", "", transport)
        raise AssertionError("zip must not be copied")
    except mirror.CopyError:
        pass
    assert mirror.file_stem("https://gms-hyber-api.readthedocs.io/en/latest/chapter2.html") == "gms-hyber-api.readthedocs.io - chapter2"


def test_copy_never_reaches_internal_addresses():
    from app.plugins.builtin.vault import mirror

    for url in ("http://127.0.0.1:8000/api", "http://10.1.2.3/", "http://192.168.180.252/", "http://localhost/", "file:///etc/passwd"):
        try:
            mirror.check_public(url)
            raise AssertionError(f"{url} must be refused")
        except mirror.CopyError:
            pass


def test_copy_route_writes_next_to_the_block_and_the_index_shows_it(tmp_path, monkeypatch):
    from app.plugins.builtin.vault import mirror

    monkeypatch.setattr(mirror, "copy_site", lambda url, title="", transport=None, max_pages=80: {"kind": "file", "suffix": ".md", "content": b"# copy", "title": "T", "copied_at": "2026-12-03T22:00:00+00:00"})
    api = client(tmp_path)
    answer = api.post("/v/blocks/copy", json={"environment": "prod", "element": "sms", "url": "https://gms-hyber-api.readthedocs.io/en/latest/chapter2.html"}).json()
    assert answer["path"] == "Architecture/ski_hire/prod/sms/копії/gms-hyber-api.readthedocs.io - chapter2.md" and answer["copied_at"].startswith("2026-12-03")
    assert (tmp_path / answer["path"]).read_bytes() == b"# copy"
    blocks = [{"contour": "prod", "contour_title": "PROD", "collection": "systems", "id": "sms", "name": "SMS", "system_type": "sms", "host": "",
               "docs": [{"title": "API", "target": "https://h/x.html", "copy": answer["path"], "copied_at": "2026-12-03"},
                        {"title": "Only link", "target": "https://h/y.html", "copy": "", "copied_at": ""}]}]
    text = vault.render_index(blocks, "Architecture/ski_hire")
    assert "- [API](<prod/sms/копії/gms-hyber-api.readthedocs.io - chapter2.md>) - локальна копія" in text and "[оригінал](https://h/x.html)" in text
    assert "- [Only link](https://h/y.html) - лише посилання (локальної копії немає)" in text



SITE = {
    "/en/latest/": """<html><head><title>GMS docs</title></head><body><nav><a href="chapter2.html">2</a> <a href="chapter8.html">8</a>
<a href="genindex.html">index</a> <a href="_static/x.css">css</a> <a href="https://other.io/x.html">other</a></nav>
<div role="main"><h1>GMS API<a class="headerlink" href="#gms" title="Permalink">¶</a></h1><p>Start.</p></div></body></html>""",
    "/en/latest/chapter2.html": """<html><head><title>Single — GMS</title></head><body><nav><a href="index.html">home</a></nav>
<div role="main"><section id="single"><h1>Single<a class="headerlink" href="#single">¶</a></h1>
<p>See <a href="chapter8.html#channels">channels</a> and <a href="https://other.io/x.html">other</a>.</p>
<img src="_images/scheme.png" alt="scheme"><div class="highlight-json notranslate"><div class="highlight"><pre>{"a": 1}</pre></div></div>
</section></div></body></html>""",
    "/en/latest/chapter8.html": """<html><head><title>Params — GMS</title></head><body><div role="main"><h1>Params</h1>
<h2 id="channels">Channels<a class="headerlink" href="#channels">¶</a></h2><p>Back to <a href="chapter2.html">single</a>.</p></div></body></html>""",
}


def test_copy_of_a_page_brings_its_whole_section_with_local_links():
    from app.plugins.builtin.vault import mirror

    seen = []

    def handler(request):
        seen.append(request.url.path)
        if request.url.path == "/en/latest/_images/scheme.png":
            return vault_httpx.Response(200, content=b"\x89PNG", headers={"content-type": "image/png"})
        page = SITE.get(request.url.path)
        return vault_httpx.Response(200, text=page, headers={"content-type": "text/html"}) if page else vault_httpx.Response(404)

    copy = mirror.copy_site("https://gms-hyber-api.readthedocs.io/en/latest/chapter2.html", "Відправка", vault_httpx.MockTransport(handler))
    assert copy["kind"] == "site" and copy["folder"] == "gms-hyber-api.readthedocs.io_en_latest" and copy["start"] == "chapter2.md"
    assert [page["path"] for page in copy["manifest"]["pages"]] == ["index.md", "chapter2.md", "chapter8.md"]   # the order of the site
    assert not any("genindex" in path or "_static" in path for path in seen) and "/x.html" not in seen       # only pages of the section
    single = copy["files"]["chapter2.md"].decode("utf-8")
    assert single.startswith('---\ntitle: "Відправка"') and "\n# Single\n\n> Локальна копія" in single and "¶" not in single
    assert "[channels](chapter8.md#channels)" in single and "[other](https://other.io/x.html)" in single
    assert "![scheme](_img/scheme.png)" in single and copy["files"]["_img/scheme.png"] == b"\x89PNG"
    assert '```json\n{"a": 1}\n```' in single
    assert "[single](chapter2.md)" in copy["files"]["chapter8.md"].decode("utf-8")
    assert "## Channels" in copy["files"]["chapter8.md"].decode("utf-8") and "¶" not in copy["files"]["index.md"].decode("utf-8")


def test_site_copy_route_writes_the_section_and_lists_its_pages(tmp_path, monkeypatch):
    from app.plugins.builtin.vault import mirror

    def fake(url, title="", transport=None, max_pages=80):
        return {"kind": "site", "folder": "h.io_docs", "start": "a.md", "title": "A", "copied_at": "2026-12-03T23:00:00+00:00",
                "files": {"a.md": b"# A", "sub/b.md": b"# B"},
                "manifest": {"source": "https://h.io/docs/", "pages": [{"path": "a.md", "title": "A", "url": "https://h.io/docs/a.html"},
                                                                   {"path": "sub/b.md", "title": "B", "url": "https://h.io/docs/sub/b.html"}], "skipped": []}}

    monkeypatch.setattr(mirror, "copy_site", fake)
    api = client(tmp_path)
    folder = tmp_path / "Architecture/ski_hire/prod/sms/копії/h.io_docs"
    folder.mkdir(parents=True)
    (folder / "gone.md").write_text("old", encoding="utf-8")
    (folder / "_site.json").write_text('{"pages": [{"path": "gone.md"}], "files": ["gone.md"]}', encoding="utf-8")
    (folder / "mine.md").write_text("not of the copy", encoding="utf-8")
    answer = api.post("/v/blocks/copy", json={"environment": "prod", "element": "sms", "url": "https://h.io/docs/a.html"}).json()
    assert answer["path"] == "Architecture/ski_hire/prod/sms/копії/h.io_docs/a.md" and answer["pages"] == 2
    assert (folder / "sub/b.md").read_bytes() == b"# B" and not (folder / "gone.md").exists() and (folder / "mine.md").exists()
    site = api.get("/v/blocks/site", params={"path": "Architecture/ski_hire/prod/sms/копії/h.io_docs/sub/b.md"}).json()
    assert site["folder"] == "Architecture/ski_hire/prod/sms/копії/h.io_docs"
    assert [page["path"] for page in site["pages"]] == ["Architecture/ski_hire/prod/sms/копії/h.io_docs/a.md", "Architecture/ski_hire/prod/sms/копії/h.io_docs/sub/b.md"]
    assert api.get("/v/blocks/site", params={"path": "Architecture/ski_hire/prod/sms/x.md"}).json()["pages"] == []
