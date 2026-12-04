import { useCallback, useEffect, useMemo, useState } from "react";
import { request, type Row } from "../api";
import { LEVEL_TITLES, canPreview, useAuthStatus, type Level } from "./access";
import "./auth.css";

/** 1.101.0 (AftertimeINFO/Aftertime--ENTERPRICE#3): «Доступ» - roles by sections of the menu, one-time invitations with
 * the test connection, the people of Keycloak and their roles. Only an administrator of the stand opens it. */
type Catalog = { sections: { id: string; title: string }[]; levels: { id: Level; title: string }[]; flags: { id: string; title: string }[] };
type Role = { id: string; title: string; description: string; system: boolean; sections: Record<string, Level>; flags: string[];
  secrets?: Record<string, string[]> };
// 1.106.0: rights on the secrets of contours (auth/secret_policy.py)
const SECRET_ACTIONS: { id: string; title: string }[] = [{ id: "view", title: "Бачити" }, { id: "use", title: "Використовувати" },
  { id: "reveal", title: "Переглядати значення" }, { id: "change", title: "Змінювати" }];
type Tab = "roles" | "invites" | "users";
const TABS: { id: Tab; title: string }[] = [{ id: "roles", title: "Ролі й права" }, { id: "invites", title: "Запрошення" }, { id: "users", title: "Користувачі" }];
const STATE_TITLES: Record<string, string> = { active: "Активне", used: "Використане", revoked: "Відкликане", expired: "Прострочене" };

const json = (method: string, body?: unknown): RequestInit => ({ method, body: body === undefined ? undefined : JSON.stringify(body) });
const when = (value?: string | number | null) => value ? new Date(value).toLocaleString("uk-UA", { dateStyle: "short", timeStyle: "short" }) : "—";
const short = (title: string) => title.split(" (")[0];

function initialTab(): Tab {
  let stored = "";
  try { stored = sessionStorage.getItem("aftertime-access-tab") || ""; sessionStorage.removeItem("aftertime-access-tab"); } catch { /* storage off */ }
  const part = stored || window.location.hash.replace(/^#\/?/, "").split("/")[1];
  return TABS.some((tab) => tab.id === part) ? part as Tab : "roles";
}

export function AccessView({ onError }: { onError: (message: string) => void }) {
  const [tab, setTab] = useState<Tab>(initialTab);
  const [catalog, setCatalog] = useState<Catalog | null>(null);
  const [roles, setRoles] = useState<Role[]>([]);
  const loadRoles = useCallback(() => request<Role[]>("/auth/admin/roles").then(setRoles).catch((error) => onError(String(error))), [onError]);
  useEffect(() => {
    fetch("/api/v1/auth/catalog").then((response) => response.json()).then(setCatalog).catch((error) => onError(String(error)));
    loadRoles();
  }, [loadRoles, onError]);
  useEffect(() => { window.history.replaceState(null, "", `#/access/${tab}`); }, [tab]);
  if (!catalog) return <div className="access-view"><p className="muted">Завантаження…</p></div>;
  return <div className="access-view">
    <div className="access-tabs" role="tablist">
      {TABS.map((item) => <button key={item.id} role="tab" aria-selected={tab === item.id} className={tab === item.id ? "active" : ""} onClick={() => setTab(item.id)}>{item.title}</button>)}
    </div>
    {tab === "roles" && <RolesTab catalog={catalog} roles={roles} reload={loadRoles} onError={onError} />}
    {tab === "invites" && <InvitesTab roles={roles} onError={onError} />}
    {tab === "users" && <UsersTab roles={roles} onError={onError} />}
  </div>;
}

/* ---------------------------------------------------------------- roles */

function RolesTab({ catalog, roles, reload, onError }: { catalog: Catalog; roles: Role[]; reload: () => void; onError: (message: string) => void }) {
  const [picked, setPicked] = useState<string>("");
  const [draft, setDraft] = useState<Role | null>(null);
  const [creating, setCreating] = useState(false);
  const current = roles.find((role) => role.id === picked) || roles.find((role) => !role.system) || roles[0];
  useEffect(() => { if (!creating) setDraft(current ? { ...current, sections: { ...current.sections }, flags: [...current.flags], secrets: { ...(current.secrets || {}) } } : null); }, [current, creating]);
  const [contours, setContours] = useState<string[]>([]);
  useEffect(() => { request<Row[]>("/lab/environments").then((list) => setContours(list.map((item) => String(item.id)))).catch(() => setContours([])); }, []);
  const startNew = (from?: Role) => {
    setCreating(true);
    setDraft({ id: from ? `${from.id}-copy`.slice(0, 31) : "", title: from ? `${from.title} (копія)` : "", description: from?.description || "",
      system: false, sections: from ? { ...from.sections } : Object.fromEntries(catalog.sections.map((section) => [section.id, "none"])) as Record<string, Level>,
      flags: from ? [...from.flags] : [], secrets: from ? { ...(from.secrets || {}) } : {} });
  };
  const save = async () => {
    if (!draft) return;
    try {
      const body = { id: draft.id, title: draft.title, description: draft.description, sections: draft.sections, flags: draft.flags,
        secrets: draft.secrets || {} };
      const saved = creating ? await request<Role>("/auth/admin/roles", json("POST", body)) : await request<Role>(`/auth/admin/roles/${draft.id}`, json("PUT", body));
      setCreating(false); setPicked(saved.id); reload();
    } catch (error) { onError(String(error)); }
  };
  const remove = async () => {
    if (!draft || !window.confirm(`Видалити роль «${draft.title}»? Люди з цією роллю втратять доступ, який вона давала.`)) return;
    try { await request(`/auth/admin/roles/${draft.id}`, json("DELETE")); setPicked(""); reload(); } catch (error) { onError(String(error)); }
  };
  const readOnly = !!draft?.system;
  return <div className="access-split">
    <aside className="access-list" aria-label="Ролі">
      <button className="access-new" onClick={() => startNew()}>+ Нова роль</button>
      {roles.map((role) => <button key={role.id} className={!creating && current?.id === role.id ? "active" : ""} onClick={() => { setCreating(false); setPicked(role.id); }}>
        <b>{role.title}</b><small>{role.system ? "системна" : role.id} · {Object.values(role.sections).filter((level) => level !== "none").length} розд.</small>
      </button>)}
    </aside>
    {draft && <section className="access-editor" aria-label="Роль">
      <div className="access-fields">
        <label>Код ролі<input value={draft.id} disabled={!creating} onChange={(event) => setDraft({ ...draft, id: event.target.value.trim().toLowerCase() })} placeholder="rental-ops" /></label>
        <label className="grow">Назва<input value={draft.title} disabled={readOnly} onChange={(event) => setDraft({ ...draft, title: event.target.value })} /></label>
      </div>
      <label className="access-wide">Опис<input value={draft.description} disabled={readOnly} onChange={(event) => setDraft({ ...draft, description: event.target.value })} /></label>
      {readOnly && <p className="muted">Системна роль не змінюється. Щоб зробити схожу з іншими правами - «Копія».</p>}
      <table className="access-matrix">
        <thead><tr><th>Розділ</th>{catalog.levels.map((level) => <th key={level.id}>{level.title}</th>)}</tr></thead>
        <tbody>{catalog.sections.map((section) => <tr key={section.id}>
          <th scope="row" title={section.title}>{short(section.title)}{section.title.includes("(") && <small>{section.title.slice(section.title.indexOf("(") + 1, -1)}</small>}</th>
          {catalog.levels.map((level) => <td key={level.id}><input type="radio" name={`level-${section.id}`} aria-label={`${short(section.title)}: ${level.title}`}
            disabled={readOnly} checked={(draft.sections[section.id] || "none") === level.id}
            onChange={() => setDraft({ ...draft, sections: { ...draft.sections, [section.id]: level.id } })} /></td>)}
        </tr>)}</tbody>
      </table>
      <fieldset className="access-flags" disabled={readOnly}><legend>Окремі права</legend>
        {catalog.flags.map((flag) => <label key={flag.id}><input type="checkbox" checked={draft.flags.includes(flag.id)}
          onChange={(event) => setDraft({ ...draft, flags: event.target.checked ? [...draft.flags, flag.id] : draft.flags.filter((item) => item !== flag.id) })} />{flag.title}</label>)}
      </fieldset>
      {draft && <SecretRules role={draft} contours={contours} readOnly={readOnly} onChange={(secrets) => setDraft({ ...draft, secrets })} />}
      <p className="muted">Рівні: «Перегляд» - читає; «Запуск» - ще й запускає тести й прогони; «Зміни» - змінює; «Адміністрування» - усе, зокрема секрети й налаштування розділу. Розділ з «Немає» людина не бачить у меню, API відповідає 403.</p>
      <div className="access-actions">
        {!readOnly && <button className="primary" onClick={save}>{creating ? "Створити роль" : "Зберегти"}</button>}
        {creating && <button onClick={() => setCreating(false)}>Скасувати</button>}
        {!creating && <button onClick={() => startNew(draft)}>Копія</button>}
        {!creating && !readOnly && <button className="danger-action" onClick={remove}>Видалити</button>}
      </div>
    </section>}
  </div>;
}

function SecretRules({ role, contours, readOnly, onChange }: { role: Role; contours: string[]; readOnly: boolean;
  onChange: (value: Record<string, string[]>) => void }) {
  const rules = role.secrets || {};
  const keys = ["*", ...contours];
  const toggle = (key: string, action: string, on: boolean) => {
    const current = new Set(rules[key] || []);
    if (on) { current.add(action); if (action !== "view") current.add("view"); } else { current.delete(action); if (action === "view") current.clear(); }
    const next = { ...rules, [key]: SECRET_ACTIONS.map((item) => item.id).filter((id) => current.has(id)) };
    onChange(next);
  };
  const reset = (key: string) => { const next = { ...rules }; delete next[key]; onChange(next); };
  return <fieldset className="access-flags" disabled={readOnly}><legend>Секрети контурів</legend>
    <p className="muted">Без рядка діє типове правило: бачити й використовувати - з рівня «Перегляд» у «Контурах», змінювати - з «Адміністрування», переглядати значення - з окремого права. Рядок контуру важливіший за «Усі контури». Секрети налаштувань стенда (плагіни, агенти) - лише адміністратору стенда; 🔒 захищені змінює лише він.</p>
    <table className="access-matrix">
      <thead><tr><th>Контур</th>{SECRET_ACTIONS.map((action) => <th key={action.id}>{action.title}</th>)}<th /></tr></thead>
      <tbody>{keys.map((key) => <tr key={key}>
        <th scope="row">{key === "*" ? "Усі контури" : key}{!(key in rules) && <small>типово</small>}</th>
        {SECRET_ACTIONS.map((action) => <td key={action.id}><input type="checkbox" aria-label={`${key === "*" ? "Усі контури" : key}: ${action.title}`}
          checked={(rules[key] || []).includes(action.id)} onChange={(event) => toggle(key, action.id, event.target.checked)} /></td>)}
        <td>{key in rules && !readOnly && <button className="link" onClick={() => reset(key)}>типово</button>}</td>
      </tr>)}</tbody>
    </table>
  </fieldset>;
}

/* ---------------------------------------------------------------- invitations */

function RolePicker({ roles, value, onChange }: { roles: Role[]; value: string[]; onChange: (value: string[]) => void }) {
  return <div className="access-role-picker">{roles.map((role) => <label key={role.id} title={role.description}>
    <input type="checkbox" checked={value.includes(role.id)} onChange={(event) => onChange(event.target.checked ? [...value, role.id] : value.filter((item) => item !== role.id))} />
    {role.title}</label>)}</div>;
}

function InvitesTab({ roles, onError }: { roles: Role[]; onError: (message: string) => void }) {
  const previewAllowed = canPreview(useAuthStatus());   // 1.104.1: only a signed-in administrator of the stand
  const [rows, setRows] = useState<Row[]>([]);
  const [form, setForm] = useState({ roles: [] as string[], note: "", days: "7" });
  const [fresh, setFresh] = useState<{ id: string; link: string } | null>(null);
  const [copied, setCopied] = useState(false);
  const load = useCallback(() => request<Row[]>("/auth/admin/invites").then(setRows).catch((error) => onError(String(error))), [onError]);
  useEffect(() => { load(); }, [load]);
  const act = async (call: () => Promise<Row>, keep = false) => {
    try { const row = await call(); if (keep && row.link) { setFresh({ id: row.id, link: row.link }); setCopied(false); } load(); } catch (error) { onError(String(error)); }
  };
  const preview = async (id: string) => {
    try { await request(`/auth/admin/invites/${id}/preview`, json("POST")); window.location.href = "/"; } catch (error) { onError(String(error)); }
  };
  const copy = async () => { if (fresh) { await navigator.clipboard.writeText(fresh.link).catch(() => null); setCopied(true); } };
  return <div className="access-invites">
    <section className="access-card" aria-label="Нове запрошення">
      <h3>Нове запрошення</h3>
      <RolePicker roles={roles} value={form.roles} onChange={(value) => setForm({ ...form, roles: value })} />
      <div className="access-fields">
        <label className="grow">Для кого / примітка<input value={form.note} onChange={(event) => setForm({ ...form, note: event.target.value })} placeholder="напр. адміністратор прокату, зал 01" /></label>
        <label>Діє<select value={form.days} onChange={(event) => setForm({ ...form, days: event.target.value })}>
          {["1", "3", "7", "14", "30"].map((days) => <option key={days} value={days}>{days} дн.</option>)}</select></label>
      </div>
      <button className="primary" disabled={!form.roles.length} onClick={() => act(() => request<Row>("/auth/admin/invites", json("POST", { ...form, days: Number(form.days) })), true)}>Створити посилання</button>
      {fresh && <div className="access-link" role="status">
        <small>Одноразове посилання (показується лише зараз; згодом - «Нове посилання»):</small>
        <code>{fresh.link}</code>
        <div className="access-actions">
          <button onClick={copy}>{copied ? "Скопійовано ✓" : "Копіювати"}</button>
          <a href={fresh.link} target="_blank" rel="noreferrer">Відкрити посилання</a>
          {previewAllowed && <button className="primary" onClick={() => preview(fresh.id)} title="Відкрити Aftertime з правами запрошення (лише перегляд); запрошення не витрачається">Тестове підключення</button>}
        </div>
      </div>}
    </section>
    <table className="access-table">
      <thead><tr><th>Ролі</th><th>Примітка</th><th>Стан</th><th>Діє до</th><th>Створив</th><th>Використав</th><th /></tr></thead>
      <tbody>{rows.map((row) => <tr key={row.id}>
        <td>{(row.role_titles || []).join(", ")}</td><td>{row.note || "—"}</td>
        <td><span className={`access-state ${row.state}`}>{STATE_TITLES[row.state] || row.state}</span></td>
        <td>{when(row.expires_at)}</td><td>{row.created_by || "—"}<small>{when(row.created_at)}</small></td>
        <td>{row.used_by ? <>{row.used_by}<small>{when(row.used_at)}</small></> : "—"}</td>
        <td className="access-actions">
          {row.state === "active" && previewAllowed && <button onClick={() => preview(row.id)}>Тестове підключення</button>}
          {row.state !== "used" && <button onClick={() => act(() => request<Row>(`/auth/admin/invites/${row.id}/reissue`, json("POST", {})), true)}>Нове посилання</button>}
          {row.state === "active" && <button className="danger-action" onClick={() => act(() => request<Row>(`/auth/admin/invites/${row.id}/revoke`, json("POST", {})))}>Відкликати</button>}
        </td>
      </tr>)}
      {!rows.length && <tr><td colSpan={7} className="muted">Запрошень ще немає</td></tr>}</tbody>
    </table>
  </div>;
}

/* ---------------------------------------------------------------- people */

function UsersTab({ roles, onError }: { roles: Role[]; onError: (message: string) => void }) {
  const [rows, setRows] = useState<Row[] | null>(null);
  const [editing, setEditing] = useState<{ id: string; roles: string[] } | null>(null);
  const [note, setNote] = useState("");
  const titles = useMemo(() => Object.fromEntries(roles.map((role) => [role.id, role.title])), [roles]);
  const load = useCallback(() => request<Row[]>("/auth/admin/users").then(setRows).catch((error) => { setRows([]); onError(String(error)); }), [onError]);
  useEffect(() => { load(); }, [load]);
  const save = async () => {
    if (!editing) return;
    try { const result = await request<Row>(`/auth/admin/users/${editing.id}/roles`, json("PUT", { roles: editing.roles })); setNote(result.note || ""); setEditing(null); load(); }
    catch (error) { onError(String(error)); }
  };
  // 1.103.0: switching an account off ends its sessions at once; nothing is deleted
  const toggle = async (row: Row) => {
    if (row.enabled && !window.confirm(`Вимкнути обліковий запис «${row.username}»? Вхід стане неможливим, відкриті сеанси завершаться одразу. Увімкнути можна знову.`)) return;
    try { const result = await request<Row>(`/auth/admin/users/${row.id}/enabled`, json("PUT", { enabled: !row.enabled })); setNote(result.note || ""); load(); }
    catch (error) { onError(String(error)); }
  };
  const names = (list: string[]) => list.length ? list.map((id) => titles[id] || id).join(", ") : "—";
  if (!rows) return <p className="muted">Завантаження…</p>;
  return <div>
    {note && <p className="ok-note" role="status">{note}</p>}
    <table className="access-table">
      <thead><tr><th>Логін</th><th>Ім'я</th><th>Власні ролі</th><th>З груп</th><th>Другий фактор</th><th>Створено</th><th /></tr></thead>
      <tbody>{rows.map((row) => <tr key={row.id} className={row.enabled ? "" : "disabled"}>
        <td>{row.username}{!row.enabled && <small>вимкнений</small>}</td><td>{row.name || "—"}<small>{row.email}</small></td>
        <td>{editing && editing.id === row.id ? <RolePicker roles={roles} value={editing.roles} onChange={(value) => setEditing({ id: row.id, roles: value })} /> : names(row.direct || [])}</td>
        <td>{names(row.groups || [])}</td>
        <td>{row.totp ? "налаштовано" : (row.actions || []).includes("CONFIGURE_TOTP") ? "при першому вході" : "—"}</td>
        <td>{when(row.created)}</td>
        <td className="access-actions">{editing?.id === row.id
          ? <><button className="primary" onClick={save}>Зберегти</button><button onClick={() => setEditing(null)}>Скасувати</button></>
          : <>
            <button onClick={() => setEditing({ id: row.id, roles: [...(row.direct || [])] })}>Змінити ролі</button>
            <button className={row.enabled ? "danger-action" : ""} onClick={() => toggle(row)}>{row.enabled ? "Вимкнути" : "Увімкнути"}</button>
          </>}</td>
      </tr>)}</tbody>
    </table>
    <p className="muted">Ролі з груп Keycloak тут не змінюються. Зміна ролей чи вимкнення завершує відкриті сеанси людини одразу; зміни, зроблені в консолі Keycloak, Aftertime підхоплює протягом ~2 хвилин.</p>
  </div>;
}
