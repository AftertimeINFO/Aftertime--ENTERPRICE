import { useEffect, useState } from "react";
import { LEVEL_TITLES, type Level } from "./access";
import "./auth.css";

/** 1.101.0 (AftertimeINFO/Aftertime--ENTERPRICE#3): the page of a one-time invitation, `/invite/<token>`.
 * The person sees what the invitation gives, chooses a login and a password (Keycloak keeps it) and signs in; the
 * authenticator app is set up at the first sign-in. An administrator who opens the link sees «Тестове підключення» -
 * Aftertime as the person will see it, without any data of a sign-in and without spending the invitation. */
type Invite = {
  state: "active" | "used" | "revoked" | "expired"; note: string; expires_at: string; role_titles: string[];
  sections: Record<string, Level>; section_titles: Record<string, string>; can_preview: boolean; signed_in: boolean; password_min: number;
};

const STATE_TEXT: Record<string, string> = {
  used: "Запрошення вже використане: обліковий запис створено. Увійдіть зі своїм логіном.",
  revoked: "Запрошення відкликане адміністратором. Попросіть нове посилання.",
  expired: "Термін запрошення минув. Попросіть нове посилання.",
};

export function inviteToken(): string | null {
  const match = window.location.pathname.match(/^\/invite\/([A-Za-z0-9_-]{20,})\/?$/);
  return match ? match[1] : null;
}

async function reason(response: Response): Promise<string> {
  const body = await response.json().catch(() => null);
  return String(body?.detail || `помилка ${response.status}`);
}

export function InvitePage({ token }: { token: string }) {
  const [invite, setInvite] = useState<Invite | null>(null);
  const [problem, setProblem] = useState("");
  const [form, setForm] = useState({ username: "", name: "", email: "", password: "", repeat: "" });
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<string>("");
  useEffect(() => {
    fetch(`/api/v1/auth/invite/${token}`).then(async (response) => response.ok ? setInvite(await response.json()) : setProblem(await reason(response)))
      .catch(() => setProblem("API не відповідає - спробуйте за хвилину"));
  }, [token]);
  const field = (key: keyof typeof form) => (event: React.ChangeEvent<HTMLInputElement>) => setForm({ ...form, [key]: event.target.value });
  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (form.password !== form.repeat) { setProblem("Паролі не збігаються"); return; }
    setBusy(true); setProblem("");
    const response = await fetch(`/api/v1/auth/invite/${token}/accept`, { method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ username: form.username.trim().toLowerCase(), name: form.name, email: form.email, password: form.password }) });
    setBusy(false);
    if (response.ok) setDone((await response.json()).created); else setProblem(await reason(response));
  };
  const preview = async () => {
    setBusy(true);
    const response = await fetch(`/api/v1/auth/invite/${token}/preview`, { method: "POST" });
    setBusy(false);
    if (response.ok) window.location.href = "/"; else setProblem(await reason(response));
  };
  const login = () => { window.location.href = "/api/v1/auth/login?next=%2F"; };
  const shown = invite ? Object.entries(invite.sections).filter(([, level]) => level !== "none") : [];
  return <div className="login-gate"><div className="login-brand" aria-hidden="true"><i /><b>AFTERTIME</b><small>MODEL LAB · SCRIPTED RUNTIME</small></div>
    <div className="login-card invite-card" role="dialog" aria-label="Запрошення в Aftertime">
      <b>Запрошення в Aftertime</b>
      {!invite && !problem && <small className="muted">Завантаження…</small>}
      {invite && <>
        <div className="invite-roles">Роль: {invite.role_titles.map((title) => <span className="user-role" key={title}>{title}</span>)}</div>
        {invite.note && <small className="muted">{invite.note}</small>}
        <div className="invite-sections" aria-label="Що буде доступно">
          {shown.map(([section, level]) => <div key={section}><span>{(invite.section_titles[section] || section).split(" (")[0]}</span><em>{LEVEL_TITLES[level]}</em></div>)}
        </div>
        {invite.state !== "active" && <small className="warn" role="alert">{STATE_TEXT[invite.state]}</small>}
        {invite.can_preview && <div className="invite-preview">
          <small className="muted">Ви адміністратор: можна подивитися Aftertime так, як його побачить запрошений, без входу й без використання запрошення (лише перегляд).</small>
          <button type="button" className="secondary" disabled={busy} onClick={preview}>Тестове підключення</button>
        </div>}
        {done ? <>
          <small className="ok" role="status">Обліковий запис «{done}» створено. Увійдіть з цим логіном і паролем; при першому вході Keycloak попросить налаштувати застосунок-автентифікатор (Google Authenticator, Microsoft Authenticator тощо).</small>
          <button type="button" onClick={login}>Увійти</button>
        </> : invite.state === "active" && !invite.can_preview && <form className="invite-form" onSubmit={submit}>
          <label>Логін<input autoComplete="username" required value={form.username} onChange={field("username")} placeholder="латиниця, напр. o.petrenko" /></label>
          <label>Ім'я та прізвище<input autoComplete="name" required pattern="\S+(\s+\S+)+" title="Ім'я та прізвище через пробіл" value={form.name} onChange={field("name")} /></label>
          <label>Пошта<input type="email" autoComplete="email" required value={form.email} onChange={field("email")} /></label>
          <label>Пароль<input type="password" autoComplete="new-password" required minLength={invite.password_min} value={form.password} onChange={field("password")} /></label>
          <label>Пароль ще раз<input type="password" autoComplete="new-password" required value={form.repeat} onChange={field("repeat")} /></label>
          <small className="muted">Щонайменше {invite.password_min} символів. Пароль зберігає Keycloak, Aftertime його не зберігає. Посилання діє один раз.</small>
          <button type="submit" disabled={busy}>{busy ? "Створюю…" : "Створити обліковий запис"}</button>
        </form>}
        {invite.state === "active" && invite.can_preview && <small className="muted">Форму реєстрації бачить запрошений; щоб пройти її самому, відкрийте посилання у вікні без входу (приватному).</small>}
        {invite.state === "used" && <button type="button" onClick={login}>Увійти</button>}
      </>}
      {problem && <small className="warn" role="alert">{problem}</small>}
    </div>
  </div>;
}
