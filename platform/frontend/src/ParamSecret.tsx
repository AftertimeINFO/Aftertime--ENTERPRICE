import { useCallback, useEffect, useRef, useState } from "react";
import { request, type Row } from "./api";

/**
 * 1.85.0: a parameter «секрет» of a system type (the password of an SMS gateway, a token, a webhook): the value lives in the
 * secret store of Aftertime (OpenBao) and is set here in a hidden field. By default the element has its own secret
 * `param.<contour>.<element>.<key>`; a shared secret of «Контури → Секрети» can be chosen instead. A person with the
 * permission «secrets.reveal» sees the value on request - for 30 seconds, and every look is in the audit journal.
 */
export function ParamSecret({ environment, element, param, value, sharedNames, onChoose, onError }: {
  environment: string; element: string; param: Row; value?: string; sharedNames: string[] | null;
  onChoose: (name: string | undefined) => void; onError: (message: string) => void;
}) {
  const path = `/lab/environments/${encodeURIComponent(environment)}/elements/${encodeURIComponent(element)}/secrets/${encodeURIComponent(param.key)}`;
  const [state, setState] = useState<Row | null>(null);
  const [missing, setMissing] = useState("");
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [shown, setShown] = useState<string | null>(null);
  const hide = useRef<number | undefined>(undefined);
  const load = useCallback(() => {
    setMissing("");
    request<Row>(path).then(setState).catch((error) => { setState(null); setMissing(String(error)); });
  }, [path]);
  useEffect(() => { load(); setEditing(false); setDraft(""); setShown(null); }, [load, value]);
  useEffect(() => () => window.clearTimeout(hide.current), []);
  const act = async (call: () => Promise<Row>) => {
    setBusy(true);
    try { setState(await call()); setEditing(false); setDraft(""); } catch (error) { onError(String(error)); } finally { setBusy(false); }
  };
  const save = () => act(() => request<Row>(path, { method: "PUT", body: JSON.stringify({ value: draft }) }));
  const remove = () => window.confirm(`Видалити значення «${param.title}» зі сховища секретів?`) && act(() => request<Row>(path, { method: "DELETE" }));
  const reveal = async () => {
    setBusy(true);
    try {
      const answer = await request<Row>(`${path}/reveal`, { method: "POST" });
      setShown(String(answer.value ?? ""));
      window.clearTimeout(hide.current);
      hide.current = window.setTimeout(() => setShown(null), 30_000);
    } catch (error) { onError(String(error)); } finally { setBusy(false); }
  };
  const known = !value || !sharedNames || sharedNames.includes(value);
  return <span className="param-secret" data-testid={`param-secret-${param.key}`}>
    <select value={known ? value || "" : "__unknown__"} aria-label={`${param.title}: де зберігається`}
      onChange={(event) => onChoose(event.target.value === "__unknown__" ? value : event.target.value || undefined)}>
      <option value="">власний секрет елемента</option>
      {(sharedNames || []).map((name) => <option key={name} value={name}>спільний: {name}</option>)}
      {!known && <option value="__unknown__">⚠ невідомий секрет (значення приховано) - виберіть інший</option>}
    </select>
    {missing ? <small className="muted" title={missing}>Збережіть контур, щоб задати значення</small> : state && <span className="param-secret-row">
      {state.set ? <span className="ok" title={`Секрет ${state.credential} у сховищі «${state.store}»`}>задано{state.updated_at ? ` ${new Date(state.updated_at).toLocaleString("uk-UA")}` : ""}</span>
        : <span className="bad">не задано</span>}
      {editing
        ? <>
          <input type="password" autoComplete="new-password" autoFocus value={draft} onChange={(event) => setDraft(event.target.value)} aria-label={`Значення «${param.title}»`}
            onKeyDown={(event) => { if (event.key === "Enter" && draft && !busy) save(); if (event.key === "Escape") { setEditing(false); setDraft(""); } }} />
          <button className="primary" disabled={!draft || busy} onClick={save}>{busy ? "…" : "Зберегти"}</button>
          <button disabled={busy} onClick={() => { setEditing(false); setDraft(""); }}>Скасувати</button>
          {!state.own && <small className="muted">зміниться для всіх елементів зі спільним секретом</small>}
        </>
        : <>
          {state.can_set && <button onClick={() => setEditing(true)}>{state.set ? "Змінити" : "Задати"}</button>}
          {state.set && state.can_reveal && (shown === null
            ? <button disabled={busy} onClick={reveal} title="Показати значення на 30 секунд (перегляд записується в журнал)">👁 Показати</button>
            : <span className="param-secret-shown">
              <input readOnly value={shown} aria-label={`Значення «${param.title}»`} onFocus={(event) => event.currentTarget.select()} />
              <button onClick={() => { void navigator.clipboard?.writeText(shown); }} title="Скопіювати">⧉</button>
              <button onClick={() => setShown(null)}>Сховати</button>
            </span>)}
          {state.set && state.own && state.can_set && <button className="danger-action" disabled={busy} onClick={remove} title="Видалити значення зі сховища">🗑</button>}
        </>}
    </span>}
  </span>;
}
