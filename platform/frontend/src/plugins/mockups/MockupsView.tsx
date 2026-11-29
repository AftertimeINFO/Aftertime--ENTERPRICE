import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { request, type Row } from "../../api";
import type { PluginViewProps } from "../pluginApi";
import { FormPreview } from "./FormPreview";
import { parseHint, summary, toForm, type FForm } from "./formModel";
import { parseForm } from "./vendor/nakidka-core.js";
import type { Compiled } from "./runtime";
import { SpecEditor } from "./SpecEditor";
import "./mockups.css";

/**
 * Plugin «Макети інтерфейсу» (mockups 0.1.0, Aftertime 1.21.0): mockups of 1C forms before the development starts.
 * Left - the list; right - the text in the language of «Накидка» next to the drawn form, approval and history.
 * Every write is sent as a person (``X-Aftertime-Actor: person``): only a person approves a mockup.
 */
export type Mockup = {
  key: string; title: string; task_id: number | null; task_title?: string; status: string; status_title: string;
  description: string; text?: string; lines?: number; version: number; archived: boolean;
  created_by: string; updated_by: string; created_at: string | null; updated_at: string | null;
  decision?: { status: string; by: string; at: string; comment: string } | null;
  /** 0.2.0: 2 - specification v2 (YAML over real forms from EDT), 1 - sketch of «Накидка» */
  format?: number; spec?: string;
  bases?: Record<string, { fqn: string; title: string; imported_at: string; imported_by: string; elements: number }>;
  verification?: Row | null; tests?: Row | null;
};

const BASE = "/plugins/mockups";
const PERSON = { "X-Aftertime-Actor": "person" };

export const mockupsApi = {
  list: (params: Row = {}) => request<Mockup[]>(`${BASE}/forms?${new URLSearchParams(Object.entries(params).filter(([, v]) => v !== undefined && v !== null && v !== "").map(([k, v]) => [k, String(v)]))}`),
  get: (key: string) => request<Mockup>(`${BASE}/forms/${encodeURIComponent(key)}`),
  create: (body: Row) => request<Mockup & { url: string }>(`${BASE}/forms`, { method: "POST", body: JSON.stringify(body), headers: PERSON }),
  save: (key: string, body: Row) => request<Mockup>(`${BASE}/forms/${encodeURIComponent(key)}`, { method: "PUT", body: JSON.stringify(body), headers: PERSON }),
  status: (key: string, body: Row) => request<Mockup>(`${BASE}/forms/${encodeURIComponent(key)}/status`, { method: "POST", body: JSON.stringify(body), headers: PERSON }),
  history: (key: string) => request<Row[]>(`${BASE}/forms/${encodeURIComponent(key)}/history`),
  archive: (key: string) => request<Mockup>(`${BASE}/forms/${encodeURIComponent(key)}`, { method: "DELETE", headers: PERSON }),
  restore: (key: string) => request<Mockup>(`${BASE}/forms/${encodeURIComponent(key)}/restore`, { method: "POST", headers: PERSON }),
  importBase: (key: string, fqn: string) => request<Mockup>(`${BASE}/forms/${encodeURIComponent(key)}/import`, { method: "POST", body: JSON.stringify({ fqn }), headers: PERSON }, 120_000),
  compile: (key: string, spec?: string) => request<Compiled>(`${BASE}/forms/${encodeURIComponent(key)}/compile`, { method: "POST", body: JSON.stringify(spec === undefined ? {} : { spec }) }),
  saveTests: (key: string, results: Row[]) => request<Mockup>(`${BASE}/forms/${encodeURIComponent(key)}/tests`, { method: "POST", body: JSON.stringify({ results }), headers: PERSON }),
  verify: (key: string) => request<Mockup>(`${BASE}/forms/${encodeURIComponent(key)}/verify`, { method: "POST", body: "{}", headers: PERSON }, 180_000),
  example: (name: string) => request<{ spec: string; title: string; task_id: number | null; description: string }>(`${BASE}/examples/${encodeURIComponent(name)}`),
};

export const SPEC_TEMPLATE = `# Макет v2: реальна форма з EDT + доопрацювання задачі + тестові дані + сценарії (довідка - «Довідка формату»)
forms:
  - id: main
    title: Нова форма
    implementation: DataProcessor.Обробка.Forms.Форма   # де форму буде створено (для перевірки реалізації)
    elements:
      - name: Клиент
        kind: field
        field: input
        title: Клієнт
        value: Іваненко Іван
      - name: Записать
        kind: button
        title: Записати
        on: {click: [{message: Записано}]}
state: {}
data: {}
scenarios:
  - name: Кнопка «Записати»
    steps:
      - open: main
      - click: Записать
      - expect: "message == 'Записано'"
`;

export const TEMPLATE = `--- Нова форма ---
< Записати і закрити {КнопкаПоУмолчанию = Истина} | Записати >
Номер: 000001 & від: 01.12.2026
Клієнт: Іваненко Іван__ВО
/Основне
  Коментар: текст
            ______
/Таблиця
  | Номенклатура | Кількість |
  | ------------ | --------: |
  | Лижі         |         1 |
`;

/** Parses a text into a form for drawing; the error is the hint for a person. */
export function useParsed(text: string) {
  const [parsed, setParsed] = useState<{ form: FForm | null; error: string; json: string; formatted: string }>(() => parse(text));
  useEffect(() => {
    const timer = window.setTimeout(() => setParsed(parse(text)), 180);
    return () => window.clearTimeout(timer);
  }, [text]);
  return parsed;
}

function parse(text: string) {
  if (!text.trim()) return { form: null, error: "", json: "", formatted: text };
  const result = parseForm(text, false);
  if (result.error) return { form: null, error: parseHint(result.error), json: "", formatted: text };
  return { form: toForm(result.model), error: "", json: result.json, formatted: text };
}

function keyFromHash(): string | null {
  const match = window.location.hash.match(/^#\/dev\/mockups\/forms\/([^/?#]+)/);
  return match ? decodeURIComponent(match[1]) : null;
}

export function when(value: string | null | undefined): string {
  return value ? new Date(value).toLocaleString("uk-UA", { dateStyle: "short", timeStyle: "short" }) : "";
}

export const WHO: Record<string, string> = { person: "людина", agent: "агент", api: "API" };

export function MockupsView({ onError, state }: PluginViewProps) {
  const [items, setItems] = useState<Mockup[] | null>(null);
  const [filter, setFilter] = useState("");
  const [archived, setArchived] = useState(false);
  const [selected, setSelected] = useState<string | null>(() => (state?.mockup as string) || (state?.id as string) || keyFromHash());
  const load = useCallback(() => mockupsApi.list({ archived: archived || undefined }).then(setItems).catch((error) => onError(String(error.message || error))), [archived, onError]);
  useEffect(() => { load(); }, [load]);
  useEffect(() => { const key = state?.mockup || state?.id; if (key) setSelected(String(key)); }, [state?.mockup, state?.id, state?.at]);
  useEffect(() => { if (!selected && items?.length) setSelected(items[0].key); }, [items, selected]);
  const shown = (items || []).filter((item) => !filter.trim() || `${item.title} ${item.task_id ?? ""} ${item.task_title ?? ""}`.toLowerCase().includes(filter.trim().toLowerCase()));
  const create = async (example?: string) => {
    try {
      const task = state?.task_id ? { task_id: state.task_id, task_title: state.task_title } : {};
      const body = example ? await mockupsApi.example(example) : { title: "Нова форма", spec: SPEC_TEMPLATE };
      const made = await mockupsApi.create({ ...body, ...task });
      await load();
      setSelected(made.key);
    } catch (error: any) { onError(String(error.message || error)); }
  };
  return <div className="mockups">
    <aside className="mockups-list" aria-label="Макети">
      <div className="mockups-list-tools">
        <input placeholder="Пошук: назва, задача" value={filter} onChange={(event) => setFilter(event.target.value)} />
        <button onClick={() => create()} title="Новий макет v2 із зразка">+ Макет</button>
        <button onClick={() => create("task-26089")} title="Приклад: задача #26089 - кнопка «Склад» на РМОП і вікно залишків">Приклад</button>
      </div>
      <label className="mockup-note"><input type="checkbox" checked={archived} onChange={(event) => setArchived(event.target.checked)} /> показати архівні</label>
      {items === null && <p className="plugin-note">Завантаження…</p>}
      {items !== null && !shown.length && <p className="plugin-note">Макетів немає. «+ Макет» створює новий із зразка; агент задачі може запропонувати свій.</p>}
      {shown.map((item) => <button key={item.key} className={`mockup-item ${item.key === selected ? "active" : ""}`} onClick={() => setSelected(item.key)}>
        <b>{item.title}</b>
        <span className={`mockup-status st-${item.status}`}>{item.status_title}{item.archived ? " · архів" : ""}</span>
        <small>{item.task_id ? `#${item.task_id} ` : ""}{item.task_title || ""}</small>
        <small>v{item.version} · {when(item.updated_at)} · {WHO[item.updated_by] || item.updated_by}</small>
      </button>)}
    </aside>
    {selected
      ? (items?.find((item) => item.key === selected)?.format ?? 2) >= 2
        ? <SpecEditor key={selected} mockupKey={selected} onError={onError} onChanged={load} />
        : <MockupEditor key={selected} mockupKey={selected} onError={onError} onChanged={load} />
      : <p className="plugin-note">Оберіть або створіть макет.</p>}
  </div>;
}

function MockupEditor({ mockupKey, onError, onChanged }: { mockupKey: string; onError: (message: string) => void; onChanged: () => void }) {
  const [item, setItem] = useState<Mockup | null>(null);
  const [draft, setDraft] = useState<{ title: string; text: string; description: string; task_id: string }>({ title: "", text: "", description: "", task_id: "" });
  const [comment, setComment] = useState("");
  const [history, setHistory] = useState<Row[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState("");
  const take = (next: Mockup) => {
    setItem(next);
    setDraft({ title: next.title, text: next.text || "", description: next.description || "", task_id: next.task_id ? String(next.task_id) : "" });
  };
  useEffect(() => {
    mockupsApi.get(mockupKey).then(take).catch((error) => onError(String(error.message || error)));
  }, [mockupKey, onError]);
  const parsed = useParsed(draft.text);
  const dirty = !!item && (draft.title !== item.title || draft.text !== (item.text || "") || draft.description !== (item.description || "") || draft.task_id !== (item.task_id ? String(item.task_id) : ""));
  const counts = useMemo(() => summary(parsed.form), [parsed.form]);
  const run = async (action: () => Promise<Mockup>, message: string) => {
    setBusy(true);
    try {
      take(await action());
      setSaved(message);
      onChanged();
      if (history) setHistory(await mockupsApi.history(mockupKey));
    } catch (error: any) { onError(String(error.message || error)); } finally { setBusy(false); }
  };
  if (!item) return <p className="plugin-note">Завантаження макета…</p>;
  const save = () => run(() => mockupsApi.save(mockupKey, { ...draft, task_id: draft.task_id.trim() || null, expect_version: item.version }), "Збережено");
  const setStatus = (status: string) => run(async () => {
    if (dirty) await mockupsApi.save(mockupKey, { ...draft, task_id: draft.task_id.trim() || null, expect_version: item.version });
    const fresh = await mockupsApi.get(mockupKey);
    return mockupsApi.status(mockupKey, { status, comment, expect_version: fresh.version });
  }, "Стан змінено");
  const format = () => {
    const result = parseForm(draft.text, true);
    if (result.error) onError(parseHint(result.error));
    else setDraft((value) => ({ ...value, text: result.text }));
  };
  const download = () => {
    const blob = new Blob([parsed.json], { type: "application/json" });
    const link = document.createElement("a");
    link.href = URL.createObjectURL(blob);
    link.download = `${item.title || "maket"}.nakidka.json`;
    link.click();
    URL.revokeObjectURL(link.href);
  };
  const link = `${window.location.origin}${window.location.pathname}#/dev/mockups/forms/${item.key}`;
  return <section className="mockup-edit" aria-label={`Макет ${item.title}`}>
    <div className="mockup-head">
      <input className="mockup-title" aria-label="Назва макета" value={draft.title} onChange={(event) => setDraft({ ...draft, title: event.target.value })} />
      <span className={`mockup-status st-${item.status}`}>{item.status_title}</span>
      <span className="mockup-note">версія {item.version} · {when(item.updated_at)} · {WHO[item.updated_by] || item.updated_by}</span>
    </div>
    <div className="mockup-meta">
      <label htmlFor="mockup-task">Задача Bitrix24</label>
      <input id="mockup-task" placeholder="номер задачі, напр. 26100" value={draft.task_id} onChange={(event) => setDraft({ ...draft, task_id: event.target.value })} />
      <label htmlFor="mockup-desc">Опис для агента</label>
      <textarea id="mockup-desc" placeholder="Що це за форма, звідки відкривається, що важливо" value={draft.description} onChange={(event) => setDraft({ ...draft, description: event.target.value })} />
    </div>
    <div className="mockup-split">
      <div className="mockup-source">
        <div className="mockup-source-bar">
          <span>Текст макета («Накидка»)</span>
          <button onClick={format} title="Вирівняти колонки й позначки, як «Накидка»">Форматувати</button>
          <a href="/api/v1/plugins/mockups/language" target="_blank" rel="noreferrer">Довідка мови</a>
        </div>
        <CodeArea value={draft.text} onChange={(text) => setDraft({ ...draft, text })} />
      </div>
      <div className="mockup-preview">
        {parsed.error && <div className="mockup-error">{parsed.error}</div>}
        {parsed.form ? <FormPreview form={parsed.form} /> : !parsed.error && <p className="mockup-note">Порожній макет.</p>}
        {parsed.form && <p className="mockup-note">Елементів: {Object.values(counts).reduce((a, b) => a + b, 0)} · вигляд наближений до 1С «Таксі»; точний - в обробці «Накидка» в 1С (кнопка «JSON для 1С»).</p>}
      </div>
    </div>
    <div className="mockup-actions">
      <button disabled={busy || !dirty} onClick={save}>Зберегти</button>
      {item.status !== "review" && <button disabled={busy || !draft.text.trim()} onClick={() => setStatus("review")}>На погодження</button>}
      <button disabled={busy || !draft.text.trim() || !!parsed.error} onClick={download} title="Модель форми для обробки «Накидка» в 1С">JSON для 1С</button>
      <button onClick={() => navigator.clipboard?.writeText(link).then(() => setSaved("Посилання скопійовано"))}>Посилання</button>
      <span className="spacer" />
      {saved && <span className="mockup-note">{saved}</span>}
      <button onClick={async () => setHistory(history ? null : await mockupsApi.history(mockupKey))}>{history ? "Сховати історію" : "Історія"}</button>
      {!item.archived
        ? <button disabled={busy} onClick={() => run(() => mockupsApi.archive(mockupKey), "У архіві")}>В архів</button>
        : <button disabled={busy} onClick={() => run(() => request<Mockup>(`${BASE}/forms/${encodeURIComponent(mockupKey)}/restore`, { method: "POST", headers: PERSON }), "Відновлено")}>Відновити</button>}
    </div>
    <div className="mockup-decision">
      <textarea placeholder="Коментар до рішення (що виправити або чому погоджено)" value={comment} onChange={(event) => setComment(event.target.value)} />
      <button disabled={busy || !draft.text.trim() || !!parsed.error} onClick={() => setStatus("approved")}>Погодити</button>
      <button disabled={busy} onClick={() => setStatus("rejected")}>Відхилити</button>
    </div>
    {item.decision?.comment && <p className="mockup-note">Рішення «{item.status_title}» ({WHO[item.decision.by] || item.decision.by}, {when(item.decision.at)}): {item.decision.comment}</p>}
    {history && <div className="mockup-history"><table><tbody>{history.map((row) => <tr key={row.version}>
      <td>v{row.version}</td><td>{when(row.created_at)}</td><td>{WHO[row.author] || row.author}</td><td>{row.note || ""}</td>
      <td><button onClick={() => setDraft((value) => ({ ...value, text: row.text || "" }))} title="Підставити текст цієї версії в редактор (зберегти - окремо)">Текст</button></td>
    </tr>)}</tbody></table></div>}
  </section>;
}

/** A plain editor with line numbers (Monaco is not needed for a few dozen lines and keeps the chunk small). */
export function CodeArea({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  const area = useRef<HTMLTextAreaElement>(null);
  const lines = Math.max(1, value.split("\n").length);
  useEffect(() => {
    const element = area.current;
    if (element) { element.style.height = "auto"; element.style.height = `${element.scrollHeight}px`; }
  }, [value]);
  const onKey = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key !== "Tab") return;
    event.preventDefault();
    const element = event.currentTarget, start = element.selectionStart, end = element.selectionEnd;
    onChange(`${value.slice(0, start)}  ${value.slice(end)}`);
    window.requestAnimationFrame(() => { element.selectionStart = element.selectionEnd = start + 2; });
  };
  return <div className="mockup-code">
    <pre className="mockup-lines" aria-hidden="true">{Array.from({ length: lines }, (_, index) => index + 1).join("\n")}</pre>
    <textarea ref={area} spellCheck={false} aria-label="Текст макета" value={value} onChange={(event) => onChange(event.target.value)} onKeyDown={onKey} />
  </div>;
}
