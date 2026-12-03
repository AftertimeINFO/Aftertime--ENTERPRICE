import { useEffect, useState, type ReactNode } from "react";
import "./auth.css";

/** 1.62.0: with AUTH_MODE=required nothing of Aftertime is shown before the sign-in (Keycloak: login and password,
 * Google, Microsoft, then the code of an authenticator app). The API answers 401 to an anonymous caller anyway.
 * 1.64.0: the brand of the top bar above the card - the same look as the sign-in pages of Keycloak (theme «aftertime»). */
type Status = { mode: string; ready: boolean; problem: string; login_required?: boolean; providers: { id: string; title: string }[] };

export function loginUrl(provider = "password") {
  const query = new URLSearchParams({ next: window.location.pathname + window.location.search + window.location.hash });
  if (provider !== "password") query.set("provider", provider);
  return `/api/v1/auth/login?${query}`;
}

export function LoginGate({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<Status | null | "error">(null);
  const [problem] = useState(() => new URLSearchParams(window.location.search).get("auth_error") || "");
  useEffect(() => {
    let stop = false;
    const load = () => fetch("/api/v1/auth/status").then((response) => response.ok ? response.json() : Promise.reject(response.status))
      .then((value: Status) => { if (!stop) setStatus(value); if (value.login_required && !value.ready && !stop) setTimeout(load, 5000); })
      .catch(() => { if (!stop) { setStatus("error"); setTimeout(load, 5000); } });
    load();
    return () => { stop = true; };
  }, []);
  if (status === null) return <div className="login-gate"><div className="login-brand" aria-hidden="true"><i /><b>AFTERTIME</b><small>MODEL LAB · SCRIPTED RUNTIME</small></div><div className="login-card"><b>Aftertime</b><small className="muted">Завантаження…</small></div></div>;
  if (status === "error") return <div className="login-gate"><div className="login-brand" aria-hidden="true"><i /><b>AFTERTIME</b><small>MODEL LAB · SCRIPTED RUNTIME</small></div><div className="login-card"><b>Aftertime</b>
    <small className="warn">API не відповідає (оновлюється або перезапускається). Повторюю за кілька секунд…</small></div></div>;
  if (!status.login_required) return <>{children}</>;
  return <div className="login-gate"><div className="login-brand" aria-hidden="true"><i /><b>AFTERTIME</b><small>MODEL LAB · SCRIPTED RUNTIME</small></div>
    <div className="login-card" role="dialog" aria-label="Вхід в Aftertime">
      <b>Вхід в Aftertime</b>
      <small className="muted">Без входу Aftertime недоступний. Права залежать від ролі облікового запису (перегляд, тестувальник, розробник, адміністратор).</small>
      {problem && <small className="warn" role="alert">Вхід не вдався: {problem}</small>}
      {!status.ready && <small className="warn">Keycloak ще не готовий{status.problem ? `: ${status.problem}` : ""} - зачекайте, сторінка оновиться сама.</small>}
      {status.providers.map((provider) => <button key={provider.id} className="primary" disabled={!status.ready}
        onClick={() => { window.location.href = loginUrl(provider.id); }}>{provider.title}</button>)}
      <small className="muted">Після пароля, Google чи Microsoft - код із застосунку-автентифікатора (обов'язково). Обліковий запис і роль видає адміністратор.</small>
    </div>
  </div>;
}
