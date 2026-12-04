import React, { useCallback, useEffect, useMemo, useState } from "react";
import { api, type Row } from "./api";
import { EmptyState } from "./ui";
import { C4Diagram, type DiagramEdit } from "./C4Diagram";
import { buildView, contextPlaces, docsOf, focusSystem, foldableNodes, foldedNodes, LEVEL_TITLE, subtree, type C4Level, type Positions } from "./c4";
import { DocViewer } from "./DocViewer";
import { ApiViewer, apisOf } from "./BlockApis";
import { IssuedList } from "./IssuedAccess";
import { addElement, CollectionEditor, COLLECTIONS, collectionOf, removeElement, useSecretNames, type Collection } from "./ModelEditor";
import { ParamSecret } from "./ParamSecret";
import { NodeButtons, NodePassword, openRemote, RemoteAccessPanel, SessionWindow, type RemoteSession } from "./modules/remote/RemoteAccess";
import { DocLinks, DocsContext, SystemTypesPanel } from "./SystemTypes";

type Props = { environment: string; onEnvironment: (id: string) => void; onChanged: () => void; onError: (message: string) => void };

// 1.55.0: «Віддалений доступ» - the tab of the module of that name, shown when the module is on for the saved contour
const TABS = [["c4", "Діаграми C4"], ["overview", "Опис"], ["edit", "Редагувати"], ["remote", "Віддалений доступ"], ["versions", "Версії"], ["secrets", "Секрети"], ["types", "Типи систем"]] as const;
type Tab = (typeof TABS)[number][0];

const ROLE: Record<string, string> = { api: "API-тести", policy: "Політика доступу" };
const AUTH: Record<string, string> = { none: "без входу", apikey: "ключ apikey", basic: "Basic", bearer: "Bearer" };

function expectText(expect: Row | undefined): string {
  if (!expect) return "";
  if (expect.refused) return "з'єднання відхиляється";
  return `HTTP ${Array.isArray(expect.status) ? expect.status.join("/") : expect.status}`;
}

/**
 * Contours of the stand (DEV, TEST, PROD...): what runs where - people, systems, containers, deployment nodes with
 * their addresses - and the entry points API tests call over http or https. Everything here is edited in Aftertime;
 * each saved change keeps the previous state as a version.
 */
export function EnvironmentsView({ environment, onEnvironment, onChanged, onError }: Props) {
  const [list, setList] = useState<Row[]>([]);
  const [listLoaded, setListLoaded] = useState(false);   // 1.83.0: «Контурів ще немає» only after the list came
  const [current, setCurrent] = useState<Row | null>(null);
  const [tab, setTab] = useState<Tab>("c4");
  const [notice, setNotice] = useState("");
  // the draft of the model: diagrams and forms show it at once, one save keeps it as a new version
  const [draft, setDraft] = useState<Row | null>(null);
  const [meta, setMeta] = useState<{ title: string; description: string }>({ title: "", description: "" });
  const [note, setNote] = useState("");
  const [problems, setProblems] = useState<string[]>([]);
  const [picked, setPicked] = useState<{ collection: Collection; id: string | null }>({ collection: "systems", id: null });
  useEffect(() => {
    setDraft(current ? JSON.parse(JSON.stringify(current.model || {})) : null);
    setMeta({ title: current?.title || "", description: current?.description || "" });
    setProblems([]);
  }, [current]);
  // 1.55.0: the module «Віддалений доступ» works from the saved contour (the server reads the saved model)
  const remoteConfig: Row = current?.model?.modules?.remote || {};
  const remoteOn = !!remoteConfig.enabled;
  const dirty = !!current && !!draft && (JSON.stringify(draft) !== JSON.stringify(current.model || {}) || meta.title !== current.title || meta.description !== (current.description || ""));
  const reset = () => { setDraft(JSON.parse(JSON.stringify(current?.model || {}))); setMeta({ title: current?.title || "", description: current?.description || "" }); setProblems([]); };
  const save = async () => {
    if (!current || !draft) return;
    try {
      const row = await api.saveEnvironment(current.id, { title: meta.title, description: meta.description, model: draft, note, revision: current.revision });
      setCurrent(row); setNote(""); setProblems([]); loadList(); onChanged(); setNotice(`Збережено: ${row.title}, ревізія ${row.revision}`);
    } catch (error) { setProblems(String(error).split(". ")); }
  };

  const loadList = useCallback(() => api.environments().then((rows) => { setList(rows); setListLoaded(true); }).catch((error) => onError(String(error))), [onError]);
  const loadCurrent = useCallback(() => {
    if (!environment) { setCurrent(null); return; }
    api.environment(environment).then(setCurrent).catch((error) => { setCurrent(null); onError(String(error)); });
  }, [environment, onError]);
  useEffect(() => { loadList(); }, [loadList]);
  useEffect(() => { loadCurrent(); }, [loadCurrent]);
  useEffect(() => { if (!environment && list.length) onEnvironment(list[0].id); }, [environment, list, onEnvironment]);

  const importConfig = async (force: boolean) => {
    try {
      const result = await api.importConfig(force);
      setNotice(`З налаштувань: контурів ${result.environments.length}, шаблонів ${result.templates.length}` +
        (result.skipped.length ? `; вже були (не змінено): ${result.skipped.length}` : "") +
        (result.errors.length ? `; помилки: ${result.errors.join("; ")}` : ""));
      loadList(); loadCurrent(); onChanged();
    } catch (error) { onError(String(error)); }
  };
  const create = async () => {
    const id = window.prompt("id нового контуру (латиниця, наприклад stage)");
    if (!id) return;
    const title = window.prompt("Назва контуру", id.toUpperCase()) || id;
    try {
      await api.createEnvironment({ id, title, model: { readonly: true, people: [], systems: [], containers: [], nodes: [], relations: [], endpoints: [] } });
      await loadList(); onEnvironment(id.toLowerCase()); setTab("edit"); onChanged();
    } catch (error) { onError(String(error)); }
  };

  // 1.90.0: the contour whose blocks get their documentation (files and notes go to <folder>/<contour>/<block>/)
  return <DocsContext.Provider value={{ environment: current?.id }}><div className={`ux env-view ${tab === "c4" ? "env-diagram-mode" : ""}`}>
    {/* 1.73.0: the title, the contours and the buttons in one row; the description is the hint of the title */}
    <header className="ux-header env-header">
      <h2 title="Що де працює в кожному контурі (модель C4: персонал, системи, контейнери, вузли з адресами) і точки входу, які перевіряють API-тести за http і https.">Контури</h2>
      {list.length > 0 && <div className="env-cards" role="tablist" aria-label="Контури">
        {list.map((item) => <button key={item.id} role="tab" aria-selected={item.id === environment}
          className={`env-card ${item.id === environment ? "active" : ""}`} onClick={() => onEnvironment(item.id)}
          title={`${item.title}: ${item.readonly ? "лише читання" : "дані можна змінювати"} · ${item.schemes.join(" + ") || "без точок входу"} · вузлів ${item.counts.nodes} · контейнерів ${item.counts.containers} · точок входу ${item.counts.endpoints}`}>
          <b>{item.title}</b>
          <small>{item.readonly ? "читання" : "зміни"} · вузлів {item.counts.nodes}</small>
        </button>)}
      </div>}
      <span className="ux-spacer" />
      <div className="ux-toolbar">
        <button onClick={create}>＋ Контур</button>
        <button onClick={() => importConfig(false)} title="Взяти контури й шаблони API з теки налаштувань (environments/*.json, api-templates/*.yaml), яких ще немає">Імпортувати з налаштувань</button>
      </div>
    </header>
    {notice && <div className="ux-notice" role="status">{notice}<button className="link" onClick={() => setNotice("")}>закрити</button></div>}
    {!listLoaded ? <p className="muted">Завантаження контурів…</p> : !list.length ? <EmptyState title="Контурів ще немає">Імпортуйте їх з налаштувань або створіть вручну.</EmptyState> : <>
      <nav className="env-tabs" role="tablist">
        {TABS.filter(([key]) => key !== "remote" || remoteOn).map(([key, title]) => <button key={key} role="tab" aria-selected={tab === key} className={tab === key ? "active" : ""} onClick={() => setTab(key)}>{title}</button>)}
      </nav>
      {dirty && <div className="ux-notice warn env-savebar" role="status">
        <span>Є незбережені зміни контуру {current?.title}</span>
        <input className="grow" placeholder="Що змінено (для версії)" value={note} onChange={(event) => setNote(event.target.value)} />
        <button onClick={reset}>Скасувати</button>
        <button className="primary" onClick={save}>Зберегти</button>
      </div>}
      {problems.length > 0 && <div className="ux-notice warn" role="alert">Не збережено: {problems.join("; ")}</div>}
      {tab === "secrets" ? <SecretsPanel onError={onError} /> : tab === "types" ? <SystemTypesPanel onError={onError} /> : !current || !draft ? <EmptyState title="Оберіть контур" /> :
        tab === "c4" ? <Diagrams environmentId={current.id} title={meta.title} model={draft} picked={picked} onPick={setPicked} onChange={setDraft} remote={remoteOn ? remoteConfig : null} onError={onError} /> :
        tab === "remote" ? (remoteOn ? <RemoteAccessPanel environment={current.id} onError={onError} /> : <EmptyState title="Модуль «Віддалений доступ» для контуру вимкнено">Увімкніть його в «Редагувати → Модулі» і збережіть контур.</EmptyState>) :
        tab === "overview" ? <Overview environment={{ ...current, ...meta, model: draft }} /> :
        tab === "edit" ? <Editor model={draft} meta={meta} picked={picked} onPick={setPicked} onMeta={setMeta} onChange={setDraft} /> :
        <Versions environment={current} onError={onError} />}
    </>}
  </div></DocsContext.Provider>;
}

function Overview({ environment }: { environment: Row }) {
  const model = environment.model || {};
  const containers: Row[] = model.containers || [];
  const nodes: Row[] = model.nodes || [];
  const byId = useMemo(() => Object.fromEntries([...(model.people || []), ...(model.systems || []), ...containers, ...nodes].map((item: Row) => [item.id, item])), [model, containers, nodes]);
  const children = (parent: string | undefined) => nodes.filter((node) => (node.parent || undefined) === parent);
  const renderNode = (node: Row, depth: number): React.ReactElement => <div key={node.id} className="env-node" style={{ marginLeft: depth * 18 }}>
    <div><b>{node.name}</b> <span className="muted">[{node.technology || "вузол"}]</span>{(node.ip || []).length > 0 && <code className="env-ip">{node.ip.join(", ")}</code>}</div>
    {(node.hosts || []).length > 0 && <ul>{node.hosts.map((id: string) => <li key={id}>{byId[id]?.name || id} <span className="muted">{byId[id]?.technology}</span></li>)}</ul>}
    {children(node.id).map((child) => renderNode(child, depth + 1))}
  </div>;
  return <div className="env-overview">
    <p>{environment.description} {model.readonly ? <span className="chip">дані лише читати: тести, що змінюють дані (mutates), пропускаються</span> : <span className="chip">тести можуть змінювати дані</span>}</p>
    {environment.problems?.length > 0 && <div className="ux-notice warn" role="alert">Модель має помилки: {environment.problems.join("; ")}</div>}
    <section>
      <h3>Точки входу</h3>
      <table className="env-table">
        <thead><tr><th>Точка</th><th>Протокол</th><th>Адреса</th><th>Призначення</th><th>Вхід</th><th>Очікування</th></tr></thead>
        <tbody>{(model.endpoints || []).map((item: Row) => <tr key={item.id}>
          <td><b>{item.title}</b><small className="block">{item.id} · {item.system}</small></td>
          <td><span className={`scheme ${String(item.url).split(":")[0]}`}>{String(item.url).split(":")[0]}</span></td>
          <td><code>{item.url}</code>{item.probe ? <small className="block">перевірка: {item.probe}</small> : null}</td>
          <td>{ROLE[item.role || "api"]}</td>
          <td>{AUTH[item.auth?.type || "none"]}{item.auth?.secret ? <small className="block">секрет {item.auth.secret}</small> : null}{item.tls?.ca ? <small className="block">CA {item.tls.ca}</small> : null}</td>
          <td>{item.role === "policy" ? expectText(item.expect) : "шаблони API"}</td>
        </tr>)}</tbody>
      </table>
    </section>
    <section>
      <h3>Розгортання (вузли й адреси)</h3>
      {children(undefined).map((node) => renderNode(node, 0))}
    </section>
    <section className="env-columns">
      <div>
        <h3>Контейнери</h3>
        <ul>{containers.map((item) => <li key={item.id}><b>{item.name}</b> <span className="muted">[{item.technology}]</span>{item.description ? ` - ${item.description}` : ""}</li>)}</ul>
      </div>
      <div>
        <h3>Зв'язки</h3>
        <ul>{(model.relations || []).map((item: Row, index: number) => <li key={index}>{byId[item.from]?.name || item.from} → {byId[item.to]?.name || item.to}: {item.description}{item.technology ? <span className="muted"> [{item.technology}]</span> : null}</li>)}</ul>
      </div>
    </section>
  </div>;
}

type Picked = { collection: Collection; id: string | null };

/** The three C4 levels of a contour drawn from its draft; a click on an element opens its form next to the diagram. */
function Diagrams({ environmentId, title, model, picked, onPick, onChange, remote, onError }: {
  environmentId: string; title: string; model: Row; picked: Picked; onPick: (value: Picked) => void; onChange: (model: Row) => void;
  remote: Row | null; onError: (message: string) => void;
}) {
  // 1.55.0: a node with remote access opens its session from the diagram (module «Віддалений доступ» of the contour)
  const [session, setSession] = useState<RemoteSession | null>(null);
  const [connecting, setConnecting] = useState(false);
  const pickedAccess: Row[] = picked.collection === "nodes" && picked.id
    ? ((model.nodes || []).find((item: Row) => item.id === picked.id)?.access || []).map((item: Row, index: number) => ({ ...item, index })).filter((item: Row) => ["vnc", "rdp", "ssh"].includes(item.type))
    : [];
  const connect = async (node: string, index: number, control: boolean) => {
    setConnecting(true);
    try {
      const opened = await openRemote(environmentId, node, index, control);
      setSession(opened);
      if (control && opened.read_only) onError("Керування для цього контуру вимкнено: сеанс відкрито лише для перегляду");
    } catch (error) { onError(String(error)); } finally { setConnecting(false); }
  };
  // 1.58.0: the first way of remote access of a node (VNC/RDP/SSH) - what the buttons on the diagram open
  const firstAccess = (node: string): number => {
    const access: Row[] = (model.nodes || []).find((item: Row) => item.id === node)?.access || [];
    return Math.max(0, access.findIndex((item) => ["vnc", "rdp", "ssh"].includes(item.type)));
  };
  const [level, setLevel] = useState<C4Level>("context");
  const [system, setSystem] = useState<string | null>(null);
  // 1.54.0: nodes the person opened or folded on the Deployment view (zones and halls of workstations start folded)
  const [toggled, setToggled] = useState<Set<string>>(new Set());
  const [importing, setImporting] = useState(false);
  // 1.57.0: an opened nested block of the System Context (its own Deployment view)
  const [root, setRoot] = useState<string | null>(null);
  const places = contextPlaces(model);
  const rootRow = root ? (model.nodes || []).find((item: Row) => item.id === root) : null;
  const openBlock = (id: string) => { setRoot(id); setLevel("deployment"); setToggled(new Set()); onPick({ collection: "nodes", id: null }); };
  const systems: Row[] = model.systems || [];
  const focus = system && systems.some((item) => item.id === system) ? system : focusSystem(model);
  const view = useMemo(() => buildView(model, level, focus, title, toggled, rootRow ? root : null), [model, level, focus, title, toggled, root, rootRow]);
  const choices = systems.filter((item) => level === "context" || (model.containers || []).some((row: Row) => row.system === item.id));
  const folded = useMemo(() => foldedNodes(model, toggled), [model, toggled]);
  // 1.59.0: a workstation (containers inside) folds and opens too
  const foldable = useMemo(() => foldableNodes(model), [model]);
  const pickedNode = picked.collection === "nodes" && picked.id && foldable.has(picked.id) ? picked.id : null;
  const toggle = (id: string) => setToggled((old) => { const next = new Set(old); if (next.has(id)) next.delete(id); else next.add(id); return next; });
  // 1.78.0: edit mode on the diagram - everything goes to the draft (the bar «Є незбережені зміни» saves it as a new revision)
  const [editing, setEditing] = useState(false);
  const sharedSecretNames = useSecretNames(true);   // 1.85.0: shared secrets a parameter of an integration may use
  // 1.88.0: the documentation of a block opened over the diagram (its «📄 Документація» button)
  const [docsFor, setDocsFor] = useState<Row | null>(null);
  const elementOf = (id: string): Row | null => {
    const own = id.split("@")[0].replace(/^(node|boundary):/, "");
    for (const collection of ["people", "systems", "containers", "nodes"]) {
      const found = (model[collection] || []).find((item: Row) => item.id === own);
      if (found) return found;
    }
    return null;
  };
  const openDocs = (id: string) => { const item = elementOf(id); if (item && docsOf(item).length) setDocsFor(item); };
  // 1.100.0: the APIs (Swagger) of the block; calls need the saved contour (the proxy reads the saved model)
  const [apisFor, setApisFor] = useState<Row | null>(null);
  const openApis = (id: string) => { const item = elementOf(id); if (item && apisOf(item).length) setApisFor(item); };
  const own = (id: string) => id.split("@")[0].replace(/^(node|boundary):/, "");   // an instance of a container on a node is that container
  const layouts: Record<string, Positions> = model.layout && typeof model.layout === "object" ? model.layout : {};
  const CREATABLE: Record<C4Level, DiagramEdit["creatable"]> = {
    context: [{ kind: "people", label: "Персонал", shape: "person" }, { kind: "systems", label: "Система", shape: "system" }],
    container: [{ kind: "containers", label: "Контейнер", shape: "container" }, { kind: "people", label: "Персонал", shape: "person" }],
    deployment: [{ kind: "nodes", label: "Вузол", shape: "node" }],   // 1.81.0: inside the selected node (a group «Касири» in a hall)
  };
  const NEW_NAME: Record<string, string> = { people: "Новий працівник", systems: "Нова система", containers: "Новий контейнер", nodes: "Новий вузол" };
  const edit: DiagramEdit = {
    on: editing, onToggle: setEditing, layouts,
    keyBase: `${level}:${level === "deployment" ? root || "" : level === "container" ? focus || "" : ""}`,
    onMove: (key, moved) => {
      const next = { ...layouts };
      if (moved) next[key] = { ...(layouts[key] || {}), ...moved }; else delete next[key];
      onChange({ ...model, layout: next });
    },
    onConnect: (from, to) => {
      const relations: Row[] = Array.isArray(model.relations) ? model.relations : [];
      onChange({ ...model, relations: [...relations, { from: own(from), to: own(to), description: "", technology: "" }] });
      onPick({ collection: "relations", id: `#${relations.length}` });
    },
    creatable: CREATABLE[level],
    onCreate: (kind, key, at) => {
      const extra: Row = { name: NEW_NAME[kind] || "Новий елемент" };
      if (kind === "containers") extra.system = focus;
      // 1.81.0: a new node goes into the selected node (else into the opened block); inside a node the layout places it
      const into = kind === "nodes" && picked.collection === "nodes" && picked.id && (model.nodes || []).some((node: Row) => node.id === picked.id) ? picked.id : null;
      if (kind === "nodes" && (into || (level === "deployment" && root))) extra.parent = into || root;
      const added = addElement(model, kind as Exclude<Collection, "relations">, extra);
      if (into) {
        setToggled((old) => { const next = new Set(old); if (folded.has(into)) { if (next.has(into)) next.delete(into); else next.add(into); } return next; });   // show it: the node opens
        onChange(added.model);
      } else onChange({ ...added.model, layout: { ...layouts, [key]: { ...(layouts[key] || {}), [added.id]: at } } });
      onPick({ collection: kind as Collection, id: added.id });
    },
    // 1.81.0, 1.83.0: what may go where - a node into another node, a container on a node to another node (Deployment),
    // a container into another system (Container); never into itself or its own subtree
    canDrop: (ids, target) => dropPlan(ids, target) !== null,
    onReparent: (ids, target) => {
      const plan = dropPlan(ids, target);
      if (!plan) return;
      onChange(plan.model);
      if (plan.open) setToggled((old) => { const next = new Set(old); if (folded.has(plan.open!)) { if (next.has(plan.open!)) next.delete(plan.open!); else next.add(plan.open!); } return next; });
    },
    onDelete: () => { if (picked.id) removePicked(); },
    onPickRelation: (relation) => {
      const index = (Array.isArray(model.relations) ? model.relations : []).findIndex((item: Row) => item.from === own(relation.from) && item.to === own(relation.to));
      if (index >= 0) onPick({ collection: "relations", id: `#${index}` });
      else onError("Цей зв'язок виведено з інших (наприклад, із зв'язків контейнерів системи) - змініть джерело в «Редагувати → Зв'язки»");
    },
  };
  // 1.83.0: the model after dropping blocks (view ids) onto a block, or null when that drop means nothing
  function dropPlan(ids: string[], target: string): { model: Row; open?: string } | null {
    const nodes: Row[] = model.nodes || [];
    const nodeIds = new Set(nodes.map((node) => node.id));
    const containers: Row[] = model.containers || [];
    const kindOf = (id: string) => view.elements.find((item) => item.id === id)?.kind;
    if (level === "deployment") {
      const into = target.replace(/^node:/, "");
      if (!nodeIds.has(into) || !(target.startsWith("node:") || kindOf(target) === "node" || kindOf(target) === "infra")) return null;
      const moveNodes = new Set<string>(), moveHosted: [string, string][] = [];
      for (const id of ids) {
        const own = id.replace(/^node:/, "");
        if (kindOf(id) === "container") {
          // a container on a node: `container` or `container@node` (when it runs on several); the node is its group
          const hosted = id.split("@")[0];
          const from = (view.elements.find((item) => item.id === id)?.parent || "").replace(/^node:/, "");
          if (from && from !== into && nodeIds.has(from)) moveHosted.push([hosted, from]);
        } else if (nodeIds.has(own)) {
          const node = nodes.find((item) => item.id === own)!;
          if (own !== into && !subtree(model, own).has(into) && node.parent !== into) moveNodes.add(own);
        }
      }
      if (!moveNodes.size && !moveHosted.length) return null;
      const next = nodes.map((node) => {
        let row = moveNodes.has(node.id) ? { ...node, parent: into } : node;
        const leaving = moveHosted.filter(([, from]) => from === node.id).map(([hosted]) => hosted);
        if (leaving.length) row = { ...row, hosts: (row.hosts || []).filter((item: string) => !leaving.includes(item)) };
        if (node.id === into && moveHosted.length) row = { ...row, hosts: [...new Set([...(row.hosts || []), ...moveHosted.map(([hosted]) => hosted)])] };
        return row;
      });
      return { model: { ...model, nodes: next }, open: into };
    }
    if (level === "container") {
      if (kindOf(target) !== "system") return null;
      const moving = ids.filter((id) => containers.some((item) => item.id === id && item.system !== target));
      if (!moving.length) return null;
      return { model: { ...model, containers: containers.map((item) => (moving.includes(item.id) ? { ...item, system: target } : item)) } };
    }
    return null;
  }
  const removePicked = () => {
    if (!picked.id) return;
    if (picked.collection === "relations") {
      const index = Number(picked.id.replace("#", ""));
      if (!window.confirm("Видалити цей зв'язок?")) return;
      onChange({ ...model, relations: (model.relations || []).filter((_: Row, position: number) => position !== index) });
    } else {
      const links = (model.relations || []).filter((item: Row) => item.from === picked.id || item.to === picked.id).length;
      if (!window.confirm(`Видалити «${picked.id}»${links ? ` разом із зв'язками (${links})` : ""}${picked.collection === "systems" ? " і контейнерами системи" : ""}?`)) return;
      onChange(removeElement(model, picked.collection as Exclude<Collection, "relations">, picked.id));
    }
    onPick({ ...picked, id: null });
  };
  // 1.73.0: one toolbar - the controls of the page go into the toolbar of the diagram (no second row)
  const tools = <>
      <div className="c4-levels" role="tablist" aria-label="Рівень C4" title="Клік по елементу - його форма поверх діаграми; зміни видно одразу, зберігає кнопка «Зберегти»">
        {(Object.keys(LEVEL_TITLE) as C4Level[]).map((key, index) => <button key={key} role="tab" aria-selected={level === key} className={level === key ? "active" : ""} onClick={() => { setLevel(key); setRoot(null); }}>
          {index + 1}. {LEVEL_TITLE[key]}</button>)}
      </div>
      {level === "deployment" && rootRow && <span className="c4-crumbs">
        <button className="link" onClick={() => { setRoot(null); setLevel("context"); }} title="Назад до System Context">← System Context</button>
        <b> / {rootRow.name || rootRow.id} ⊞</b>
        <button className="link" onClick={() => setRoot(null)} title="Уся діаграма Deployment контуру">усе розгортання</button>
      </span>}
      {level !== "deployment" && <label>Система <select value={focus || ""} onChange={(event) => setSystem(event.target.value)}>
        {choices.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
      </select></label>}
      {level === "context" && <label title="Персонал (стейкхолдери) на діаграмі System Context; налаштування контуру - «Зберегти»">
        <input type="checkbox" checked={model.context_people !== false} onChange={(event) => { const next = { ...model }; if (event.target.checked) delete next.context_people; else next.context_people = false; onChange(next); }} /> Персонал</label>}
      {level === "deployment" && toggled.size > 0 && <button className="link" onClick={() => setToggled(new Set())} title="Згорнути зони й зали, як за замовчуванням">Згорнути все</button>}
      <button onClick={() => setImporting(true)} title="Зали й робочі місця з карти 10-Strike LANState (.lsm) як вузли розгортання; підказки з паролями не читаються">Імпорт з LANState…</button>
      <a href={api.environmentDslUrl(environmentId)} download title="Модель контуру як Structurizr DSL (збережена версія): System Context, Container, Deployment">DSL</a>
    </>;
  return <div className="env-c4">
    {importing && <LanstateImport environmentId={environmentId} model={model} onClose={() => setImporting(false)}
      onApply={(next) => { onChange(next); setImporting(false); setLevel("deployment"); setToggled(new Set()); }} />}
    <C4Diagram view={view} selected={picked.id} tools={tools} edit={edit} onDocs={openDocs} onApis={openApis}
      onOpen={(id, kind) => { if (kind === "place") openBlock(id); }}
      onRemote={remote ? (node, control) => connect(node, firstAccess(node), control) : undefined} canControl={!!remote?.allow_control}
      onToggle={level === "deployment" ? toggle : undefined}
      onSelect={(id, kind) => {
        const own = id.split("@")[0];  // an instance of a container on a node is that container
        const collection = collectionOf(model, own, kind === "infra" || kind === "place" ? "node" : kind);
        if (collection) onPick({ collection, id: own });
      }}
      aside={picked.id && ["people", "systems", "containers", "nodes", "relations"].includes(picked.collection) ? <>
        <div className="ux-toolbar"><b>{picked.collection === "relations" ? "Зв'язок" : "Елемент діаграми"}</b><span className="ux-spacer" />
          {level === "context" && picked.id && places.some((item) => item.id === picked.id) && <button onClick={() => openBlock(picked.id!)}
            title="Робочі місця блоку на діаграмі Deployment (подвійний клік по блоку - те саме)">⤢ Відкрити блок</button>}
          {pickedNode && level === "deployment" && <button onClick={() => toggle(pickedNode)}>{folded.has(pickedNode) ? "⊞ Розгорнути на діаграмі" : "⊟ Згорнути на діаграмі"}</button>}
          {remote && pickedAccess.length > 0 && picked.id && <NodeButtons access={pickedAccess} allowControl={!!remote.allow_control} busy={connecting}
            onOpen={(index, control) => connect(picked.id!, index, control)} />}
          {picked.id && docsOf(elementOf(picked.id)).length > 0 && <button onClick={() => openDocs(picked.id!)} title="Документація блоку у вікні">📄 Документація</button>}
          {picked.id && apisOf(elementOf(picked.id)).length > 0 && <button onClick={() => openApis(picked.id!)} title="API блоку (Swagger): методи й виклик">{"{ }"} API</button>}
          {editing && <button className="danger-action" onClick={removePicked} title="Видалити з моделі (у чернетці; «Зберегти» - нова версія)">🗑 Видалити</button>}
          <button className="link" onClick={() => onPick({ ...picked, id: null })} aria-label="Закрити панель елемента">✕ закрити</button></div>
        {/* 1.70.1: the password of the node's remote access is a hidden field inside «Віддалений доступ» of the form (secret store) */}
        <DocLinks item={(model[picked.collection] || []).find((item: Row) => item.id === picked.id)} />
        <IssuedList item={(model[picked.collection] || []).find((item: Row) => item.id === picked.id)} model={model} />
        <CollectionEditor model={model} collection={picked.collection} selected={picked.id} compact onChange={onChange} onSelect={(collection, id) => onPick({ collection, id })}
          accessPassword={remote ? (node, access, index) => <NodePassword key={`${node.id}-${index}`} environment={environmentId} node={String(node.id)}
            access={{ ...access, index }} onError={onError} /> : undefined}
          paramSecret={(item, param, value, choose) => <ParamSecret key={`${item.id}-${param.key}`} environment={environmentId} element={String(item.id)} param={param}
            value={value} sharedNames={sharedSecretNames} onChoose={choose} onError={onError} />} />
      </> : null} />
    {docsFor && <DocViewer title={String(docsFor.name || docsFor.id)} docs={docsOf(docsFor)} onClose={() => setDocsFor(null)} />}
    {apisFor && <ApiViewer title={String(apisFor.name || apisFor.id)} environment={environmentId} element={String(apisFor.id)} apis={apisOf(apisFor)} onClose={() => setApisFor(null)} />}
    {session && <SessionWindow session={session} onClose={() => setSession(null)}
      onControl={remote?.allow_control ? () => connect(session.node, session.index, true) : undefined} />}
  </div>;
}

/** 1.54.0: the halls of a LANState map into the draft: the file is read on the server, the result lands in the draft (save keeps it). */
function LanstateImport({ environmentId, model, onClose, onApply }: { environmentId: string; model: Row; onClose: () => void; onApply: (model: Row) => void }) {
  const containers: Row[] = model.containers || [];
  const guess = (words: RegExp) => containers.find((item) => words.test(`${item.id} ${item.name || ""}`))?.id || "";
  const [file, setFile] = useState<File | null>(null);
  const [client, setClient] = useState(() => guess(/client_1c|клієнт 1с|тонкий/i));
  const [cash, setCash] = useState<string[]>(() => [guess(/webcheck|вебчек/i)].filter(Boolean));
  const [access, setAccess] = useState<Row>({ type: "vnc", port: 5900, credential: "" });
  const [result, setResult] = useState<Row | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const run = async () => {
    if (!file) return;
    setBusy(true); setError(""); setResult(null);
    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      let binary = "";
      for (let index = 0; index < bytes.length; index += 0x8000) binary += String.fromCharCode(...bytes.subarray(index, index + 0x8000));
      setResult(await api.importLanstate(environmentId, {
        content: btoa(binary), model, client: client || undefined, cash,
        access: access.type ? { type: access.type, port: Number(access.port) || undefined, credential: access.credential || undefined } : undefined,
      }));
    } catch (problem) { setError(String(problem)); } finally { setBusy(false); }
  };
  const summary = result?.summary;
  return <div className="ux-panel lanstate-import" role="dialog" aria-label="Імпорт з LANState">
    <div className="ux-toolbar"><b>Імпорт залів з карти LANState</b><span className="ux-spacer" /><button className="link" onClick={onClose}>✕ закрити</button></div>
    <p className="muted">Карта <code>.lsm</code> 10-Strike LANState: підписи-області - зали, вузли під ними - ПК операторів, кас і POS-термінали.
      Вузли стають вузлами розгортання з адресами; повторний імпорт замінює попередній і зберігає ручні правки вузлів (доступ, контейнери).
      Підказки й описи вузлів карти (там бувають паролі) не читаються. Результат іде в чернетку - перегляньте діаграму й натисніть «Зберегти».</p>
    <div className="model-fields">
      <label className="wide"><span>Файл карти</span><input type="file" accept=".lsm" onChange={(event) => { setFile(event.target.files?.[0] || null); setResult(null); }} /></label>
      <label><span>Контейнер робочого місця</span><select value={client} onChange={(event) => setClient(event.target.value)}>
        <option value="">—</option>{containers.map((item) => <option key={item.id} value={item.id}>{item.name || item.id}</option>)}</select></label>
      <label className="wide"><span>Ще на ПК каси</span><span className="model-refs">{containers.map((item) => <label key={item.id}>
        <input type="checkbox" checked={cash.includes(item.id)} onChange={(event) => setCash(event.target.checked ? [...cash, item.id] : cash.filter((id) => id !== item.id))} />{item.name || item.id}</label>)}</span></label>
      <label><span>Віддалений доступ ПК</span><select value={access.type} onChange={(event) => setAccess({ ...access, type: event.target.value, port: { vnc: 5900, rdp: 3389, ssh: 22 }[event.target.value] || "" })}>
        <option value="">немає</option><option value="vnc">VNC</option><option value="rdp">RDP</option></select></label>
      {access.type && <>
        <label><span>Порт</span><input type="number" value={access.port} onChange={(event) => setAccess({ ...access, port: event.target.value })} /></label>
        <label><span>Секрет пароля <small className="muted">· назва; порожньо - пароль питатиме Guacamole</small></span>
          <input value={access.credential} placeholder="HALL_VNC_PASSWORD" onChange={(event) => setAccess({ ...access, credential: event.target.value.trim() })} /></label>
      </>}
    </div>
    <div className="ux-toolbar"><button className="primary" disabled={!file || busy} onClick={run}>{busy ? "Читаю карту…" : "Прочитати карту"}</button>
      {result && <button className="primary" disabled={(result.problems || []).length > 0} onClick={() => onApply(result.model)}>Додати в чернетку</button>}</div>
    {error && <div className="ux-notice warn" role="alert">{error}</div>}
    {summary && <div className="ux-notice">
      Залів: <b>{summary.halls}</b>, вузлів: <b>{summary.hosts}</b> (ПК операторів {summary.operator}, кас {summary.cash}, POS {summary.pos}{summary.other ? `, інших ${summary.other}` : ""}).
      <div className="muted">{(summary.by_hall || []).map((hall: Row) => `${hall.name}: ${hall.hosts}`).join(" · ")}</div>
      {(result?.skipped || []).length > 0 && <div className="muted">Пропущено: {result!.skipped.join("; ")}</div>}
      {(result?.problems || []).length > 0 && <div className="bad">Модель після імпорту має помилки: {result!.problems.join("; ")}</div>}
    </div>}
  </div>;
}

/** Forms for every part of the model, plus the whole model as JSON for what has no form (certificates, variables). */
function Editor({ model, meta, picked, onPick, onMeta, onChange }: {
  model: Row; meta: { title: string; description: string }; picked: Picked;
  onPick: (value: Picked) => void; onMeta: (meta: { title: string; description: string }) => void; onChange: (model: Row) => void;
}) {
  const [part, setPart] = useState<Collection | "contour" | "json" | "modules">("contour");
  const [text, setText] = useState("");
  const [problem, setProblem] = useState("");
  const openJson = () => { setText(JSON.stringify(model, null, 2)); setPart("json"); };
  return <div className="env-editor">
    <nav className="env-tabs sub" role="tablist">
      <button className={part === "contour" ? "active" : ""} onClick={() => setPart("contour")}>Контур</button>
      {COLLECTIONS.map((item) => <button key={item.key} className={part === item.key ? "active" : ""}
        onClick={() => { setPart(item.key); onPick({ collection: item.key, id: picked.collection === item.key ? picked.id : null }); }}>
        {item.title} <small className="muted">{(model[item.key] || []).length}</small></button>)}
      <button className={part === "modules" ? "active" : ""} onClick={() => setPart("modules")} title="Модулі ядра, які вмикаються для цього контуру (1.55.0)">Модулі</button>
      <button className={part === "json" ? "active" : ""} onClick={openJson}>JSON</button>
    </nav>
    {part === "contour" ? <div className="model-fields">
      <label><span>Назва</span><input value={meta.title} onChange={(event) => onMeta({ ...meta, title: event.target.value })} /></label>
      <label className="wide"><span>Опис</span><input value={meta.description} onChange={(event) => onMeta({ ...meta, description: event.target.value })} /></label>
      <label><span>Дані лише читати (тести mutates пропускаються)</span><input type="checkbox" checked={!!model.readonly} onChange={(event) => onChange({ ...model, readonly: event.target.checked })} /></label>
      <label><span>Головна система діаграм (focus)</span><select value={model.focus || ""} onChange={(event) => onChange({ ...model, focus: event.target.value || undefined })}>
        <option value="">автоматично</option>{(model.systems || []).map((item: Row) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
      <label className="wide"><span>Сертифікати CA для https з власним CA</span>
        <span>{Object.keys(model.certificates || {}).join(", ") || "немає"} <small className="muted">· вміст змінюється у вкладці JSON</small></span></label>
    </div> : part === "modules" ? <ModulesEditor model={model} onChange={onChange} /> : part === "json" ? <>
      <p className="muted">Уся модель одним JSON: те саме, що у формах, плюс <code>certificates</code> і <code>variables</code>. Значення ключів сюди не пишіть: лише назву секрету.</p>
      <textarea className="code-editor" spellCheck={false} value={text} onChange={(event) => setText(event.target.value)} aria-label="Модель контуру JSON" />
      {problem && <div className="ux-notice warn" role="alert">{problem}</div>}
      <div className="ux-toolbar"><span className="ux-spacer" />
        <button onClick={() => { try { onChange(JSON.parse(text)); setProblem(""); } catch (error) { setProblem(`JSON: ${error}`); } }}>Застосувати до чернетки</button></div>
    </> : <CollectionEditor model={model} collection={part} selected={picked.collection === part ? picked.id : null} onChange={onChange} onSelect={(collection, id) => onPick({ collection, id })} />}
  </div>;
}

function Versions({ environment, onError }: { environment: Row; onError: (message: string) => void }) {
  const [rows, setRows] = useState<Row[]>([]);
  const [open, setOpen] = useState<Row | null>(null);
  useEffect(() => { api.environmentVersions(environment.id).then(setRows).catch((error) => onError(String(error))); }, [environment.id, environment.revision, onError]);
  return <div className="env-versions">
    <table className="env-table"><thead><tr><th>Ревізія</th><th>Коли</th><th>Що змінено</th><th /></tr></thead>
      <tbody>{rows.map((row) => <tr key={row.id}><td>{row.revision}</td><td>{new Date(row.saved_at).toLocaleString("uk-UA")}</td><td>{row.note || "—"}</td>
        <td><button className="link" onClick={() => api.environmentVersion(row.id).then(setOpen).catch((error) => onError(String(error)))}>Переглянути</button></td></tr>)}</tbody>
    </table>
    {open && <div><h3>Ревізія {open.revision}: {open.title}</h3><pre className="code-view">{JSON.stringify(open.model, null, 2)}</pre></div>}
  </div>;
}

function areaTitle(area?: string): string {
  return !area || area === "system" ? "Налаштування стенда" : area.startsWith("contour:") ? `Контур ${area.slice(8)}` : area;
}

function SecretsPanel({ onError }: { onError: (message: string) => void }) {
  const [rows, setRows] = useState<Row[]>([]);
  const [contours, setContours] = useState<string[]>([]);
  useEffect(() => { api.environments().then((list) => setContours(list.map((item) => String(item.id)))).catch(() => setContours([])); }, []);
  const [editing, setEditing] = useState<string | null>(null);
  const [value, setValue] = useState("");
  const [store, setStore] = useState<Row | null>(null);
  const load = useCallback(() => {
    api.secrets().then(setRows).catch((error) => onError(String(error)));
    api.secretStore().then(setStore).catch(() => setStore(null));
  }, [onError]);
  useEffect(() => { load(); }, [load]);
  const save = async (name: string) => {
    try { await api.saveSecret(name, value); setEditing(null); setValue(""); load(); } catch (error) { onError(String(error)); }
  };
  return <div className="env-secrets">
    <p className="muted">Ключі й паролі точок входу. Значення вводить відповідальна людина; Aftertime їх не показує й не віддає через API, лише підставляє в запити тестів.</p>
    {store && <div className={`ux-notice ${store.ready ? "" : "warn"}`} data-testid="secret-store">
      Сховище значень: <b>{store.title}</b>{store.version ? ` ${store.version}` : ""} · {store.detail}
      {store.external && store.not_moved > 0 && <> · ще в базі Aftertime: {store.not_moved} (перенесення: <code>python -m app.secret_store migrate --to {store.provider}</code>)</>}
      {!store.external && store.outside > 0 && <span className="bad"> · {store.outside} значень у зовнішньому сховищі недоступні</span>}
    </div>}
    <p className="muted">Видно лише секрети, які дозволяє ваша роль. Область: контур (його секрети) або «Налаштування стенда» (плагіни, агенти, спільні) - їх бачить і змінює лише адміністратор стенда. 🔒 Захищений секрет змінює лише адміністратор стенда.</p>
    <table className="env-table"><thead><tr><th>Секрет</th><th>Область</th><th>Стан</th><th>Де використовується</th><th /></tr></thead>
      <tbody>{rows.map((row) => <tr key={row.name}>
        <td><code>{row.name}</code>{row.protected && <span title="Захищений: змінює лише адміністратор стенда"> 🔒</span>}</td>
        <td>{row.can_policy && row.set
          ? <span className="secret-policy">
              <select aria-label={`Область ${row.name}`} value={row.area_explicit || ""} onChange={(event) => api.secretPolicy(row.name, { area: event.target.value }).then(load).catch((error) => onError(String(error)))}>
                <option value="">авто: {areaTitle(row.area)}</option>
                <option value="system">Налаштування стенда</option>
                {contours.map((id) => <option key={id} value={`contour:${id}`}>Контур {id}</option>)}
              </select>
              <label title="Захищений: змінює й прибирає лише адміністратор стенда"><input type="checkbox" checked={!!row.protected}
                onChange={(event) => api.secretPolicy(row.name, { area: row.area_explicit || "", protected: event.target.checked }).then(load).catch((error) => onError(String(error)))} /> 🔒</label>
            </span>
          : areaTitle(row.area)}</td>
        <td>{row.set ? `задано ${row.updated_at ? new Date(row.updated_at).toLocaleString("uk-UA") : ""}` : <span className="bad">не задано</span>}</td>
        <td>{row.used_by.join(", ") || "—"}</td>
        <td>{!row.can_change ? <span className="muted">{row.protected ? "захищений" : "лише перегляд"}</span> : editing === row.name
          ? <span className="secret-edit"><input type="password" autoComplete="off" value={value} onChange={(event) => setValue(event.target.value)} aria-label={`Значення ${row.name}`} />
            <button className="primary" disabled={!value} onClick={() => save(row.name)}>Зберегти</button><button onClick={() => { setEditing(null); setValue(""); }}>Скасувати</button></span>
          : <><button onClick={() => { setEditing(row.name); setValue(""); }}>{row.set ? "Замінити" : "Задати"}</button>
            {row.set && <button className="link" onClick={() => window.confirm(`Прибрати секрет ${row.name}?`) && api.deleteSecret(row.name).then(load)}>прибрати</button>}</>}</td>
      </tr>)}</tbody>
    </table>
  </div>;
}

/** 1.55.0: modules of the core for this contour - switched on and set up here, kept in `model.modules` (saved with the contour). */
function ModulesEditor({ model, onChange }: { model: Row; onChange: (model: Row) => void }) {
  const [list, setList] = useState<Row[]>([]);
  const [problem, setProblem] = useState("");
  useEffect(() => { api.modules().then(setList).catch((error) => setProblem(String(error))); }, []);
  const own = (id: string): Row => (model.modules || {})[id] || {};
  const put = (id: string, key: string, value: unknown) => {
    const next = { ...own(id), [key]: value };
    if (value === "" || value === undefined) delete next[key];
    onChange({ ...model, modules: { ...(model.modules || {}), [id]: next } });
  };
  return <div className="env-modules">
    <p className="muted">Модуль - частина Aftertime, яку вмикають для окремого контуру. Налаштування зберігаються в моделі контуру разом із версією; діють після «Зберегти».</p>
    {problem && <div className="ux-notice warn">{problem}</div>}
    {list.map((module) => {
      const values = own(module.id);
      return <section key={module.id} className="model-form">
        <h4><label><input type="checkbox" checked={!!values.enabled} onChange={(event) => put(module.id, "enabled", event.target.checked)} /> {module.name}</label>
          <small className="muted"> {module.version}</small></h4>
        <p className="muted">{module.description}</p>
        {values.enabled && <div className="model-fields">
          {(module.settings || []).map((field: Row) => {
            const value = values[field.key] ?? field.default;
            const input = field.type === "boolean" ? <input type="checkbox" checked={!!value} onChange={(event) => put(module.id, field.key, event.target.checked)} />
              : field.type === "number" ? <input type="number" value={value ?? ""} onChange={(event) => put(module.id, field.key, event.target.value === "" ? undefined : Number(event.target.value))} />
              : field.type === "select" ? <select value={value ?? ""} onChange={(event) => put(module.id, field.key, event.target.value)}>{(field.options || []).map((option: string) => <option key={option}>{option}</option>)}</select>
              : <input value={value ?? ""} onChange={(event) => put(module.id, field.key, event.target.value)} />;
            return <label key={field.key} className={field.type === "string" ? "wide" : ""}><span>{field.title}{field.help && <small className="muted"> · {field.help}</small>}</span>{input}</label>;
          })}
          <div className="wide muted">Права модуля (ролі - з входом користувачів): {Object.entries(module.permissions || {}).map(([key, text]) => `${key} - ${text}`).join("; ")}</div>
        </div>}
      </section>;
    })}
  </div>;
}
