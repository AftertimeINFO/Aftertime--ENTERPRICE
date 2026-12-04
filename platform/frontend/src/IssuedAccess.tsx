import { useCallback, useContext, useEffect, useRef, useState } from "react";
import { request, type Row } from "./api";
import { DocsContext } from "./SystemTypes";

/**
 * 1.104.0: access WE issued to a partner (a token, an API key, a login, a password, a webhook secret given to iRent,
 * Bitrix24, a web client…). The parameters and the API keys of a block are what was given to us; this list is the other
 * direction. The value lives in the secret store: set it, or «🎲 Згенерувати» a new token; «👁 Показати» (right
 * «secrets.reveal», 30 s, in the journal) - to hand it over.
 */
const KINDS: [string, string][] = [["token", "Токен"], ["apikey", "Ключ API"], ["login", "Логін"], ["password", "Пароль"], ["webhook", "Секрет вебхука"], ["other", "Інше"]];
const slug = (text: string) => text.toLowerCase().replace(/[^a-z0-9_.-]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40);

export function issuedOf(item: Row | null | undefined): Row[] {
  return Array.isArray(item?.issued) ? item!.issued.filter((entry: Row) => entry && entry.id) : [];
}

function IssuedKey({ environment, element, entry }: { environment: string; element: string; entry: Row }) {
  const path = `/lab/environments/${encodeURIComponent(environment)}/elements/${encodeURIComponent(element)}/issued/${encodeURIComponent(entry.id)}`;
  const [state, setState] = useState<Row | null>(null);
  const [missing, setMissing] = useState("");
  const [draft, setDraft] = useState("");
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [shown, setShown] = useState<string | null>(null);
  const [problem, setProblem] = useState("");
  const hide = useRef<number | undefined>(undefined);
  const load = useCallback(() => { setMissing(""); request<Row>(path).then(setState).catch((error) => { setState(null); setMissing(String(error.message || error)); }); }, [path]);
  useEffect(() => { load(); }, [load, entry.secret]);
  useEffect(() => () => window.clearTimeout(hide.current), []);
  const act = async (call: () => Promise<Row>) => {
    setBusy(true); setProblem("");
    try { setState(await call()); setEditing(false); setDraft(""); setShown(null); } catch (error) { setProblem(String((error as Error).message || error)); } finally { setBusy(false); }
  };
  const reveal = async () => {
    setBusy(true); setProblem("");
    try {
      const answer = await request<Row>(`${path}/reveal`, { method: "POST" });
      setShown(String(answer.value ?? ""));
      window.clearTimeout(hide.current);
      hide.current = window.setTimeout(() => setShown(null), 30_000);
    } catch (error) { setProblem(String((error as Error).message || error)); } finally { setBusy(false); }
  };
  if (missing) return <small className="muted" title={missing}>збережіть контур, щоб задати значення</small>;
  if (!state) return <small className="muted">…</small>;
  return <span className="param-secret-row issued-key">
    {state.set ? <span className="ok" title={`Секрет ${state.credential} у сховищі «${state.store}»`}>задано{state.updated_at ? ` ${new Date(state.updated_at).toLocaleDateString("uk-UA")}` : ""}</span>
      : <span className="bad">не задано</span>}
    {editing ? <>
      <input type="password" autoComplete="new-password" autoFocus value={draft} onChange={(event) => setDraft(event.target.value)} aria-label={`Значення «${entry.title || entry.id}»`}
        onKeyDown={(event) => { if (event.key === "Enter" && draft && !busy) void act(() => request<Row>(path, { method: "PUT", body: JSON.stringify({ value: draft }) })); if (event.key === "Escape") setEditing(false); }} />
      <button type="button" className="primary" disabled={!draft || busy} onClick={() => act(() => request<Row>(path, { method: "PUT", body: JSON.stringify({ value: draft }) }))}>Зберегти</button>
      <button type="button" disabled={busy} onClick={() => { setEditing(false); setDraft(""); }}>Скасувати</button>
    </> : <>
      {state.can_set && <button type="button" onClick={() => setEditing(true)}>{state.set ? "Змінити" : "Задати"}</button>}
      {state.can_set && <button type="button" disabled={busy} title="Новий випадковий токен (32 байти); старий перестане діяти, коли ви заміните його в системі, що перевіряє"
        onClick={() => (!state.set || window.confirm("Згенерувати нове значення? Попереднє буде замінено в сховищі.")) && act(() => request<Row>(path, { method: "PUT", body: JSON.stringify({ generate: true }) }))}>🎲 Згенерувати</button>}
      {state.set && state.can_reveal && (shown === null
        ? <button type="button" disabled={busy} onClick={reveal} title="Показати на 30 секунд, щоб передати (перегляд записується в журнал)">👁 Показати</button>
        : <span className="param-secret-shown">
          <input readOnly value={shown} aria-label={`Значення «${entry.title || entry.id}»`} onFocus={(event) => event.currentTarget.select()} />
          <button type="button" onClick={() => { void navigator.clipboard?.writeText(shown); }} title="Скопіювати">⧉</button>
          <button type="button" onClick={() => setShown(null)}>Сховати</button>
        </span>)}
      {state.set && state.own && state.can_set && <button type="button" className="danger-action" disabled={busy} title="Видалити значення зі сховища"
        onClick={() => window.confirm(`Видалити значення «${entry.title || entry.id}» зі сховища секретів?`) && act(() => request<Row>(path, { method: "DELETE" }))}>🗑</button>}
    </>}
    {problem && <small className="bad">{problem}</small>}
  </span>;
}

/** The list «Видані нами доступи» in the form of a block. */
export function IssuedField({ item, model, onChange }: { item: Row; model?: Row; onChange: (item: Row) => void }) {
  const { environment } = useContext(DocsContext);
  const entries: Row[] = Array.isArray(item.issued) ? item.issued : [];
  const set = (next: Row[]) => { const row: Row = { ...item, issued: next }; if (!next.length) delete row.issued; onChange(row); };
  const edit = (index: number, change: Row) => set(entries.map((entry, at) => (at === index ? { ...entry, ...change } : entry)));
  const blocks: Row[] = ["systems", "containers", "nodes"].flatMap((collection) => (model?.[collection] || []) as Row[]).filter((row) => row?.id && row.id !== item.id);
  return <div className="wide model-issued">
    <span>Видані нами доступи <small className="muted">· токени, ключі, логіни й паролі, які ми дали цій системі (значення - у сховищі секретів; параметри й API вище - доступи, надані нам)</small></span>
    {entries.map((entry, index) => <div key={index} className="model-issued-row">
      <input value={entry.title || ""} placeholder="Що видано (напр. ключ APISIX)" onChange={(event) => edit(index, { title: event.target.value, ...(entry.id ? {} : { id: slug(event.target.value) || `access${index + 1}` }) })} />
      <select value={entry.kind || "token"} onChange={(event) => edit(index, { kind: event.target.value })} aria-label="Вид доступу">
        {KINDS.map(([value, title]) => <option key={value} value={value}>{title}</option>)}</select>
      <select value={entry.by || ""} onChange={(event) => edit(index, { by: event.target.value || undefined })} aria-label="Хто перевіряє" title="Наш блок, що перевіряє цей доступ (шлюз, сервіс)">
        <option value="">хто перевіряє…</option>
        {blocks.map((row) => <option key={row.id} value={row.id}>{row.name || row.id}</option>)}</select>
      <input value={entry.consumer || ""} placeholder="consumer / логін" className="model-issued-short" onChange={(event) => edit(index, { consumer: event.target.value.trim() || undefined })} />
      <input type="date" value={entry.issued_at || ""} title="Видано" onChange={(event) => edit(index, { issued_at: event.target.value || undefined })} />
      <input type="date" value={entry.expires || ""} title="Діє до" onChange={(event) => edit(index, { expires: event.target.value || undefined })} />
      <input value={entry.secret || ""} placeholder="спільний секрет (назва) - необов'язково" className="model-issued-short"
        title="Назва наявного секрету; порожньо - власний секрет цього доступу" onChange={(event) => edit(index, { secret: event.target.value.trim() || undefined })} />
      <input value={entry.note || ""} placeholder="Примітка: кому передано, де налаштовано" className="model-issued-note" onChange={(event) => edit(index, { note: event.target.value || undefined })} />
      {environment && entry.id && <IssuedKey environment={environment} element={String(item.id)} entry={entry} />}
      <button type="button" className="link" onClick={() => set(entries.filter((_, at) => at !== index))} title="Прибрати зі списку (значення у сховищі лишається, доки його не видалено)">✕</button>
    </div>)}
    <span className="model-doc-actions"><button type="button" onClick={() => set([...entries, { id: `access${entries.length + 1}`, title: "", kind: "token" }])}>＋ Виданий доступ</button></span>
  </div>;
}

/** Read-only list for the side panel of the diagram. */
export function IssuedList({ item, model }: { item?: Row | null; model?: Row }) {
  const entries = issuedOf(item);
  if (!entries.length) return null;
  const nameOf = (id: string) => ["systems", "containers", "nodes"].flatMap((collection) => (model?.[collection] || []) as Row[]).find((row) => row?.id === id)?.name || id;
  return <div className="model-issued-links">🔐 Видано нами: {entries.map((entry) => <span key={entry.id} title={entry.note || ""}>
    {entry.title || entry.id}{entry.consumer ? ` (${entry.consumer})` : ""}{entry.by ? ` → перевіряє ${nameOf(entry.by)}` : ""}{entry.expires ? ` · до ${entry.expires}` : ""}</span>)}</div>;
}
