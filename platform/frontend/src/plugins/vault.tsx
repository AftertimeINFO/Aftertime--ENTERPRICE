import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Background, Controls, MiniMap, ReactFlow, type Edge, type Node } from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import { request, type Row } from "../api";
import type { PluginViewProps } from "./pluginApi";
import { renderNote } from "./vaultMarkdown";

/** Plugin «Документація» (vault 0.1.0, Aftertime 1.11.0): notes of an Obsidian vault, links, search and graph. */

const STORE = "aftertime.vault-note";
const fileUrl = (path: string) => `${import.meta.env.VITE_API_URL || "/api/v1"}/plugins/vault/file?path=${encodeURIComponent(path)}`;
const when = (seconds: number) => new Date(seconds * 1000).toLocaleString("uk-UA", { dateStyle: "short", timeStyle: "short" });

/** Retries while the server builds the index (503), up to a minute and a half. */
function useIndexed<T>(load: () => Promise<T>, onError: (message: string) => void, deps: unknown[]) {
  const [data, setData] = useState<T | null>(null), [note, setNote] = useState("");
  useEffect(() => {
    let alive = true, tries = 0;
    const attempt = () => load().then((value) => { if (alive) { setData(value); setNote(""); } }).catch((error) => {
      const message = String(error.message || error);
      if (alive && /індексується/.test(message) && tries++ < 30) { setNote(message); window.setTimeout(attempt, 3000); return; }
      if (alive) { setNote(""); onError(message); }
    });
    attempt();
    return () => { alive = false; };
  }, deps); // eslint-disable-line react-hooks/exhaustive-deps
  return { data, note, setData };
}

type TreeNode = { name: string; path: string; folders: Map<string, TreeNode>; notes: Row[] };

function buildTree(notes: Row[]): TreeNode {
  const root: TreeNode = { name: "", path: "", folders: new Map(), notes: [] };
  for (const note of notes) {
    const parts = note.path.split("/");
    let node = root;
    parts.slice(0, -1).forEach((part: string, index: number) => {
      if (!node.folders.has(part)) node.folders.set(part, { name: part, path: parts.slice(0, index + 1).join("/"), folders: new Map(), notes: [] });
      node = node.folders.get(part) as TreeNode;
    });
    node.notes.push(note);
  }
  return root;
}

function Folder({ node, open, toggle, current, pick, depth }: { node: TreeNode; open: Set<string>; toggle: (path: string) => void; current: string; pick: (path: string) => void; depth: number }) {
  return <>
    {[...node.folders.values()].sort((a, b) => a.name.localeCompare(b.name, "uk")).map((folder) => <div key={folder.path}>
      <button className="vault-folder" style={{ paddingLeft: depth * 12 + 6 }} onClick={() => toggle(folder.path)}>{open.has(folder.path) ? "📂" : "📁"} {folder.name}</button>
      {open.has(folder.path) && <Folder node={folder} open={open} toggle={toggle} current={current} pick={pick} depth={depth + 1} />}
    </div>)}
    {node.notes.map((note) => <button key={note.path} className={`vault-file ${note.path === current ? "active" : ""}`} style={{ paddingLeft: depth * 12 + 18 }}
      title={note.path} onClick={() => pick(note.path)}>{note.title}</button>)}
  </>;
}

export function VaultNotesView({ get, onError, state, openView }: PluginViewProps) {
  const [current, setCurrent] = useState<string>(() => { try { return window.localStorage.getItem(STORE) || ""; } catch { return ""; } });
  const [open, setOpen] = useState<Set<string>>(new Set());
  const [query, setQuery] = useState(""), [hits, setHits] = useState<Row[] | null>(null), [reload, setReload] = useState(0);
  const body = useRef<HTMLDivElement>(null);
  const pendingHeading = useRef("");
  const tree = useIndexed(() => get<Row>("/tree"), onError, [get, reload]);
  const notes: Row[] = tree.data?.notes || [];
  const root = useMemo(() => buildTree(notes), [notes]);
  const pick = useCallback((path: string, heading = "") => {
    setCurrent(path);
    try { window.localStorage.setItem(STORE, path); } catch { /* not kept */ }
    setOpen((all) => { const next = new Set(all); const parts = path.split("/"); parts.slice(0, -1).forEach((_, i) => next.add(parts.slice(0, i + 1).join("/"))); return next; });
    pendingHeading.current = heading;
  }, []);
  useEffect(() => { if (state?.path) pick(String(state.path)); }, [state?.at]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (!current && notes.length) pick((notes.find((n) => /readme|index|добро/i.test(n.path)) || notes[0]).path); }, [notes, current, pick]);
  const note = useIndexed(() => current ? get<Row>(`/note?path=${encodeURIComponent(current)}`) : Promise.resolve(null), onError, [get, current, reload]);
  const html = useMemo(() => note.data ? renderNote(note.data.markdown, note.data.links || [], fileUrl) : "", [note.data]);
  useEffect(() => {
    const heading = pendingHeading.current;
    if (!heading || !body.current) return;
    const target = [...body.current.querySelectorAll<HTMLElement>("[data-heading]")].find((item) => item.dataset.heading?.toLowerCase() === heading.toLowerCase() && /^H\d$/.test(item.tagName));
    target?.scrollIntoView({ block: "start" });
    pendingHeading.current = "";
  }, [html]);
  const click = (event: React.MouseEvent) => {
    const link = (event.target as HTMLElement).closest("a") as HTMLAnchorElement | null;
    if (!link) return;
    if (link.dataset.note) { event.preventDefault(); pick(link.dataset.note, link.dataset.heading || ""); }
    else if (link.classList.contains("vault-anchor")) {
      event.preventDefault();
      [...(body.current?.querySelectorAll<HTMLElement>("h1,h2,h3,h4,h5,h6") || [])].find((item) => item.dataset.heading?.toLowerCase() === (link.dataset.heading || "").toLowerCase())?.scrollIntoView({ block: "start" });
    }
  };
  const search = (event: React.FormEvent) => {
    event.preventDefault();
    if (!query.trim()) { setHits(null); return; }
    get<Row[]>(`/search?q=${encodeURIComponent(query)}`).then(setHits).catch((error) => onError(String(error.message || error)));
  };
  const outgoing: Row[] = (note.data?.links || []).filter((link: Row) => link.kind === "note");
  const seen = new Set<string>();
  return <div className="vault">
    <aside className="vault-side">
      <form onSubmit={search} className="vault-search"><input type="search" placeholder="Пошук у документації" value={query} onChange={(event) => { setQuery(event.target.value); if (!event.target.value) setHits(null); }} /></form>
      {tree.note && <p className="plugin-note">{tree.note}</p>}
      {hits ? <div className="vault-hits">
        <p className="plugin-note">Знайдено {hits.length}</p>
        {hits.map((hit) => <button key={hit.path} className={`vault-hit ${hit.path === current ? "active" : ""}`} onClick={() => pick(hit.path)}>
          <b>{hit.title}</b><small>{hit.path}</small><span>{hit.snippet}</span></button>)}
      </div> : <div className="vault-tree">
        {tree.data && <p className="plugin-note">{notes.length} документів · {tree.data.attachments} вкладень
          <button className="link" onClick={() => request("/plugins/vault/reindex", { method: "POST" }).catch(() => null).finally(() => window.setTimeout(() => setReload(Date.now()), 1500))} title="Перечитати теку зараз">оновити</button></p>}
        <Folder node={root} open={open} toggle={(path) => setOpen((all) => { const next = new Set(all); if (next.has(path)) next.delete(path); else next.add(path); return next; })} current={current} pick={(path) => pick(path)} depth={0} />
      </div>}
    </aside>
    <article className="vault-note">
      {note.note && <p className="plugin-note">{note.note}</p>}
      {note.data && <>
        <div className="vault-note-head">
          <span className="muted">{note.data.path} · змінено {when(note.data.mtime)}</span>
          {!!note.data.tags?.length && <span className="vault-tags">{note.data.tags.map((tag: string) => <em key={tag}>#{tag}</em>)}</span>}
          {openView && <button onClick={() => openView("graph", { path: note.data?.path })}>Граф цього документа</button>}
        </div>
        <div className="vault-body" ref={body} onClick={click} dangerouslySetInnerHTML={{ __html: html }} />
      </>}
    </article>
    <aside className="vault-links">
      <h4>Посилаються сюди <em>{note.data?.backlinks?.length || 0}</em></h4>
      {(note.data?.backlinks || []).map((item: Row) => <button key={item.path} onClick={() => pick(item.path)} title={item.path}>{item.title}</button>)}
      <h4>Посилання звідси <em>{outgoing.length}</em></h4>
      {outgoing.filter((link) => !seen.has(link.target) && seen.add(link.target)).map((link) => <button key={link.target} onClick={() => pick(link.target, link.heading || "")} title={link.target}>
        {notes.find((item) => item.path === link.target)?.title || link.target}</button>)}
      {(note.data?.links || []).some((link: Row) => link.kind === "missing") && <>
        <h4>Документів немає</h4>
        {(note.data?.links || []).filter((link: Row) => link.kind === "missing").map((link: Row, index: number) => <span key={index} className="vault-missing">{link.target}</span>)}
      </>}
    </aside>
  </div>;
}

/** Positions: notes of each top folder on a circle, the circles on a grid (a stable picture without a physics engine). */
export function layoutGraph(nodes: Row[], center?: string | null): Record<string, { x: number; y: number }> {
  const groups = new Map<string, Row[]>();
  for (const node of nodes) {
    const top = node.id === center ? "\u0000" : String(node.id).includes("/") ? String(node.id).split("/")[0] : "·";
    groups.set(top, [...(groups.get(top) || []), node]);
  }
  const keys = [...groups.keys()].sort();
  const columns = Math.max(1, Math.ceil(Math.sqrt(keys.length)));
  const positions: Record<string, { x: number; y: number }> = {};
  let x = 0, y = 0, rowHeight = 0;
  keys.forEach((key, index) => {
    const items = groups.get(key) as Row[];
    const radius = items.length === 1 ? 0 : Math.max(120, items.length * 26);
    items.forEach((item, i) => {
      const angle = (2 * Math.PI * i) / items.length;
      positions[item.id] = { x: x + radius + Math.cos(angle) * radius, y: y + radius + Math.sin(angle) * radius };
    });
    x += radius * 2 + 260;
    rowHeight = Math.max(rowHeight, radius * 2 + 160);
    if ((index + 1) % columns === 0) { x = 0; y += rowHeight; rowHeight = 0; }
  });
  return positions;
}

export function VaultGraphView({ get, onError, state, openView }: PluginViewProps) {
  const [center, setCenter] = useState<string | null>(state?.path ? String(state.path) : null), [depth, setDepth] = useState(1), [attachments, setAttachments] = useState(false);
  useEffect(() => { if (state?.path) setCenter(String(state.path)); }, [state?.at]); // eslint-disable-line react-hooks/exhaustive-deps
  const graph = useIndexed(() => get<Row>(`/graph?depth=${depth}&attachments=${attachments}${center ? `&path=${encodeURIComponent(center)}` : ""}`), onError, [get, center, depth, attachments]);
  const { nodes, edges } = useMemo(() => {
    const rows: Row[] = graph.data?.nodes || [];
    const at = layoutGraph(rows, center);
    const max = Math.max(1, ...rows.map((row) => row.degree));
    return {
      nodes: rows.map((row): Node => ({ id: row.id, position: at[row.id], data: { label: row.title },
        className: `vault-node ${row.kind} ${row.id === center ? "center" : ""}`,
        style: { fontSize: 10 + Math.round((row.degree / max) * 6) } })),
      edges: (graph.data?.edges || []).map((edge: Row, index: number): Edge => ({ id: `e${index}`, source: edge.source, target: edge.target, className: "vault-edge" })),
    };
  }, [graph.data, center]);
  return <div className="plugin-view vault-graph">
    <div className="plugin-toolbar">
      {center ? <><span>Навколо: <b>{center}</b></span>
        <label>Глибина <select value={depth} onChange={(event) => setDepth(Number(event.target.value))}>{[1, 2, 3].map((value) => <option key={value} value={value}>{value}</option>)}</select></label>
        <button onClick={() => setCenter(null)}>Увесь vault</button>
        {openView && <button onClick={() => openView("notes", { path: center })}>Відкрити документ</button>}</>
        : <span className="muted">Увесь vault: клік по документу - граф навколо нього</span>}
      <label><input type="checkbox" checked={attachments} onChange={(event) => setAttachments(event.target.checked)} /> вкладення</label>
      {graph.data && <span className="plugin-total">{graph.data.nodes.length} вузлів · {graph.data.edges.length} зв'язків</span>}
    </div>
    {graph.note && <p className="plugin-note">{graph.note}</p>}
    <div className="vault-graph-canvas">
      <ReactFlow nodes={nodes} edges={edges} fitView minZoom={0.05} nodesConnectable={false}
        onNodeClick={(_, node) => { if (!String(node.id).match(/\.(png|jpe?g|gif|svg|webp|pdf|bmp)$/i)) { if (node.id === center && openView) openView("notes", { path: node.id }); else setCenter(node.id); } }}>
        <Background /><Controls /><MiniMap pannable zoomable />
      </ReactFlow>
    </div>
    <p className="plugin-note">Клік по документу - граф навколо нього; клік по центральному - відкрити його.</p>
  </div>;
}
