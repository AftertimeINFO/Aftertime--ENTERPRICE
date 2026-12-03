import { useCallback, useEffect, useMemo, useState } from "react";
import { request, type Row } from "../../api";
import "./remote.css";

/**
 * Module «Віддалений доступ» of a contour (1.55.0; the plugin of the «Розробка» section in 1.54.0): the nodes of the
 * contour with `access` by zone and hall, whether their port answers, and a remote session (Apache Guacamole) in a
 * window of Aftertime. Switched on and set up in the contour (Контури → Редагувати → Модулі).
 */

export type RemoteSession = { url: string; title: string; read_only: boolean; node: string; index: number };

/** The API of the module for one contour: `/lab/environments/<id>/modules/remote/...`. */
export function remoteApi(environment: string) {
  const base = `/lab/environments/${encodeURIComponent(environment)}/modules/remote`;
  return {
    get: <T = Row>(path: string) => request<T>(`${base}${path}`),
    send: <T = Row>(path: string, body: unknown) => request<T>(`${base}${path}`, { method: "POST", body: JSON.stringify(body) }, 30_000),
  };
}

/** Opens a session to a node: the URL of Guacamole with a token of one connection (the password stays on the server). */
export async function openRemote(environment: string, node: string, index: number, control: boolean): Promise<RemoteSession> {
  const answer = await remoteApi(environment).send<Row>("/connect", { node, index, control });
  return { url: answer.url, title: answer.title, read_only: answer.read_only, node, index };
}

/** The window of a session: Guacamole on the same site in a frame; it can also go to a tab of its own. */
export function SessionWindow({ session, onClose, onControl }: { session: RemoteSession; onClose: () => void; onControl?: () => void }) {
  const [wide, setWide] = useState(true);
  useEffect(() => {
    const key = (event: KeyboardEvent) => { if (event.key === "Escape" && event.shiftKey) onClose(); };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [onClose]);
  return <div className={`remote-window ${wide ? "wide" : ""}`} role="dialog" aria-label={`Сеанс: ${session.title}`}>
    <div className="remote-window-bar">
      <b>{session.title}</b>
      {session.read_only && <span className="remote-badge">лише перегляд: клавіатура й миша до ПК не доходять</span>}
      {!session.read_only && <span className="remote-badge control">керування: клацніть у вікні, і клавіатура й миша підуть на ПК</span>}
      {session.read_only && onControl && <button className="primary" onClick={onControl}>Перейти до керування</button>}
      <span className="ux-spacer" />
      <span className="muted">Shift+Esc - закрити</span>
      <button className="link" onClick={() => setWide(!wide)}>{wide ? "Менше вікно" : "На весь екран"}</button>
      <a href={session.url} target="_blank" rel="noreferrer" title="Той самий сеанс в окремій вкладці браузера">У новій вкладці</a>
      <button onClick={onClose}>✕ Закрити сеанс</button>
    </div>
    {/* the keyboard goes to the window of the session at once (Guacamole listens to the keys of its own page) */}
    <iframe key={session.url} className="remote-frame" src={session.url} title={session.title} allow="clipboard-read; clipboard-write; fullscreen"
      onLoad={(event) => { event.currentTarget.focus(); event.currentTarget.contentWindow?.focus(); }}
      onMouseEnter={(event) => { if (!session.read_only) event.currentTarget.contentWindow?.focus(); }} />
  </div>;
}

/**
 * 1.68.0: the password of one way into a node (VNC first of all) from the node's panel. The value goes to the secret store
 * of Aftertime (OpenBao) and never comes back; without `credential` in the model the node gets its own secret
 * `remote.<contour>.<node>.<type>`, with it - the shared secret is replaced (the panel says which nodes share it).
 */
export function NodePassword({ environment, node, access, onError }: { environment: string; node: string; access: Row; onError: (message: string) => void }) {
  const index: number = access.index ?? 0;
  const path = `/nodes/${encodeURIComponent(node)}/password`;
  const [state, setState] = useState<Row | null>(null);
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState("");
  const [busy, setBusy] = useState(false);
  const [missing, setMissing] = useState("");
  const load = useCallback(() => {
    setMissing("");
    remoteApi(environment).get<Row>(`${path}?index=${index}`).then(setState).catch((error) => { setState(null); setMissing(String(error)); });
  }, [environment, path, index]);
  useEffect(() => { load(); setEditing(false); setValue(""); }, [load]);
  const act = async (call: () => Promise<Row>) => {
    setBusy(true);
    try { setState(await call()); setEditing(false); setValue(""); } catch (error) { onError(String(error)); } finally { setBusy(false); }
  };
  const save = () => act(() => request<Row>(`/lab/environments/${encodeURIComponent(environment)}/modules/remote${path}`,
    { method: "PUT", body: JSON.stringify({ index, password: value }) }));
  const remove = () => window.confirm(`Видалити пароль ${String(access.type).toUpperCase()} вузла ${node}? Після цього Guacamole питатиме пароль при підключенні.`) && act(() =>
    request<Row>(`/lab/environments/${encodeURIComponent(environment)}/modules/remote${path}?index=${index}`, { method: "DELETE" }));
  const kind = String(access.type || "").toUpperCase();
  if (missing) return <div className="remote-password muted" title={missing}>Пароль {kind}: збережіть контур, щоб задати пароль цього вузла</div>;
  if (!state) return null;
  return <div className="remote-password" data-testid={`remote-password-${index}`}>
    <span>Пароль {kind}: </span>
    {state.set ? <span className="ok" title={`Секрет ${state.credential} у сховищі «${state.store}»`}>задано{state.updated_at ? ` ${new Date(state.updated_at).toLocaleString("uk-UA")}` : ""}</span>
      : <span className="bad">не задано - Guacamole спитає пароль</span>}
    {!state.own && <small className="muted"> · спільний секрет <code>{state.credential}</code>{state.shared_with?.length ? ` (ще ${state.shared_with.length} вузл.)` : ""}</small>}
    {editing
      ? <span className="secret-edit">
        <input type="password" autoComplete="new-password" autoFocus value={value} onChange={(event) => setValue(event.target.value)}
          onKeyDown={(event) => { if (event.key === "Enter" && value && !busy) save(); if (event.key === "Escape") { setEditing(false); setValue(""); } }}
          aria-label={`Пароль ${kind} вузла ${node}`} />
        <button className="primary" disabled={!value || busy} onClick={save}>{busy ? "…" : "Зберегти"}</button>
        <button disabled={busy} onClick={() => { setEditing(false); setValue(""); }}>Скасувати</button>
        {!state.own && <small className="muted"> зміниться для всіх вузлів зі спільним секретом</small>}
      </span>
      : <><button onClick={() => setEditing(true)}>{state.set ? "Змінити пароль" : "Задати пароль"}</button>
        {/* 1.71.3: a visible delete button; a shared secret is removed in «Контури → Секрети» (it serves other nodes too) */}
        {state.set && <button className="danger-action" disabled={busy || !state.own} onClick={remove}
          title={state.own ? "Видалити пароль вузла зі сховища секретів; Guacamole знову питатиме пароль"
            : `Спільний секрет ${state.credential} - видаляється в «Контури → Секрети»`}>🗑 Видалити пароль</button>}</>}
  </div>;
}

/** Buttons of one node: control (when the contour allows it) and view. */
export function NodeButtons({ access, allowControl, busy, onOpen }: { access: Row[]; allowControl: boolean; busy: boolean; onOpen: (index: number, control: boolean) => void }) {
  return <>{access.map((item: Row) => {
    const password = item.credential ? (item.credential_set === false ? `секрет ${item.credential} не задано - Guacamole спитає пароль` : `пароль із секрету ${item.credential}`) : "Guacamole спитає пароль";
    const kind = String(item.type || "").toUpperCase();
    const control = () => { if (item.type !== "rdp" || window.confirm("RDP до ПК з Windows-клієнтом завершить сеанс людини, що за ним працює. Підключитися?")) onOpen(item.index ?? 0, true); };
    return <span key={item.index ?? 0} className="remote-actions">
      {allowControl
        ? <><button className="primary" disabled={busy} onClick={control} title={`Клавіатура й миша на ПК; ${password}`}>{busy ? "…" : `🖱 ${kind}`}</button>
          <button className="link" disabled={busy} onClick={() => onOpen(item.index ?? 0, false)} title={`Лише перегляд; ${password}`}>👁 перегляд</button></>
        : <button disabled={busy} onClick={() => onOpen(item.index ?? 0, false)} title={`Лише перегляд (керування для контуру вимкнено); ${password}`}>{busy ? "…" : `👁 ${kind}`}</button>}
      {item.credential && item.credential_set === false && <small className="bad" title={`Секрет ${item.credential} не задано (Контури → Секрети)`}> 🔑?</small>}
    </span>;
  })}</>;
}

/** The tab «Віддалений доступ» of a contour. */
export function RemoteAccessPanel({ environment, onError }: { environment: string; onError: (message: string) => void }) {
  const api = useMemo(() => remoteApi(environment), [environment]);
  const [status, setStatus] = useState<Row | null>(null);
  const [nodes, setNodes] = useState<Row[]>([]);
  const [open, setOpen] = useState<Record<string, boolean>>({});
  const [checkedAt, setCheckedAt] = useState("");
  const [checking, setChecking] = useState(false);
  const [filter, setFilter] = useState("");
  const [closed, setClosed] = useState<Set<string>>(new Set());
  const [session, setSession] = useState<RemoteSession | null>(null);
  const [connecting, setConnecting] = useState("");
  const [showLog, setShowLog] = useState(false);

  // the state (keys, Guacamole, whether control is allowed) is read again when the person comes back to the tab
  const loadStatus = useCallback(() => api.get<Row>("/status").then(setStatus).catch((error) => onError(String(error))), [api, onError]);
  useEffect(() => {
    loadStatus();
    const again = () => { if (document.visibilityState === "visible") loadStatus(); };
    document.addEventListener("visibilitychange", again);
    window.addEventListener("focus", again);
    return () => { document.removeEventListener("visibilitychange", again); window.removeEventListener("focus", again); };
  }, [loadStatus]);
  useEffect(() => {
    setOpen({}); setCheckedAt("");
    api.get<Row>("/nodes").then((answer) => setNodes(answer.nodes || [])).catch((error) => { setNodes([]); onError(String(error)); });
  }, [api, onError]);

  const check = async (ids?: string[]) => {
    setChecking(true);
    try {
      const answer = await api.send<Row>("/check", { nodes: ids });
      setOpen((old) => ({ ...old, ...answer.open })); setCheckedAt(new Date(answer.checked_at).toLocaleTimeString("uk-UA"));
    } catch (error) { onError(String(error)); } finally { setChecking(false); }
  };
  const connect = async (node: string, index: number, control: boolean) => {
    setConnecting(node);
    try {
      const opened = await openRemote(environment, node, index, control);
      setSession(opened);
      if (control && opened.read_only) { onError("Керування для цього контуру вимкнено: сеанс відкрито лише для перегляду"); loadStatus(); }
    } catch (error) { onError(String(error)); } finally { setConnecting(""); }
  };

  const groups = useMemo(() => {
    const text = filter.trim().toLowerCase();
    const map = new Map<string, Row[]>();
    for (const node of nodes) {
      const line = `${node.name} ${(node.ip || []).join(" ")} ${(node.path || []).join(" ")} ${node.technology}`.toLowerCase();
      if (text && !line.includes(text)) continue;
      const key = (node.path || []).join(" / ") || "Без групи";
      map.set(key, [...(map.get(key) || []), node]);
    }
    const order = (key: string) => (key.match(/\d+/g) || ["999999"]).map(Number);
    return [...map].sort(([a], [b]) => {
      const x = order(a), y = order(b);
      for (let index = 0; index < Math.max(x.length, y.length); index++) if ((x[index] ?? -1) !== (y[index] ?? -1)) return (x[index] ?? -1) - (y[index] ?? -1);
      return a.localeCompare(b, "uk");
    });
  }, [nodes, filter]);
  const reachable = Object.values(open).filter(Boolean).length;

  return <div className="remote-view">
    <div className="ux-toolbar">
      <input type="search" placeholder="Пошук: зал, ПК, IP" value={filter} onChange={(event) => setFilter(event.target.value)} aria-label="Пошук вузла" />
      <button disabled={checking || !nodes.length} onClick={() => check()} title="Лише TCP-з'єднання з портом доступу, без входу (не рахується як невдалий вхід)">
        {checking ? "Перевіряю…" : "Перевірити доступність"}</button>
      {checkedAt && <span className="muted">о {checkedAt}: відповідають {reachable} з {Object.keys(open).length}</span>}
      <span className="ux-spacer" />
      {status && <span className={status.configured && status.guacamole === "працює" ? "muted" : "bad"}>
        Guacamole: {status.configured ? status.guacamole : "немає ключа GUACAMOLE_JSON_SECRET_KEY"} · {status.can_control ?? status.allow_control ? "керування дозволено" : status.allow_control ? "керування - не для ваших ролей" : "лише перегляд"}</span>}
      <button className={showLog ? "active" : ""} onClick={() => setShowLog(!showLog)}>Журнал підключень</button>
    </div>
    {showLog && <RemoteLog environment={environment} onError={onError} />}
    {!nodes.length && <div className="ux-notice">У контурі немає вузлів з віддаленим доступом. Додайте вузлам поле «Віддалений доступ» у «Редагувати → Вузли»
      або імпортуйте зали з карти LANState («Діаграми C4 → Імпорт з LANState…»).</div>}
    {groups.map(([group, rows]) => {
      const shut = closed.has(group) && !filter;
      const answered = rows.filter((row) => open[row.id]).length;
      return <section key={group} className="remote-group">
        <h4 onClick={() => setClosed((old) => { const next = new Set(old); if (next.has(group)) next.delete(group); else next.add(group); return next; })}>
          <span>{shut ? "▸" : "▾"} {group}</span> <small className="muted">{rows.length} вузлів{checkedAt ? ` · відповідають ${answered}` : ""}</small>
          <button className="link" onClick={(event) => { event.stopPropagation(); check(rows.map((row) => row.id)); }}>перевірити</button>
        </h4>
        {!shut && <div className="remote-cards">{rows.map((node) => <div key={node.id} className={`remote-card ${open[node.id] === false ? "down" : open[node.id] ? "up" : ""} ${session?.node === node.id ? "active" : ""}`}>
          <div className="remote-card-head"><span className="remote-dot" title={open[node.id] === undefined ? "не перевірено" : open[node.id] ? "порт відповідає" : "порт не відповідає"} />
            <b>{node.name}</b></div>
          <div className="muted">{(node.ip || []).join(", ")} · {node.technology}</div>
          <div className="remote-actions"><NodeButtons access={node.access} allowControl={!!(status?.can_control ?? status?.allow_control)} busy={connecting === node.id}
            onOpen={(index, control) => connect(node.id, index, control)} /></div>
        </div>)}</div>}
      </section>;
    })}
    {session && <SessionWindow session={session} onClose={() => setSession(null)}
      onControl={(status?.can_control ?? status?.allow_control) ? () => connect(session.node, session.index, true) : undefined} />}
  </div>;
}

function RemoteLog({ environment, onError }: { environment: string; onError: (message: string) => void }) {
  const [rows, setRows] = useState<Row[]>([]);
  const load = useCallback(() => remoteApi(environment).get<Row[]>("/log?limit=300").then(setRows).catch((error) => onError(String(error))), [environment, onError]);
  useEffect(() => { load(); }, [load]);
  return <div className="remote-log">
    <div className="ux-toolbar"><b>Журнал підключень контуру</b><span className="muted">хто, коли, до якого вузла; паролі не пишуться</span>
      <span className="ux-spacer" /><button onClick={load}>Оновити</button></div>
    <table className="env-table"><thead><tr><th>Коли</th><th>Вузол</th><th>IP</th><th>Спосіб</th><th>Режим</th><th>Пароль із секрету</th><th>Хто</th><th>Браузер</th></tr></thead>
      <tbody>{rows.map((row, index) => <tr key={`${row.at}-${index}`}>
        <td>{new Date(row.at).toLocaleString("uk-UA")}</td><td>{row.name || row.node}</td><td>{row.ip}</td>
        <td>{String(row.type || "").toUpperCase()}</td>
        {row.action === "remote.password"  /* 1.68.0: a password set or removed from the node's panel */
          ? <td colSpan={2}>{row.set ? "пароль задано" : "пароль прибрано"} <small className="muted">({row.credential})</small></td>
          : <><td>{row.read_only ? "перегляд" : <b>керування</b>}</td><td>{row.credential ? "так" : "ні"}</td></>}
        <td>{row.actor || "—"}</td><td>{row.client}</td>
      </tr>)}</tbody>
    </table>
    {!rows.length && <p className="muted">Підключень ще не було.</p>}
  </div>;
}
