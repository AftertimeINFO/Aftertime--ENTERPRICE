import { useEffect, useRef, useState } from "react";
import "./auth.css";

/** 1.56.0: sign-in through Keycloak - who is signed in, their roles, log in / log out (app/auth of the API).
 * 1.62.1: the user's menu in the top right corner, as in other products - an avatar with initials (or «Увійти» for
 * an anonymous caller), a drop-down with the name, e-mail, roles, the account and «Вийти»; closed by a click outside
 * or Esc, arrows move between items. One way to sign in - «Увійти» goes straight to it. */
type Status = {
  mode: string; ready: boolean; problem: string;
  providers: { id: string; title: string }[];
  user: null | { kind: string; username: string; name: string; email: string; roles: string[]; provider: string; permissions: string[];
    stand_admin?: boolean; preview?: null | { invite: string; note: string; by: string } };
  account_url: string;
};

const ROLE_TITLES: Record<string, string> = { viewer: "Перегляд", tester: "Тестувальник", developer: "Розробник", admin: "Адміністратор" };
const PROVIDER_TITLES: Record<string, string> = { google: "Google", microsoft: "Microsoft" };

/** Two letters for the avatar: first letters of the first two words of the name, otherwise of the login. */
export function initials(name: string, username: string): string {
  const words = (name || "").trim().split(/\s+/).filter(Boolean);
  if (words.length >= 2) return (words[0][0] + words[1][0]).toUpperCase();
  const word = words[0] || (username || "").replace(/^service-account-/, "");
  return (word.slice(0, 2) || "?").toUpperCase();
}

/** A steady colour per person (the same login - the same colour). */
function hue(text: string): number {
  let value = 0;
  for (const char of text) value = (value * 31 + char.charCodeAt(0)) % 360;
  return value;
}

function PersonIcon() {
  return <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" focusable="false">
    <circle cx="12" cy="8" r="4" fill="none" stroke="currentColor" strokeWidth="2" />
    <path d="M4 21c0-4.4 3.6-7 8-7s8 2.6 8 7" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
  </svg>;
}

export function UserMenu() {
  const [status, setStatus] = useState<Status | null>(null);
  const [open, setOpen] = useState(false);
  const [problem, setProblem] = useState("");
  const [titles, setTitles] = useState<Record<string, string>>({});   // 1.101.0: roles made in «Доступ» have their own titles
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const query = new URLSearchParams(window.location.search);
    const error = query.get("auth_error");
    if (error) {
      setProblem(error);
      query.delete("auth_error");
      const rest = query.toString();
      window.history.replaceState(null, "", window.location.pathname + (rest ? `?${rest}` : "") + window.location.hash);
    }
    fetch("/api/v1/auth/status").then((response) => response.ok ? response.json() : null).then(setStatus).catch(() => setStatus(null));
    fetch("/api/v1/auth/catalog").then((response) => response.ok ? response.json() : null)
      .then((catalog) => catalog && setTitles(Object.fromEntries((catalog.roles || []).map((role: { id: string; title: string }) => [role.id, role.title]))))
      .catch(() => null);
  }, []);
  // closed by a click outside and by Esc (focus goes back to the avatar)
  useEffect(() => {
    if (!open) return;
    const outside = (event: MouseEvent) => { if (root.current && !root.current.contains(event.target as Node)) setOpen(false); };
    const key = (event: KeyboardEvent) => { if (event.key === "Escape") { setOpen(false); trigger.current?.focus(); } };
    document.addEventListener("mousedown", outside);
    document.addEventListener("keydown", key);
    menu.current?.querySelector<HTMLElement>("[role=menuitem]")?.focus();
    return () => { document.removeEventListener("mousedown", outside); document.removeEventListener("keydown", key); };
  }, [open]);
  if (!status || status.mode === "off") return null;
  const here = window.location.pathname + window.location.search + window.location.hash;
  const login = (provider: string) => {
    const query = new URLSearchParams({ next: here });
    if (provider !== "password") query.set("provider", provider);
    window.location.href = `/api/v1/auth/login?${query}`;
  };
  const logout = async () => {
    const response = await fetch("/api/v1/auth/logout", { method: "POST" });
    const body = response.ok ? await response.json() : { logout_url: "/" };
    window.location.href = body.logout_url || "/";
  };
  // arrows move between the items of the open menu
  const arrows = (event: React.KeyboardEvent) => {
    if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
    const items = [...(menu.current?.querySelectorAll<HTMLElement>("[role=menuitem]:not([disabled])") || [])];
    if (!items.length) return;
    event.preventDefault();
    const index = items.indexOf(document.activeElement as HTMLElement);
    const next = event.key === "ArrowDown" ? (index + 1) % items.length : (index - 1 + items.length) % items.length;
    items[next].focus();
  };
  const user = status.user;
  const notice = problem && <div className="user-pop warn" role="alert">Вхід не вдався: {problem}
    <button className="user-pop-close" aria-label="Закрити" onClick={() => setProblem("")}>×</button></div>;

  if (!user) {
    const single = status.providers.length === 1 ? status.providers[0] : null;
    return <div className="user-menu" ref={root}>
      <button ref={trigger} className="user-login" disabled={!status.ready}
        aria-haspopup={single ? undefined : "menu"} aria-expanded={single ? undefined : open}
        title={!status.ready ? `Keycloak ще не готовий${status.problem ? `: ${status.problem}` : ""}`
          : status.mode === "required" ? "Увійти в Aftertime" : "Увійти в Aftertime (зараз вхід не обов'язковий)"}
        onClick={() => single ? login(single.id) : setOpen(!open)}>
        <PersonIcon /><span>Увійти</span>
      </button>
      {notice}
      {open && !single && <div className="user-pop" role="menu" aria-label="Вхід в Aftertime" ref={menu} onKeyDown={arrows}>
        <div className="user-pop-head"><b>Вхід в Aftertime</b></div>
        {status.providers.map((provider) => <button role="menuitem" className="user-item" key={provider.id} onClick={() => login(provider.id)}>
          {provider.title}</button>)}
        <small className="user-pop-note">Після входу - код із застосунку-автентифікатора.</small>
      </div>}
    </div>;
  }

  const display = user.name || user.username;
  const roles = user.roles.map((role) => titles[role] || ROLE_TITLES[role] || role);
  const color = `hsl(${hue(user.username)} 45% 38%)`;
  return <div className="user-menu" ref={root}>
    <button ref={trigger} className="user-avatar-button" aria-haspopup="menu" aria-expanded={open}
      aria-label={`Меню користувача: ${display}`} title={display} onClick={() => setOpen(!open)}>
      <span className="user-avatar" style={{ background: color }} aria-hidden="true">{initials(user.name, user.username)}</span>
      <span className="user-caret" aria-hidden="true">▾</span>
    </button>
    {notice}
    {open && <div className="user-pop" role="menu" aria-label="Меню користувача" ref={menu} onKeyDown={arrows}>
      <div className="user-pop-head">
        <span className="user-avatar large" style={{ background: color }} aria-hidden="true">{initials(user.name, user.username)}</span>
        <span className="user-who">
          <b>{display}</b>
          <small>{user.kind === "service" ? "службовий обліковий запис" : user.email || user.username}</small>
          {user.provider && user.provider !== "password" && <small>через {PROVIDER_TITLES[user.provider] || user.provider}</small>}
        </span>
      </div>
      <div className="user-roles" aria-label="Ролі">
        {roles.length ? roles.map((role) => <span className="user-role" key={role}>{role}</span>)
          : <i>Ролей немає - зверніться до адміністратора</i>}
      </div>
      <small className="user-pop-note" title={user.permissions.join(", ")}>Права: {user.permissions.join(", ") || "—"}</small>
      {user.preview && <small className="user-pop-note">Тестове підключення за запрошенням (ролі запрошення)</small>}
      {user.kind === "user" && user.stand_admin && !user.preview && <>
        <hr />
        <a role="menuitem" className="user-item" href="#/access/roles" onClick={() => setOpen(false)}>
          Доступ і ролі<small>ролі й права, запрошення, користувачі</small></a>
      </>}
      {user.kind === "user" && <>
        <hr />
        <a role="menuitem" className="user-item" href={status.account_url} target="_blank" rel="noreferrer">
          Обліковий запис<small>пароль, другий фактор, сеанси</small></a>
        <hr />
        <button role="menuitem" className="user-item danger" onClick={logout}>Вийти</button>
      </>}
    </div>}
  </div>;
}
