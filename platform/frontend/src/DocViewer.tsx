import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type MouseEvent as ReactMouseEvent } from "react";
import { createPortal } from "react-dom";
import { request, type Row } from "./api";
import { renderNote } from "./plugins/vaultMarkdown";
import "./plugins/plugins.css";

/**
 * 1.88.0: the documentation of a block of a contour in a window over the diagram (the «📄 Документація» button). A
 * document is a note of «Документація» (a `.md` path of the vault), a file of the vault (PDF, picture) or a link.
 *
 * 1.96.0: one viewer for every kind of documentation, laid out like documentation sites (MkDocs Material, Docusaurus):
 * the documents of the block and the pages of a copied site section on the left, the page in a reading column, «На цій
 * сторінці» (headings of the page, the current one marked while scrolling) on the right, search in the page, links
 * between notes and copied pages open inside the viewer (← back), every copy has its «↗ оригінал». The window is drawn
 * over the whole page (a portal) and never grows wider than the screen.
 */
const API = import.meta.env.VITE_API_URL || "/api/v1";
const fileUrl = (path: string) => `${API}/plugins/vault/file?path=${encodeURIComponent(path)}`;
const isLink = (target: string) => /^https?:\/\//i.test(target);
type Kind = "link" | "note" | "pdf" | "image" | "file";
const kindOf = (target: string): Kind =>
  isLink(target) ? "link" : /\.md$/i.test(target) ? "note" : /\.pdf$/i.test(target) ? "pdf" : /\.(png|jpe?g|gif|svg|webp|bmp)$/i.test(target) ? "image" : "file";
const MDLINK = /(!?)\[([^\]]*)\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g;
const slug = (text: string) => text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-+|-+$/g, "");

/** Relative links of a note the index has not resolved yet (a copy made a moment ago): resolved by its folder. */
function withLocalLinks(markdown: string, path: string, links: Row[]): Row[] {
  const known = new Set(links.map((link) => link.raw));
  const folder = path.split("/").slice(0, -1);
  const extra: Row[] = [];
  for (const match of markdown.matchAll(MDLINK)) {
    const [raw, , text, href] = match;
    if (known.has(raw) || /^[a-z][a-z0-9+.-]*:/i.test(href) || href.startsWith("#")) continue;
    const [file, heading = ""] = href.split("#");
    const parts = [...folder];
    for (const part of decodeURIComponent(file).split("/")) {
      if (part === "..") parts.pop(); else if (part && part !== ".") parts.push(part);
    }
    const target = parts.join("/");
    extra.push({ raw, text, heading, target, kind: /\.md$/i.test(target) ? "note" : "attachment" });
    known.add(raw);
  }
  return [...links, ...extra];
}

type Page = { target: string; title: string; original: string; copiedAt: string };
type Heading = { id: string; text: string; level: number };

export function DocViewer({ title, docs, onClose }: { title: string; docs: Row[]; onClose: () => void }) {
  const [index, setIndex] = useState(0);
  const [history, setHistory] = useState<Page[]>([]);      // pages opened by links inside the viewer
  const [note, setNote] = useState<Row | null>(null);
  const [problem, setProblem] = useState("");
  const [waiting, setWaiting] = useState(false);
  const [site, setSite] = useState<Row | null>(null);
  const [headings, setHeadings] = useState<Heading[]>([]);
  const [current, setCurrent] = useState("");
  const [query, setQuery] = useState("");
  const [hits, setHits] = useState({ count: 0, at: 0 });
  const [menu, setMenu] = useState(true);
  const [anchor, setAnchor] = useState("");
  const body = useRef<HTMLDivElement>(null);
  const article = useRef<HTMLDivElement>(null);

  const doc = docs[Math.min(index, docs.length - 1)];
  // 1.94.0: a link with a local copy opens the copy; «↗ оригінал» leads to the site
  const base: Page | null = doc ? (() => {
    const original = String(doc.target || "");
    return { target: isLink(original) && doc.copy ? String(doc.copy) : original, title: String(doc.title || original), original: isLink(original) ? original : "", copiedAt: String(doc.copied_at || "") };
  })() : null;
  const page = history.length ? history[history.length - 1] : base;
  const target = page?.target || "";
  const kind = kindOf(target);
  const source = String(note?.frontmatter?.source || "") || page?.original || "";
  const copied = String(note?.frontmatter?.copied || "") || page?.copiedAt || "";

  const choose = (at: number) => { setIndex(at); setHistory([]); setAnchor(""); };
  const openPage = useCallback((next: Page, heading = "") => { setHistory((items) => [...items, next]); setAnchor(heading); }, []);

  useEffect(() => {
    const key = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "f" && kindOf(target) === "note") {
        event.preventDefault();
        document.querySelector<HTMLInputElement>(".doc-viewer-search input")?.focus();
      }
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [onClose, target]);

  useEffect(() => {
    setNote(null); setProblem(""); setWaiting(false); setHeadings([]);
    if (kind !== "note") return;
    // 1.88.1: after a restart «Документація» indexes the folder (up to a minute or two): wait and ask again, do not fail
    let alive = true, timer: number | undefined;
    const started = Date.now();
    const load = () => request<Row>(`/plugins/vault/note?path=${encodeURIComponent(target)}`).then((row) => { if (alive) { setWaiting(false); setNote(row); } })
      .catch((error) => {
        if (!alive) return;
        const text = String(error.message || error);
        if (/індексується/i.test(text) && Date.now() - started < 180_000) { setWaiting(true); timer = window.setTimeout(load, 4000); return; }
        setWaiting(false);
        setProblem(`Нотатку не відкрито (${text}). Чи ввімкнено плагін «Документація» і чи є файл ${target}?`);
      });
    load();
    return () => { alive = false; window.clearTimeout(timer); };
  }, [target, kind]);

  // the pages of a copied site section the note belongs to
  useEffect(() => {
    if (kind !== "note") { setSite(null); return; }
    if (site && (site.pages || []).some((item: Row) => item.path === target)) return;
    let alive = true;
    request<Row>(`/plugins/vault/blocks/site?path=${encodeURIComponent(target)}`).then((row) => { if (alive) setSite((row.pages || []).length ? row : null); }).catch(() => alive && setSite(null));
    return () => { alive = false; };
  }, [target, kind]); // eslint-disable-line react-hooks/exhaustive-deps

  const html = useMemo(() => (note ? renderNote(String(note.markdown || ""), withLocalLinks(String(note.markdown || ""), String(note.path || target), note.links || []), fileUrl) : ""), [note, target]);

  // the page: its html, ids of headings, the outline
  useLayoutEffect(() => {
    const root = article.current;
    if (!root) return;
    root.innerHTML = html;
    const used = new Set<string>();
    const found: Heading[] = [];
    root.querySelectorAll<HTMLElement>("h1, h2, h3, h4").forEach((element) => {
      let id = slug(element.textContent || "") || "section";
      for (let n = 2; used.has(id); n++) id = `${slug(element.textContent || "")}-${n}`;
      used.add(id);
      element.id = `doc-${id}`;
      if (element.tagName !== "H1") found.push({ id: element.id, text: element.textContent || "", level: Number(element.tagName[1]) });
    });
    setHeadings(found);
    setHits({ count: 0, at: 0 });
    if (body.current) body.current.scrollTop = 0;
  }, [html]);

  const scrollToHeading = useCallback((heading: string) => {
    const root = article.current;
    if (!root || !heading) return;
    const wanted = slug(decodeURIComponent(heading));
    const element = [...root.querySelectorAll<HTMLElement>("h1, h2, h3, h4, h5, h6")]
      .find((item) => item.id === `doc-${wanted}` || slug(item.dataset.heading || item.textContent || "") === wanted);
    element?.scrollIntoView({ block: "start" });
  }, []);
  useEffect(() => { if (anchor && html) { scrollToHeading(anchor); setAnchor(""); } }, [anchor, html, scrollToHeading]);

  // search in the page: every match marked, Enter - the next one
  useEffect(() => {
    const root = article.current;
    if (!root) return;
    root.querySelectorAll("mark.doc-hit").forEach((mark) => mark.replaceWith(document.createTextNode(mark.textContent || "")));
    root.normalize();
    const words = query.trim().toLowerCase();
    if (words.length < 2) { setHits({ count: 0, at: 0 }); return; }
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    const nodes: Text[] = [];
    for (let node = walker.nextNode(); node; node = walker.nextNode()) nodes.push(node as Text);
    let count = 0;
    for (const node of nodes) {
      const text = node.data, lower = text.toLowerCase();
      let at = lower.indexOf(words);
      if (at < 0) continue;
      const fragment = document.createDocumentFragment();
      let last = 0;
      while (at >= 0) {
        fragment.append(text.slice(last, at));
        const mark = document.createElement("mark");
        mark.className = "doc-hit";
        mark.textContent = text.slice(at, at + words.length);
        fragment.append(mark);
        count++;
        last = at + words.length;
        at = lower.indexOf(words, last);
      }
      fragment.append(text.slice(last));
      node.replaceWith(fragment);
    }
    setHits({ count, at: count ? 1 : 0 });
  }, [query, html]);
  useEffect(() => {
    const marks = article.current?.querySelectorAll<HTMLElement>("mark.doc-hit") || [];
    marks.forEach((mark, at) => mark.classList.toggle("on", at === hits.at - 1));
    marks[hits.at - 1]?.scrollIntoView({ block: "center" });
  }, [hits]);
  const step = (by: number) => setHits((value) => (value.count ? { ...value, at: ((value.at - 1 + by + value.count) % value.count) + 1 } : value));

  // the heading being read (scrollspy)
  const spy = () => {
    const box = body.current;
    if (!box || !headings.length) return;
    const top = box.getBoundingClientRect().top + 80;
    let active = headings[0].id;
    for (const heading of headings) {
      const element = document.getElementById(heading.id);
      if (element && element.getBoundingClientRect().top <= top) active = heading.id;
    }
    setCurrent(active);
  };
  useEffect(spy, [headings]); // eslint-disable-line react-hooks/exhaustive-deps

  // links inside the page: notes and copied pages open here, anchors scroll
  const click = (event: ReactMouseEvent) => {
    const link = (event.target as HTMLElement).closest("a") as HTMLAnchorElement | null;
    if (!link) return;
    if (link.dataset.note) {
      event.preventDefault();
      openPage({ target: link.dataset.note, title: link.textContent || link.dataset.note, original: "", copiedAt: "" }, link.dataset.heading || "");
    } else if (link.classList.contains("vault-anchor")) {
      event.preventDefault();
      scrollToHeading(link.dataset.heading || "");
    }
  };

  if (!doc || !page) return null;
  const open = kind === "link" ? target : kind === "note" ? `#/dev/vault/notes/${encodeURIComponent(target)}` : fileUrl(target);
  const sitePages: Row[] = site?.pages || [];
  // the common tail of the titles of a site («… — JSON V2 Protocol 2.4 documentation») stays out of the menu
  const tails = sitePages.map((item) => String(item.title || "").match(/\s[—|-]\s[^—|]+$/)?.[0] || "");
  const tail = sitePages.length > 1 && tails.every((item) => item && item === tails[0]) ? tails[0] : "";
  const shortTitle = (text: string) => (tail && text.endsWith(tail) ? text.slice(0, -tail.length) : text);
  return createPortal(<div className="doc-viewer-backdrop" onClick={onClose}>
    <div className="doc-viewer" role="dialog" aria-label={`Документація: ${title}`} onClick={(event) => event.stopPropagation()}>
      <div className="doc-viewer-bar">
        <button className="doc-viewer-menu-toggle" onClick={() => setMenu((value) => !value)} aria-pressed={menu} title={menu ? "Сховати перелік документів" : "Показати перелік документів"}>☰</button>
        <b className="doc-viewer-title">📄 {title}</b>
        {history.length > 0 && <button onClick={() => setHistory((items) => items.slice(0, -1))} title="Попередня сторінка">← Назад</button>}
        <span className="ux-spacer" />
        {kind === "note" && <span className="doc-viewer-search">
          <input type="search" value={query} placeholder="Пошук на сторінці (Ctrl+F)" aria-label="Пошук на сторінці"
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={(event) => { if (event.key === "Enter") { event.preventDefault(); step(event.shiftKey ? -1 : 1); } }} />
          {query.trim().length > 1 && <span className="doc-viewer-hits">{hits.count ? `${hits.at}/${hits.count}` : "немає"}</span>}
          {hits.count > 1 && <><button onClick={() => step(-1)} aria-label="Попередній збіг">↑</button><button onClick={() => step(1)} aria-label="Наступний збіг">↓</button></>}
        </span>}
        {source && <a className="doc-viewer-original" href={source} target="_blank" rel="noreferrer"
          title={copied ? `Локальна копія від ${copied.slice(0, 10)}; відкрити оригінал на сайті` : "Відкрити оригінал на сайті"}>↗ Оригінал</a>}
        <a href={open} target={kind === "note" ? undefined : "_blank"} rel="noreferrer" title="Відкрити окремо">↗ Окремо</a>
        <button onClick={onClose} aria-label="Закрити документацію">✕</button>
      </div>
      <div className={`doc-viewer-main${menu ? "" : " no-menu"}`}>
        {menu && <nav className="doc-viewer-nav" aria-label="Документи блоку">
          <h4>Документи блоку</h4>
          <ul>{docs.map((item, at) => {
            const isOn = at === index && !history.length;
            const linkOnly = isLink(String(item.target || "")) && !item.copy;
            return <li key={at}><button className={isOn ? "on" : ""} aria-current={isOn ? "page" : undefined} onClick={() => choose(at)}
              title={String(item.target || "")}>
              <span className="doc-viewer-icon">{linkOnly ? "🔗" : /\.pdf$/i.test(String(item.copy || item.target)) ? "📕" : item.copy ? "📥" : "📄"}</span>
              {item.title || item.target}</button></li>;
          })}</ul>
          {sitePages.length > 0 && <>
            <h4 title={String(site?.source || "")}>Сторінки сайту <small>(копія {String(site?.copied_at || "").slice(0, 10)})</small></h4>
            <ul className="doc-viewer-site">{sitePages.map((item) =>
              <li key={item.path}><button className={item.path === target ? "on" : ""} aria-current={item.path === target ? "page" : undefined}
                onClick={() => item.path !== target && openPage({ target: item.path, title: item.title, original: item.url || "", copiedAt: String(site?.copied_at || "") })}
                title={item.url}>{shortTitle(String(item.title))}</button></li>)}</ul>
          </>}
        </nav>}
        <div className="doc-viewer-body" ref={body} onScroll={spy}>
          {problem ? <p className="bad doc-viewer-pad">{problem}</p>
            : kind === "note" ? <>
              {!note && <p className="muted doc-viewer-pad">{waiting ? "«Документація» індексує теку після перезапуску - нотатка відкриється, щойно індекс буде готовий…" : "Завантаження…"}</p>}
              <article className="vault-body doc-viewer-article" ref={article} onClick={click} hidden={!note} />
            </>
            : kind === "pdf" ? <iframe className="doc-viewer-frame" src={`${fileUrl(target)}#view=FitH`} title={page.title} />
            : kind === "image" ? <img className="doc-viewer-image" src={fileUrl(target)} alt={page.title} />
            : kind === "link" ? <div className="doc-viewer-pad"><p>Локальної копії немає. Зовнішній документ відкривається в новій вкладці (сайти часто забороняють показ у вікні іншого сайту); копію робить кнопка «📥» у властивостях блоку.</p>
              <a className="primary-link" href={target} target="_blank" rel="noreferrer">↗ {page.title}</a></div>
            : <p className="doc-viewer-pad">Файл <a href={fileUrl(target)} target="_blank" rel="noreferrer">{target}</a> - відкрийте окремо.</p>}
        </div>
        {kind === "note" && headings.length > 1 && <nav className="doc-viewer-toc" aria-label="На цій сторінці">
          <h4>На цій сторінці</h4>
          <ul>{headings.map((heading) =>
            <li key={heading.id} className={`level-${heading.level}${heading.id === current ? " on" : ""}`}>
              <a href={`#${heading.id}`} onClick={(event) => { event.preventDefault(); document.getElementById(heading.id)?.scrollIntoView({ block: "start" }); }}>{heading.text}</a>
            </li>)}</ul>
        </nav>}
      </div>
    </div>
  </div>, document.body);
}
