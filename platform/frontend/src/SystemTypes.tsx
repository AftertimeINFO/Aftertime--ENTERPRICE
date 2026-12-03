import { createContext, Fragment, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { api, request, type Row } from "./api";

/**
 * 1.84.0 (вимога користувача 03.12): «Контури → Типи систем» - the types of the systems of the contour models and the
 * parameters an integration with each needs (address, token, server of an exchange node…). A system of a model gets a
 * type in its form and then the fields of these parameters; a parameter «секрет» holds the name of a secret only.
 */
let cached: Promise<Row> | null = null;
export function loadSystemTypes(refresh = false): Promise<Row> {
  if (!cached || refresh) cached = api.systemTypes().catch((error) => { cached = null; throw error; });
  return cached;
}

export function useSystemTypes(): Row[] | null {
  const [types, setTypes] = useState<Row[] | null>(null);
  useEffect(() => { let alive = true; loadSystemTypes().then((row) => { if (alive) setTypes(row.types || []); }).catch(() => { if (alive) setTypes([]); }); return () => { alive = false; }; }, []);
  return types;
}

type ParamRow = { key: string; title: string; kind: string; required: boolean; hint: string; options: string };
type TypeRow = { key: string; title: string; description: string; params: ParamRow[] };
const toRows = (types: Row[]): TypeRow[] => types.map((item) => ({ key: item.key, title: item.title, description: item.description || "",
  params: (item.params || []).map((param: Row) => ({ key: param.key, title: param.title, kind: param.kind || "text", required: !!param.required, hint: param.hint || "", options: (param.options || []).join(", ") })) }));

export function SystemTypesPanel({ onError }: { onError: (message: string) => void }) {
  const [data, setData] = useState<Row | null>(null), [rows, setRows] = useState<TypeRow[]>([]), [open, setOpen] = useState<number | null>(null);
  const [busy, setBusy] = useState(false), [saved, setSaved] = useState(""), [problem, setProblem] = useState("");
  const take = useCallback((row: Row) => { setData(row); setRows(toRows(row.types || [])); }, []);
  useEffect(() => { loadSystemTypes(true).then(take).catch((error) => onError(String(error.message || error))); }, [take, onError]);
  const kinds: Row = data?.kinds || {};
  const setType = (index: number, patch: Partial<TypeRow>) => setRows(rows.map((row, at) => at === index ? { ...row, ...patch } : row));
  const setParam = (index: number, number: number, patch: Partial<ParamRow>) =>
    setType(index, { params: rows[index].params.map((param, at) => at === number ? { ...param, ...patch } : param) });
  const save = (body: Row, note: string) => {
    setBusy(true); setSaved(""); setProblem("");
    api.saveSystemTypes(body).then((row) => { take(row); loadSystemTypes(true); setSaved(note); })
      .catch((error) => setProblem(String(error.message || error))).finally(() => setBusy(false));
  };
  const payload = () => ({ types: rows.map((row) => ({ ...row, params: row.params.map((param) => ({ ...param, options: param.options.split(",").map((item) => item.trim()).filter(Boolean) })) })) });
  return <div className="system-types">
    <p className="muted">Тип системи визначає, які параметри інтеграції з нею вказуються в її картці на діаграмі (адреса, токен, сервер вузла обміну…).
      Параметр «секрет» зберігає лише назву секрету з «Контури → Секрети», не значення.</p>
    <table className="env-table">
      <thead><tr><th>Ключ</th><th>Назва</th><th>Опис</th><th>Параметри</th><th /></tr></thead>
      <tbody>{rows.map((row, index) => <Fragment key={index}>
        <tr className={`clickable ${open === index ? "active" : ""}`} onClick={() => setOpen(open === index ? null : index)}>
          <td>{row.key || <span className="muted">новий</span>}</td><td>{row.title}</td><td className="muted">{row.description}</td>
          <td>{row.params.map((param) => `${param.title}${param.required ? "*" : ""}`).join(", ") || <span className="muted">—</span>}</td>
          <td><button className="link" onClick={(event) => { event.stopPropagation(); setRows(rows.filter((_, at) => at !== index)); setOpen(null); }}>видалити</button></td>
        </tr>
        {open === index && <tr><td colSpan={5}>
          <div className="system-type-form">
            <label>Ключ <input value={row.key} onChange={(event) => setType(index, { key: event.target.value })} placeholder="hms" /></label>
            <label>Назва <input value={row.title} onChange={(event) => setType(index, { title: event.target.value })} /></label>
            <label className="wide">Опис <input value={row.description} onChange={(event) => setType(index, { description: event.target.value })} /></label>
          </div>
          <table className="env-table system-type-params">
            <thead><tr><th>Ключ</th><th>Назва</th><th>Вид</th><th>Обов'язковий</th><th>Підказка</th><th>Варіанти (вибір)</th><th /></tr></thead>
            <tbody>{row.params.map((param, number) => <tr key={number}>
              <td><input value={param.key} onChange={(event) => setParam(index, number, { key: event.target.value })} size={12} /></td>
              <td><input value={param.title} onChange={(event) => setParam(index, number, { title: event.target.value })} /></td>
              <td><select value={param.kind} onChange={(event) => setParam(index, number, { kind: event.target.value })}>
                {Object.entries(kinds).map(([key, title]) => <option key={key} value={key}>{String(title)}</option>)}</select></td>
              <td><input type="checkbox" checked={param.required} onChange={(event) => setParam(index, number, { required: event.target.checked })} /></td>
              <td><input value={param.hint} onChange={(event) => setParam(index, number, { hint: event.target.value })} /></td>
              <td><input value={param.options} disabled={param.kind !== "select"} onChange={(event) => setParam(index, number, { options: event.target.value })} placeholder="через кому" /></td>
              <td><button className="link" onClick={() => setType(index, { params: row.params.filter((_, at) => at !== number) })}>✕</button></td>
            </tr>)}</tbody>
          </table>
          <button onClick={() => setType(index, { params: [...row.params, { key: "", title: "", kind: "text", required: false, hint: "", options: "" }] })}>＋ Параметр</button>
        </td></tr>}
      </Fragment>)}</tbody>
    </table>
    <div className="model-actions">
      <button onClick={() => { setRows([...rows, { key: "", title: "", description: "", params: [] }]); setOpen(rows.length); }}>＋ Тип системи</button>
      <button disabled={busy} onClick={() => save(payload(), "Збережено")}>Зберегти</button>
      {data?.custom && <button disabled={busy} onClick={() => { if (window.confirm("Повернути типи систем за замовчуванням?")) save({ reset: true }, "Типи за замовчуванням"); }}>За замовчуванням</button>}
      {saved && <span className="saved">{saved}</span>}
    </div>
    {problem && <p className="late">{problem}</p>}
  </div>;
}

/** The type of a system and the fields of its parameters in the form of an element (1.84.0). */
export function SystemTypeFields({ item, secretNames, onChange, secretField, nodes }: { item: Row; secretNames: string[] | null; onChange: (item: Row) => void;
  /** 1.85.0: the field of a parameter «секрет» (value in the secret store); without it - the choice of a secret by name */
  secretField?: (param: Row, value: string | undefined, choose: (name: string | undefined) => void) => ReactNode;
  /** 1.85.0: nodes of the contour for a parameter «вузол контуру» */ nodes?: { id: string; name: string }[] }) {
  const types = useSystemTypes();
  const kind = (types || []).find((row) => row.key === item.system_type);
  const values: Row = item.params && typeof item.params === "object" ? item.params : {};
  const setValue = (key: string, value: unknown) => {
    const next = { ...values, [key]: value };
    if (value === "" || value === undefined || value === false) delete next[key];
    const row: Row = { ...item, params: next };
    if (!Object.keys(next).length) delete row.params;
    onChange(row);
  };
  const missing = (kind?.params || []).filter((param: Row) => param.required && (values[param.key] === undefined || values[param.key] === ""));
  return <>
    <label>
      <span>Тип системи <small className="muted">· «Контури → Типи систем»</small></span>
      <select value={item.system_type || ""} onChange={(event) => { const row: Row = { ...item, system_type: event.target.value || undefined }; if (!row.system_type) delete row.system_type; onChange(row); }}>
        <option value="">—</option>{(types || []).map((row) => <option key={row.key} value={row.key}>{row.title}</option>)}
        {item.system_type && types && !kind && <option value={item.system_type}>⚠ {item.system_type} (типу немає)</option>}
      </select>
    </label>
    {kind && <div className="wide model-params">
      <span>Параметри інтеграції: {kind.title}{kind.description ? <small className="muted"> · {kind.description}</small> : null}</span>
      {missing.length > 0 && <small className="late">Не вказано обов'язкові: {missing.map((param: Row) => param.title).join(", ")}</small>}
      <div className="model-fields">{(kind.params || []).map((param: Row) => {
        const value = values[param.key];
        let input;
        if (param.kind === "bool") input = <input type="checkbox" checked={!!value} onChange={(event) => setValue(param.key, event.target.checked)} />;
        else if (param.kind === "number") input = <input type="number" value={value ?? ""} onChange={(event) => setValue(param.key, event.target.value === "" ? undefined : Number(event.target.value))} />;
        else if (param.kind === "select") input = <select value={value || ""} onChange={(event) => setValue(param.key, event.target.value)}>
          <option value="">—</option>{(param.options || []).map((option: string) => <option key={option}>{option}</option>)}</select>;
        else if (param.kind === "secret" && secretField) input = secretField(param, value, (name) => setValue(param.key, name));
        else if (param.kind === "node") input = <select value={value || ""} onChange={(event) => setValue(param.key, event.target.value)}>
          <option value="">—</option>{(nodes || []).map((node) => <option key={node.id} value={node.id}>{node.name} ({node.id})</option>)}
          {value && nodes && !nodes.some((node) => node.id === value) && <option value={value}>⚠ {value} (вузла немає)</option>}</select>;
        else if (param.kind === "secret") {
          const known = !value || !secretNames || secretNames.includes(value);
          input = <select value={known ? value || "" : "__unknown__"} onChange={(event) => setValue(param.key, event.target.value === "__unknown__" ? value : event.target.value)}>
            <option value="">не задано</option>{(secretNames || []).map((name) => <option key={name} value={name}>секрет: {name}</option>)}
            {!known && <option value="__unknown__">⚠ невідомий секрет - виберіть інший</option>}</select>;
        } else input = <input type={param.kind === "url" ? "url" : "text"} value={value ?? ""} placeholder={param.kind === "url" ? "https://…" : ""} onChange={(event) => setValue(param.key, event.target.value)} />;
        return <label key={param.key} className={param.kind === "secret" && secretField ? "wide" : ""}><span title={param.hint || undefined}>{param.title}{param.required ? " *" : ""}{param.hint && <small className="muted"> · {param.hint}</small>}</span>{input}</label>;
      })}</div>
    </div>}
  </>;
}

/** 1.84.0: the documentation of a block - notes of «Документація» (a path in the vault) or links; opened from the form. */
/** 1.90.0: the contour the documentation of blocks is added for (its files go to <folder>/<contour>/<block>/). */
export const DocsContext = createContext<{ environment?: string }>({});

const readBase64 = (file: File) => new Promise<string>((resolve, reject) => {
  const reader = new FileReader();
  reader.onload = () => resolve(String(reader.result || "").replace(/^data:[^,]*,/, ""));
  reader.onerror = () => reject(reader.error);
  reader.readAsDataURL(file);
});

/**
 * 1.84.0, 1.90.0: the documentation of a block. Added from the interface: «⬆ Файл» (PDF, picture, markdown) and
 * «✎ Нотатка» are written into the folder of the setting «Тека документації блоків» of «Документація»
 * (<folder>/<contour>/<block>/); «＋ Наявний документ» - a path in the vault or a link. On the diagram the block gets «📄».
 */
export function DocsField({ item, onChange }: { item: Row; onChange: (item: Row) => void }) {
  const { environment } = useContext(DocsContext);
  const docs: Row[] = Array.isArray(item.docs) ? item.docs : [];
  const set = (next: Row[]) => { const row: Row = { ...item, docs: next }; if (!next.length) delete row.docs; onChange(row); };
  const [config, setConfig] = useState<Row | null>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  const [writing, setWriting] = useState<{ title: string; markdown: string } | null>(null);
  const [copying, setCopying] = useState<number | null>(null);
  // 1.94.0: a local copy of a document given by a link (read without the network; the link stays the original)
  const copyOf = async (index: number) => {
    const doc = docs[index];
    if (!environment || !doc?.target) return;
    setCopying(index); setProblem("");
    try {
      // 1.96.0: a page brings its whole site section (up to a couple of minutes); other links to the same section get their copies
      const answer = await request<Row>("/plugins/vault/blocks/copy", { method: "POST", body: JSON.stringify({ environment, element: item.id, url: doc.target, title: doc.title || "" }) }, 200_000);
      const copies: Record<string, string> = answer.copies || {};
      const key = (url: string) => url.split("#")[0].split("?")[0].replace(/\/index\.html?$/i, "/");
      set(docs.map((row, at) => at === index ? { ...row, copy: answer.path, copied_at: answer.copied_at, title: row.title || answer.title }
        : /^https?:/i.test(String(row.target || "")) && copies[key(String(row.target))] ? { ...row, copy: copies[key(String(row.target))], copied_at: answer.copied_at } : row));
    } catch (error) { setProblem(String((error as Error).message || error)); } finally { setCopying(null); }
  };
  const fileInput = useRef<HTMLInputElement>(null);
  useEffect(() => { request<Row>("/plugins/vault/blocks/config").then(setConfig).catch((error) => setProblem(String(error.message || error))); }, []);
  const canWrite = !!environment && !!item.id && !!config?.writable;
  const folder = config ? `${config.folder ? `${config.folder}/` : ""}${environment || "<контур>"}/${item.id || "<блок>"}/` : "";
  // a file of the vault (PDF, picture) opens as a file, a note - in «Документація»
  const href = (target: string) => /^https?:\/\//i.test(target) ? target : /\.md$/i.test(target) ? `#/dev/vault/notes/${encodeURIComponent(target)}`
    : `${import.meta.env.VITE_API_URL || "/api/v1"}/plugins/vault/file?path=${encodeURIComponent(target)}`;
  const upload = async (files: FileList | null) => {
    if (!files?.length || !environment) return;
    setBusy(true); setProblem("");
    try {
      const added: Row[] = [];
      for (const file of [...files]) {
        if (config?.max_mb && file.size > config.max_mb * 1024 * 1024) throw new Error(`${file.name}: більший за ${config.max_mb} МБ`);
        const answer = await request<Row>("/plugins/vault/blocks/upload", { method: "POST", body: JSON.stringify({ environment, element: item.id, name: file.name, content: await readBase64(file) }) }, 120_000);
        added.push({ title: file.name.replace(/\.[^.]+$/, ""), target: answer.path });
      }
      set([...docs, ...added]);
    } catch (error) { setProblem(String((error as Error).message || error)); } finally { setBusy(false); if (fileInput.current) fileInput.current.value = ""; }
  };
  const saveNote = async () => {
    if (!writing || !environment) return;
    setBusy(true); setProblem("");
    try {
      const answer = await request<Row>("/plugins/vault/blocks/note", { method: "POST", body: JSON.stringify({ environment, element: item.id, ...writing }) });
      set([...docs, { title: writing.title, target: answer.path }]);
      setWriting(null);
    } catch (error) { setProblem(String((error as Error).message || error)); } finally { setBusy(false); }
  };
  return <div className="wide model-docs">
    <span>Документація <small className="muted">· на блоці - кнопка «📄»{folder ? <> · нові файли й нотатки - у <code>{folder}</code></> : null}</small></span>
    {docs.map((doc, index) => <div key={index} className="model-doc">
      <input value={doc.title || ""} placeholder="Назва" onChange={(event) => set(docs.map((row, at) => at === index ? { ...row, title: event.target.value } : row))} />
      <input value={doc.target || ""} placeholder="шлях у «Документації» або https://…" onChange={(event) => set(docs.map((row, at) => at === index ? { ...row, target: event.target.value.trim() } : row))} />
      {doc.target && <a href={href(doc.target)} target={/^https?:/i.test(doc.target) ? "_blank" : undefined} rel="noreferrer" title="Відкрити">↗</a>}
      {/^https?:\/\//i.test(doc.target || "") && <span className="model-doc-copy">
        {doc.copy && <a href={href(doc.copy)} target={/\.md$/i.test(doc.copy) ? undefined : "_blank"} rel="noreferrer" title={`Локальна копія: ${doc.copy}`}>копія {String(doc.copied_at || "").slice(0, 10)}</a>}
        <button type="button" className="link" disabled={!canWrite || copying !== null} onClick={() => copyOf(index)}
          title={doc.copy ? "Оновити локальну копію сторінки" : "Зберегти локальну копію сторінки (markdown або PDF) у теку блоку - її читають люди й агенти без мережі"}>
          {copying === index ? "…" : doc.copy ? "⟳" : "📥 копія"}</button></span>}
      <button type="button" className="link" onClick={() => set(docs.filter((_, at) => at !== index))} title="Прибрати з блоку (файл лишається в теці)">✕</button>
    </div>)}
    {writing && <div className="model-doc-note">
      <input value={writing.title} placeholder="Назва нотатки" autoFocus onChange={(event) => setWriting({ ...writing, title: event.target.value })} />
      <textarea rows={6} value={writing.markdown} placeholder="Текст (markdown): кроки, налаштування, контакти…" onChange={(event) => setWriting({ ...writing, markdown: event.target.value })} />
      <span className="model-doc-actions"><button type="button" className="primary" disabled={busy || !writing.title.trim()} onClick={saveNote}>{busy ? "…" : "Зберегти нотатку"}</button>
        <button type="button" disabled={busy} onClick={() => setWriting(null)}>Скасувати</button></span>
    </div>}
    <span className="model-doc-actions">
      <input ref={fileInput} type="file" hidden multiple accept={(config?.accept || [".pdf", ".md", ".png", ".jpg", ".svg"]).join(",")} onChange={(event) => upload(event.target.files)} />
      <button type="button" disabled={!canWrite || busy} onClick={() => fileInput.current?.click()}
        title={canWrite ? `Завантажити файл (PDF, картинка, markdown) у ${folder}` : "Збережіть блок у контурі; тека документації має бути доступна на запис"}>{busy ? "…" : "⬆ Файл"}</button>
      <button type="button" disabled={!canWrite || busy || !!writing} onClick={() => setWriting({ title: "", markdown: "" })} title={`Нова нотатка в ${folder}`}>✎ Нотатка</button>
      <button type="button" onClick={() => set([...docs, { title: "", target: "" }])} title="Наявний документ «Документації» (шлях) або посилання https://…">＋ Наявний документ</button>
    </span>
    {problem && <small className="bad">{problem}</small>}
    {config && !config.writable && <small className="muted">Тека документації лише для читання - додавайте файли через git чи Obsidian (або змонтуйте її на запис).</small>}
  </div>;
}

/** Links of the documentation of a block, for the panel of the diagram (read only). */
export function DocLinks({ item }: { item?: Row | null }) {
  const docs: Row[] = Array.isArray(item?.docs) ? item!.docs.filter((doc: Row) => doc?.target) : [];
  if (!docs.length) return null;
  const href = (target: string) => /^https?:\/\//i.test(target) ? target : /\.md$/i.test(target) ? `#/dev/vault/notes/${encodeURIComponent(target)}`
    : `${import.meta.env.VITE_API_URL || "/api/v1"}/plugins/vault/file?path=${encodeURIComponent(target)}`;   // 1.90.0: a PDF opens as a file
  return <div className="model-doc-links">📄 {docs.map((doc, index) => <a key={index} href={href(doc.target)}
    target={/^https?:/i.test(doc.target) ? "_blank" : undefined} rel="noreferrer">{doc.title || doc.target}</a>)}</div>;
}
