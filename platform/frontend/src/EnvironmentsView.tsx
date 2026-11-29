import React, { useCallback, useEffect, useMemo, useState } from "react";
import { api, type Row } from "./api";
import { EmptyState } from "./ui";
import { C4Diagram } from "./C4Diagram";
import { buildView, focusSystem, LEVEL_TITLE, type C4Level } from "./c4";
import { CollectionEditor, COLLECTIONS, collectionOf, type Collection } from "./ModelEditor";

type Props = { environment: string; onEnvironment: (id: string) => void; onChanged: () => void; onError: (message: string) => void };

const TABS = [["c4", "Діаграми C4"], ["overview", "Опис"], ["edit", "Редагувати"], ["versions", "Версії"], ["secrets", "Секрети"]] as const;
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
  const dirty = !!current && !!draft && (JSON.stringify(draft) !== JSON.stringify(current.model || {}) || meta.title !== current.title || meta.description !== (current.description || ""));
  const reset = () => { setDraft(JSON.parse(JSON.stringify(current?.model || {}))); setMeta({ title: current?.title || "", description: current?.description || "" }); setProblems([]); };
  const save = async () => {
    if (!current || !draft) return;
    try {
      const row = await api.saveEnvironment(current.id, { title: meta.title, description: meta.description, model: draft, note, revision: current.revision });
      setCurrent(row); setNote(""); setProblems([]); loadList(); onChanged(); setNotice(`Збережено: ${row.title}, ревізія ${row.revision}`);
    } catch (error) { setProblems(String(error).split(". ")); }
  };

  const loadList = useCallback(() => api.environments().then(setList).catch((error) => onError(String(error))), [onError]);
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

  return <div className="ux env-view">
    <header className="ux-header">
      <div>
        <h2>Контури</h2>
        <p>Що де працює в кожному контурі (модель C4: люди, системи, контейнери, вузли з адресами) і точки входу, які перевіряють API-тести за http і https.</p>
      </div>
      <div className="ux-toolbar">
        <button onClick={create}>＋ Контур</button>
        <button onClick={() => importConfig(false)} title="Взяти контури й шаблони API з теки налаштувань (environments/*.json, api-templates/*.yaml), яких ще немає">Імпортувати з налаштувань</button>
      </div>
    </header>
    {notice && <div className="ux-notice" role="status">{notice}<button className="link" onClick={() => setNotice("")}>закрити</button></div>}
    {!list.length ? <EmptyState title="Контурів ще немає">Імпортуйте їх з налаштувань або створіть вручну.</EmptyState> : <>
      <div className="env-cards" role="tablist" aria-label="Контури">
        {list.map((item) => <button key={item.id} role="tab" aria-selected={item.id === environment}
          className={`env-card ${item.id === environment ? "active" : ""}`} onClick={() => onEnvironment(item.id)}>
          <b>{item.title}</b>
          <small>{item.readonly ? "лише читання" : "дані можна змінювати"} · {item.schemes.join(" + ") || "без точок входу"}</small>
          <small>вузлів {item.counts.nodes} · контейнерів {item.counts.containers} · точок входу {item.counts.endpoints}</small>
        </button>)}
      </div>
      <nav className="env-tabs" role="tablist">
        {TABS.map(([key, title]) => <button key={key} role="tab" aria-selected={tab === key} className={tab === key ? "active" : ""} onClick={() => setTab(key)}>{title}</button>)}
      </nav>
      {dirty && <div className="ux-notice warn env-savebar" role="status">
        <span>Є незбережені зміни контуру {current?.title}</span>
        <input className="grow" placeholder="Що змінено (для версії)" value={note} onChange={(event) => setNote(event.target.value)} />
        <button onClick={reset}>Скасувати</button>
        <button className="primary" onClick={save}>Зберегти</button>
      </div>}
      {problems.length > 0 && <div className="ux-notice warn" role="alert">Не збережено: {problems.join("; ")}</div>}
      {tab === "secrets" ? <SecretsPanel onError={onError} /> : !current || !draft ? <EmptyState title="Оберіть контур" /> :
        tab === "c4" ? <Diagrams environmentId={current.id} title={meta.title} model={draft} picked={picked} onPick={setPicked} onChange={setDraft} /> :
        tab === "overview" ? <Overview environment={{ ...current, ...meta, model: draft }} /> :
        tab === "edit" ? <Editor model={draft} meta={meta} picked={picked} onPick={setPicked} onMeta={setMeta} onChange={setDraft} /> :
        <Versions environment={current} onError={onError} />}
    </>}
  </div>;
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
function Diagrams({ environmentId, title, model, picked, onPick, onChange }: {
  environmentId: string; title: string; model: Row; picked: Picked; onPick: (value: Picked) => void; onChange: (model: Row) => void;
}) {
  const [level, setLevel] = useState<C4Level>("context");
  const [system, setSystem] = useState<string | null>(null);
  const systems: Row[] = model.systems || [];
  const focus = system && systems.some((item) => item.id === system) ? system : focusSystem(model);
  const view = useMemo(() => buildView(model, level, focus, title), [model, level, focus, title]);
  const choices = systems.filter((item) => level === "context" || (model.containers || []).some((row: Row) => row.system === item.id));
  return <div className="env-c4">
    <div className="ux-toolbar">
      <div className="c4-levels" role="tablist" aria-label="Рівень C4">
        {(Object.keys(LEVEL_TITLE) as C4Level[]).map((key, index) => <button key={key} role="tab" aria-selected={level === key} className={level === key ? "active" : ""} onClick={() => setLevel(key)}>
          {index + 1}. {LEVEL_TITLE[key]}</button>)}
      </div>
      {level !== "deployment" && <label>Система <select value={focus || ""} onChange={(event) => setSystem(event.target.value)}>
        {choices.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
      </select></label>}
      <span className="muted">Клік по елементу - його форма поверх діаграми; зміни видно одразу, зберігає кнопка «Зберегти».</span>
      <span className="ux-spacer" />
      <a href={api.environmentDslUrl(environmentId)} download title="Модель контуру як Structurizr DSL (збережена версія): System Context, Container, Deployment">Structurizr DSL</a>
    </div>
    <C4Diagram view={view} selected={picked.id}
      onSelect={(id, kind) => { const collection = collectionOf(model, id, kind); if (collection) onPick({ collection, id }); }}
      aside={picked.id && ["people", "systems", "containers", "nodes"].includes(picked.collection) ? <>
        <div className="ux-toolbar"><b>Елемент діаграми</b><span className="ux-spacer" /><button className="link" onClick={() => onPick({ ...picked, id: null })} aria-label="Закрити панель елемента">✕ закрити</button></div>
        <CollectionEditor model={model} collection={picked.collection} selected={picked.id} compact onChange={onChange} onSelect={(collection, id) => onPick({ collection, id })} />
      </> : null} />
  </div>;
}

/** Forms for every part of the model, plus the whole model as JSON for what has no form (certificates, variables). */
function Editor({ model, meta, picked, onPick, onMeta, onChange }: {
  model: Row; meta: { title: string; description: string }; picked: Picked;
  onPick: (value: Picked) => void; onMeta: (meta: { title: string; description: string }) => void; onChange: (model: Row) => void;
}) {
  const [part, setPart] = useState<Collection | "contour" | "json">("contour");
  const [text, setText] = useState("");
  const [problem, setProblem] = useState("");
  const openJson = () => { setText(JSON.stringify(model, null, 2)); setPart("json"); };
  return <div className="env-editor">
    <nav className="env-tabs sub" role="tablist">
      <button className={part === "contour" ? "active" : ""} onClick={() => setPart("contour")}>Контур</button>
      {COLLECTIONS.map((item) => <button key={item.key} className={part === item.key ? "active" : ""}
        onClick={() => { setPart(item.key); onPick({ collection: item.key, id: picked.collection === item.key ? picked.id : null }); }}>
        {item.title} <small className="muted">{(model[item.key] || []).length}</small></button>)}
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
    </div> : part === "json" ? <>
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

function SecretsPanel({ onError }: { onError: (message: string) => void }) {
  const [rows, setRows] = useState<Row[]>([]);
  const [editing, setEditing] = useState<string | null>(null);
  const [value, setValue] = useState("");
  const load = useCallback(() => api.secrets().then(setRows).catch((error) => onError(String(error))), [onError]);
  useEffect(() => { load(); }, [load]);
  const save = async (name: string) => {
    try { await api.saveSecret(name, value); setEditing(null); setValue(""); load(); } catch (error) { onError(String(error)); }
  };
  return <div className="env-secrets">
    <p className="muted">Ключі й паролі точок входу. Значення вводить відповідальна людина; Aftertime їх не показує й не віддає через API, лише підставляє в запити тестів.</p>
    <table className="env-table"><thead><tr><th>Секрет</th><th>Стан</th><th>Де використовується</th><th /></tr></thead>
      <tbody>{rows.map((row) => <tr key={row.name}>
        <td><code>{row.name}</code></td>
        <td>{row.set ? `задано ${row.updated_at ? new Date(row.updated_at).toLocaleString("uk-UA") : ""}` : <span className="bad">не задано</span>}</td>
        <td>{row.used_by.join(", ") || "—"}</td>
        <td>{editing === row.name
          ? <span className="secret-edit"><input type="password" autoComplete="off" value={value} onChange={(event) => setValue(event.target.value)} aria-label={`Значення ${row.name}`} />
            <button className="primary" disabled={!value} onClick={() => save(row.name)}>Зберегти</button><button onClick={() => { setEditing(null); setValue(""); }}>Скасувати</button></span>
          : <><button onClick={() => { setEditing(row.name); setValue(""); }}>{row.set ? "Замінити" : "Задати"}</button>
            {row.set && <button className="link" onClick={() => window.confirm(`Прибрати секрет ${row.name}?`) && api.deleteSecret(row.name).then(load)}>прибрати</button>}</>}</td>
      </tr>)}</tbody>
    </table>
  </div>;
}
