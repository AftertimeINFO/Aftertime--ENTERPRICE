"""1.94.0: a local copy of a document given by a link (the documentation of a block of a contour).

1.96.0: the copy of a page is the copy of its whole section of the site (``copy_site``): every page under the folder
of the link (``…/en/latest/`` for ``…/en/latest/chapter2.html``) found through the links of the pages (the menu of the
site included), with links between the pages turned into links between the local copies, pictures of the site saved
next to them, code blocks with their language, and the ``¶`` anchors of the headings dropped. ``_site.json`` of the
folder lists the pages in the order of the site.

A page of a public site is fetched by the API (only public addresses: every hop of a redirect is resolved and checked -
no loopback, private, link-local or reserved networks), turned into markdown with the standard library (the main part
of the page: headings, paragraphs, lists, code, tables, links) and kept next to the other documents of the block with
its source and the time of the copy. A PDF stays a PDF. The copy is for reading by people and AI agents without the
network; the link stays the original.
"""

from __future__ import annotations

import ipaddress
import re
import socket
from datetime import UTC, datetime
from html import unescape
from html.parser import HTMLParser
from typing import Any
from urllib.parse import urljoin, urlparse

import httpx

MAX_BYTES = 10 * 1024 * 1024
TIMEOUT = 20.0
SKIP = {"script", "style", "noscript", "svg", "nav", "footer", "header", "form", "button", "iframe", "template"}
BLOCK = {"p", "div", "section", "article", "main", "table", "thead", "tbody", "dl", "blockquote", "figure", "figcaption"}


class CopyError(Exception):
    """The page cannot be copied (address, network, type, size); the text goes to the person."""


def check_public(url: str) -> None:
    parts = urlparse(url)
    if parts.scheme not in ("http", "https") or not parts.hostname:
        raise CopyError("Копія - лише для адрес http(s)://")
    try:
        infos = socket.getaddrinfo(parts.hostname, parts.port or (443 if parts.scheme == "https" else 80), proto=socket.IPPROTO_TCP)
    except OSError as error:
        raise CopyError(f"Адресу {parts.hostname} не знайдено ({type(error).__name__})") from error
    for info in infos:
        address = ipaddress.ip_address(info[4][0])
        if address.is_private or address.is_loopback or address.is_link_local or address.is_reserved or address.is_multicast or address.is_unspecified:
            raise CopyError(f"{parts.hostname} - внутрішня адреса ({address}): копіюються лише публічні сторінки")


def fetch(url: str, transport: httpx.BaseTransport | None = None) -> tuple[str, bytes, str]:
    """(final url, body, content type) - redirects followed by hand, each hop checked."""
    with httpx.Client(timeout=TIMEOUT, follow_redirects=False, transport=transport,
                      headers={"User-Agent": "Aftertime-docs-copy/1.0", "Accept": "text/html,application/pdf;q=0.9,*/*;q=0.5"}) as client:
        for _ in range(6):
            if transport is None:
                check_public(url)
            try:
                with client.stream("GET", url) as response:
                    if response.is_redirect and response.headers.get("location"):
                        url = urljoin(url, response.headers["location"])
                        continue
                    if response.status_code != 200:
                        raise CopyError(f"Сайт відповів {response.status_code}")
                    body = b""
                    for chunk in response.iter_bytes():
                        body += chunk
                        if len(body) > MAX_BYTES:
                            raise CopyError(f"Сторінка більша за {MAX_BYTES // 1024 // 1024} МБ")
                    return url, body, response.headers.get("content-type", "").split(";")[0].strip().lower()
            except httpx.HTTPError as error:
                raise CopyError(f"Сайт недоступний ({type(error).__name__})") from error
    raise CopyError("Забагато переспрямувань")


class _Markdown(HTMLParser):
    """HTML -> markdown, the main part of the page (main / article / [role=main] when there is one)."""

    def __init__(self, base: str, link: Any = None, image: Any = None) -> None:
        super().__init__(convert_charrefs=True)
        self.base = base
        self.link = link or (lambda url: url)          # 1.96.0: absolute url -> href in the copy (a local page or the site)
        self.image = image or (lambda url: None)       # 1.96.0: absolute url of a picture -> local path or None
        self.out: list[str] = []
        self.skip = 0
        self.drop: list[Any] = []                      # 1.96.0: [tag, depth] of an element left out (the ¶ of headings)
        self.lang: list[str] = []
        self.lists: list[list[Any]] = []       # [kind, number]
        self.pre = 0
        self.href: str | None = None
        self.link_text: list[str] = []
        self.title = ""
        self.in_title = False
        self.cells: list[str] | None = None
        self.cell: list[str] | None = None
        self.rows: list[list[str]] = []

    def text(self, value: str) -> None:
        if self.cell is not None:
            self.cell.append(value)
        elif self.href is not None:
            self.link_text.append(value)
        else:
            self.out.append(value)

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        values = dict(attrs)
        if self.drop:
            if tag == self.drop[0]:
                self.drop[1] += 1
            return
        if not self.skip and tag == "a" and "headerlink" in str(values.get("class") or ""):
            self.drop = [tag, 1]
            return
        if self.skip or tag in SKIP:
            self.skip += 1 if tag in SKIP else 0
            return
        if tag == "div":      # the language of a code block: <div class="highlight-json"> around <pre> (Sphinx, readthedocs)
            language = re.search(r"(?:^|\s)highlight-([\w+-]+)", str(values.get("class") or ""))
            self.lang.append(language.group(1) if language and language.group(1) not in ("default", "none", "text") else "")
        if tag == "title":
            self.in_title = True
        elif re.fullmatch(r"h[1-6]", tag):
            self.out.append("\n\n" + "#" * int(tag[1]) + " ")
        elif tag in BLOCK:
            self.out.append("\n\n")
        elif tag == "br":
            self.text("\n")
        elif tag in ("ul", "ol"):
            self.lists.append([tag, 0])
            self.out.append("\n")
        elif tag == "li":
            kind = self.lists[-1] if self.lists else ["ul", 0]
            kind[1] += 1
            self.out.append("\n" + "  " * max(0, len(self.lists) - 1) + (f"{kind[1]}. " if kind[0] == "ol" else "- "))
        elif tag == "pre":
            self.pre += 1
            self.out.append("\n\n```" + (next((item for item in reversed(self.lang) if item), "") if self.pre == 1 else "") + "\n")
        elif tag == "code" and not self.pre:
            self.text("`")
        elif tag in ("strong", "b"):
            self.text("**")
        elif tag in ("em", "i"):
            self.text("*")
        elif tag == "a" and values.get("href") and not str(values["href"]).startswith("#") and self.cell is None:
            self.href = self.link(urljoin(self.base, str(values["href"])))
            self.link_text = []
        elif tag == "tr":
            self.cells = []
        elif tag in ("td", "th"):
            self.cell = []
        elif tag == "img" and values.get("src"):
            local = self.image(urljoin(self.base, str(values["src"])))
            alt = str(values.get("alt") or "").replace("]", "")
            if local:
                self.text(f"![{alt}]({local})")
            elif alt:
                self.text(f"[{alt}]")

    def handle_endtag(self, tag: str) -> None:
        if self.drop:
            if tag == self.drop[0]:
                self.drop[1] -= 1
                if not self.drop[1]:
                    self.drop = []
            return
        if tag in SKIP:
            self.skip = max(0, self.skip - 1)
            return
        if self.skip:
            return
        if tag == "div" and self.lang:
            self.lang.pop()
        if tag == "title":
            self.in_title = False
        elif re.fullmatch(r"h[1-6]", tag):
            self.out.append("\n\n")
        elif tag in ("ul", "ol") and self.lists:
            self.lists.pop()
            self.out.append("\n")
        elif tag == "pre" and self.pre:
            self.pre -= 1
            self.out.append("\n```\n\n")
        elif tag == "code" and not self.pre:
            self.text("`")
        elif tag in ("strong", "b"):
            self.text("**")
        elif tag in ("em", "i"):
            self.text("*")
        elif tag == "a" and self.href is not None:
            label = " ".join("".join(self.link_text).split())
            href, self.href = self.href, None
            self.out.append(f"[{label}]({href})" if label else "")
        elif tag in ("td", "th") and self.cell is not None and self.cells is not None:
            self.cells.append(" ".join("".join(self.cell).split()).replace("|", "\\|"))
            self.cell = None
        elif tag == "tr" and self.cells is not None:
            if self.cells:
                self.rows.append(self.cells)
            self.cells = None
        elif tag == "table" and self.rows:
            width = max(len(row) for row in self.rows)
            rows = [row + [""] * (width - len(row)) for row in self.rows]
            lines = ["| " + " | ".join(rows[0]) + " |", "|" + "---|" * width] + ["| " + " | ".join(row) + " |" for row in rows[1:]]
            self.out.append("\n\n" + "\n".join(lines) + "\n\n")
            self.rows = []

    def handle_data(self, data: str) -> None:
        if self.in_title:
            self.title += data
            return
        if self.skip or self.drop:
            return
        self.text(data if self.pre else re.sub(r"\s+", " ", data))

    def markdown(self) -> str:
        text = "".join(self.out)
        text = re.sub(r"[ \t]+\n", "\n", text)
        text = re.sub(r"\n{3,}", "\n\n", text)
        text = re.sub(r"[ \t]*[¶]+[ \t]*$", "", text, flags=re.M)      # 1.96.0: anchors of headings that came as text
        return text.strip() + "\n"


def main_part(html: str) -> str:
    """The main part of a page when it is marked (readthedocs, most documentation sites), else the body."""
    for pattern in (r'<(div|section)[^>]*role=["\']main["\'][^>]*>', r"<main\b[^>]*>", r"<article\b[^>]*>"):
        found = re.search(pattern, html, re.I)
        if found:
            return html[found.start():]
    body = re.search(r"<body\b[^>]*>", html, re.I)
    return html[body.start():] if body else html


def html_to_markdown(html: str, base: str, link: Any = None, image: Any = None) -> tuple[str, str]:
    """(title, markdown) of a page."""
    title_match = re.search(r"<title[^>]*>(.*?)</title>", html, re.I | re.S)
    title = " ".join(unescape(title_match.group(1)).split()) if title_match else ""
    parser = _Markdown(base, link, image)
    parser.feed(main_part(html))
    parser.close()
    return title, parser.markdown()


def file_stem(url: str) -> str:
    """A readable, stable file name for the copy of a link: host + the last part of the path."""
    parts = urlparse(url)
    tail = [part for part in parts.path.split("/") if part][-1:] or ["index"]
    stem = re.sub(r"\.(html?|php|aspx?)$", "", tail[0], flags=re.I)
    name = f"{parts.hostname or 'site'} - {stem}"
    return re.sub(r"[^\w\s.()\-]", "_", name, flags=re.UNICODE)[:120]


def copy_document(url: str, title: str = "", transport: httpx.BaseTransport | None = None) -> dict[str, Any]:
    """The copy as {"suffix", "content" (bytes), "title", "copied_at"}; markdown gets a header with the source."""
    final, body, kind = fetch(url, transport)
    copied_at = datetime.now(UTC).replace(microsecond=0).isoformat()
    if kind == "application/pdf" or body[:5] == b"%PDF-":
        return {"suffix": ".pdf", "content": body, "title": title, "copied_at": copied_at}
    if kind and not (kind.startswith("text/") or "html" in kind or "xml" in kind):
        raise CopyError(f"Тип {kind} не копіюється (лише сторінки HTML, текст і PDF)")
    html = body.decode("utf-8", errors="replace")
    page_title, markdown = html_to_markdown(html, final)
    name = title or page_title or url
    safe = name.replace('"', "'")
    header = (f'---\ntitle: "{safe}"\nsource: {url}\ncopied: {copied_at}\n---\n'
              f"# {name}\n\n> Локальна копія для читання без мережі. Оригінал: <{url}> · скопійовано {copied_at[:10]}.\n\n")
    return {"suffix": ".md", "content": (header + markdown).encode("utf-8"), "title": name, "copied_at": copied_at}


# ---------------------------------------------------------------------------------------------- 1.96.0: a section of a site
MAX_PAGES = 80
MAX_IMAGES = 150
MAX_TOTAL = 60 * 1024 * 1024
DEADLINE = 150.0
PAGE_EXT = re.compile(r"(\.(html?|php|aspx?))?$", re.I)
NOT_PAGES = {"genindex", "search", "py-modindex", "_sources", "_static", "_images", "_downloads", "_modules"}
IMAGE_EXT = {".png", ".jpg", ".jpeg", ".gif", ".svg", ".webp"}


def scope_of(url: str) -> str:
    """The section of the site a link belongs to: the folder of the page (``/en/latest/`` for ``/en/latest/a.html``)."""
    path = urlparse(url).path or "/"
    parent = path.rstrip("/").rsplit("/", 1)[0] if path.endswith("/") else path.rsplit("/", 1)[0]
    return parent + "/"


def page_key(url: str) -> str:
    """A page without its anchor and query; ``…/index.html`` is its folder."""
    parts = urlparse(url)
    path = re.sub(r"/index\.html?$", "/", parts.path or "/", flags=re.I)
    return f"{parts.scheme}://{parts.netloc}{path}"


def in_scope(url: str, host: str, scope: str) -> bool:
    parts = urlparse(url)
    if parts.scheme not in ("http", "https") or parts.netloc != host or not parts.path.startswith(scope):
        return False
    segments = [segment for segment in parts.path[len(scope):].split("/") if segment]
    if any(segment.split(".")[0] in NOT_PAGES for segment in segments):
        return False
    last = segments[-1] if segments else ""
    return "." not in last or bool(re.search(r"\.(html?|php|aspx?)$", last, re.I))


def local_name(url: str, scope: str) -> str:
    """``…/en/latest/api/send.html`` -> ``api/send.md`` (only letters, digits, «.», «_», «-»: a markdown link takes it as is)."""
    rel = urlparse(url).path[len(scope):]
    if not rel or rel.endswith("/"):
        rel += "index"
    segments = [re.sub(r"[^\w.-]", "_", segment, flags=re.UNICODE) for segment in rel.split("/") if segment]
    segments[-1] = PAGE_EXT.sub("", segments[-1]) or "index"
    return "/".join(segments) + ".md"


def site_folder(url: str) -> str:
    """The folder of the copies of one site section: ``gms-hyber-api.readthedocs.io`` (+ the section when not the root)."""
    parts = urlparse(url)
    section = "_".join(segment for segment in scope_of(url).split("/") if segment)
    return re.sub(r"[^\w.-]", "_", (parts.hostname or "site") + (f"_{section}" if section else ""), flags=re.UNICODE)[:100]


def copy_site(url: str, title: str = "", transport: httpx.BaseTransport | None = None,
              max_pages: int = MAX_PAGES) -> dict[str, Any]:
    """The copy of the section of the site the link belongs to.

    {"kind": "site", "files": {relative path: bytes}, "start": path of the linked page, "title", "copied_at", "manifest"}
    or the copy of one document (a PDF) as ``copy_document`` makes it ({"kind": "file", …}).
    """
    import posixpath
    import time

    started = time.monotonic()
    final, body, kind = fetch(url, transport)
    if kind == "application/pdf" or body[:5] == b"%PDF-" or (kind and not ("html" in kind or kind.startswith("text/"))):
        return {"kind": "file", **copy_document(url, title, transport)}
    host, scope = urlparse(final).netloc, scope_of(final)
    root = f"{urlparse(final).scheme}://{host}{scope}"
    pages: dict[str, str] = {page_key(final): body.decode("utf-8", errors="replace")}
    order = [page_key(final)]
    queue = [page_key(root)] if page_key(root) != page_key(final) else []
    skipped: list[str] = []
    total = len(body)

    def discover(html: str, base: str) -> None:
        for href in re.findall(r"""href\s*=\s*["']([^"'#]+)""", html, re.I):
            target = page_key(urljoin(base, unescape(href.strip())))
            if target not in pages and target not in queue and in_scope(target, host, scope):
                queue.append(target)

    discover(pages[order[0]], final)
    while queue and len(pages) < max_pages and time.monotonic() - started < DEADLINE and total < MAX_TOTAL:
        target = queue.pop(0)
        try:
            got, content, kind = fetch(target, transport)
        except CopyError as error:
            skipped.append(f"{target} ({error})")
            continue
        if page_key(got) in pages or not ("html" in kind or not kind) or not in_scope(got, host, scope):
            continue
        html = content.decode("utf-8", errors="replace")
        pages[page_key(got)] = html
        order.append(page_key(got)) if target != page_key(root) else order.insert(0, page_key(got))
        total += len(content)
        discover(html, got)
    if queue:
        skipped += [f"{item} (ліміт {max_pages} сторінок / {DEADLINE:.0f} с)" for item in queue[:20]]

    names = {key: local_name(key, scope) for key in pages}
    files: dict[str, bytes] = {}
    images: dict[str, str] = {}

    def image_for(page: str) -> Any:
        def save(src: str) -> str | None:
            nonlocal total
            parts = urlparse(src)
            ext = posixpath.splitext(parts.path)[1].lower()
            if parts.netloc != host or ext not in IMAGE_EXT:
                return None
            if src not in images:
                if len(images) >= MAX_IMAGES or total >= MAX_TOTAL or time.monotonic() - started > DEADLINE:
                    return None
                try:
                    _, content, _ = fetch(src, transport)
                except CopyError:
                    return None
                stem = re.sub(r"[^\w.-]", "_", posixpath.basename(parts.path), flags=re.UNICODE) or "image" + ext
                name, number = f"_img/{stem}", 2
                while name in files:
                    name, number = f"_img/{number}-{stem}", number + 1
                files[name], images[src] = content, name
                total += len(content)
            return posixpath.relpath(images[src], posixpath.dirname(names[page]) or ".")
        return save

    def link_for(page: str) -> Any:
        def rewrite(href: str) -> str:
            key, _, anchor = href.partition("#")
            local = names.get(page_key(key)) if key.startswith(("http://", "https://")) else None
            if not local:
                return href
            rel = posixpath.relpath(local, posixpath.dirname(names[page]) or ".")
            return rel + (f"#{anchor}" if anchor else "")
        return rewrite

    copied_at = datetime.now(UTC).replace(microsecond=0).isoformat()
    listed = []
    for key in order:
        page_title, markdown = html_to_markdown(pages[key], key, link_for(key), image_for(key))
        name = (title if key == page_key(final) else "") or page_title or key
        safe = name.replace('"', "'")
        header = (f'---\ntitle: "{safe}"\nsource: {key}\ncopied: {copied_at}\n---\n'
                  + ("" if markdown.startswith("# ") else f"# {name}\n\n")
                  + f"> Локальна копія для читання без мережі. Оригінал: <{key}> · скопійовано {copied_at[:10]}.\n\n")
        if markdown.startswith("# "):     # the heading of the page first, then the note about the copy
            first, _, rest = markdown.partition("\n")
            files[names[key]] = (header.replace("> Локальна", first + "\n\n> Локальна", 1) + rest.lstrip("\n")).encode("utf-8")
        else:
            files[names[key]] = (header + markdown).encode("utf-8")
        listed.append({"path": names[key], "title": page_title or name, "url": key})
    manifest = {"source": root, "start": final, "copied_at": copied_at, "pages": listed, "images": len(images), "skipped": skipped}
    return {"kind": "site", "files": files, "start": names[page_key(final)], "title": title or listed[[item["url"] for item in listed].index(page_key(final))]["title"],
            "copied_at": copied_at, "manifest": manifest, "folder": site_folder(final)}
