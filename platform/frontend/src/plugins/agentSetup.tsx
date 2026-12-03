import { useCallback, useEffect, useMemo, useState } from "react";
import type { Row } from "../api";
import { pluginSend, type PluginViewProps } from "./pluginApi";
import { renderNote } from "./vaultMarkdown";

/**
 * «Налаштування агентів» (agents 0.2.0): runners (tokens, who they run as, Claude Code sign-in), connections (engine,
 * sign-in, models, effort, budget, environment, secrets) and the setup guide - everything the runner needs, in the UI.
 */

const when = (value?: string) => value ? new Date(value).toLocaleString("uk-UA", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }) : "—";
const lines = (value: unknown) => Array.isArray(value) ? value.join("\n") : String(value ?? "");
const envText = (env: Row | undefined) => Object.entries(env || {}).map(([key, value]) => `${key}=${value}`).join("\n");
const parseEnv = (text: string) => Object.fromEntries(text.split(/\r?\n/).map((line) => line.trim()).filter((line) => line && !line.startsWith("#") && line.includes("="))
  .map((line) => [line.slice(0, line.indexOf("=")).trim(), line.slice(line.indexOf("=") + 1).trim()]));

export function AgentSetupView({ plugin, get, onError, openSettings }: PluginViewProps) {
  const send = useMemo(() => pluginSend(plugin.id), [plugin.id]);
  const [tab, setTab] = useState<"runners" | "connections" | "guide">("runners");
  const [state, setState] = useState<Row | null>(null);
  const [data, setData] = useState<Row | null>(null);
  const load = useCallback(() => Promise.all([get<Row>("/runner"), get<Row>("/connections")])
    .then(([runner, connections]) => { setState(runner); setData(connections); })
    .catch((error) => onError(String(error.message || error))), [get, onError]);
  useEffect(() => { load(); const timer = window.setInterval(load, 15000); return () => window.clearInterval(timer); }, [load]);
  return <div className="plugin-view agents-view agent-setup">
    <nav className="agent-tabs">
      {([["runners", `Ранери (${state?.runners?.length ?? 0})`], ["connections", `Підключення (${data?.items?.length ?? 0})`], ["guide", "Інструкція"]] as const).map(([key, label]) =>
        <button key={key} className={tab === key ? "active" : ""} onClick={() => setTab(key)}>{label}</button>)}
      <button className="link agent-rules-link" onClick={openSettings}>Правила: контури, заборони, робоча тека →</button>
    </nav>
    {state?.settings_problems?.length > 0 && <p className="agents-problems">{state!.settings_problems.join("; ")}</p>}
    {tab === "runners" && state && <Runners state={state} send={send} onError={onError} onChanged={load} />}
    {tab === "connections" && data && <Connections data={data} runners={state?.runners || []} send={send} onError={onError} onChanged={load} />}
    {tab === "guide" && <Guide get={get} onError={onError} />}
  </div>;
}

function Runners({ state, send, onError, onChanged }: { state: Row; send: ReturnType<typeof pluginSend>; onError: (m: string) => void; onChanged: () => void }) {
  const [name, setName] = useState("agent-host"), [token, setToken] = useState<Row | null>(null), [busy, setBusy] = useState(false);
  const create = () => {
    setBusy(true);
    send<Row>("/runners/token", { name }).then((answer) => { setToken(answer); onChanged(); })
      .catch((error) => onError(String(error.message || error))).finally(() => setBusy(false));
  };
  const runners: Row[] = state.runners || [];
  return <div className="agent-setup-section">
    <p className="plugin-note">Ранер виконує агентів на машині з проєктом під своїм користувачем Windows (рекомендовано окремий - <b>Agent</b>). Кроки - вкладка «Інструкція».
      У черзі {state.queued || 0}, виконується {state.running || 0}; типове підключення - {state.default_connection || "—"}.</p>
    {runners.length ? <table className="dev-table">
      <thead><tr><th>Ранер</th><th>Стан</th><th>Машина · користувач</th><th>Рушії</th><th>Claude Code</th><th>Вхід Claude</th><th>Тека ранера</th><th>Виконує</th></tr></thead>
      <tbody>{runners.map((item) => <tr key={item.runner}>
        <td><b>{item.runner}</b><br /><span className="muted">v{item.runner_version || "?"} · Python {item.python || "?"}</span></td>
        <td className={item.online ? "ok-text" : "late"}>{item.online ? "на зв'язку" : "не на зв'язку"}<br /><span className="muted">{when(item.seen_at)}</span></td>
        <td>{item.host || "—"} · <b>{item.os_user || "?"}</b></td>
        <td>{Object.entries(item.engines || {}).map(([key, value]) => `${key} ${value}`).join(", ") || "—"}{item.sdk_error && <div className="late">{item.sdk_error}</div>}</td>
        <td>{item.bundled_cli || "—"}{item.cli_path && <div className="muted mono">{item.cli_path} {item.cli_version}</div>}</td>
        <td className={item.claude_login ? "ok-text" : "late"}>{item.claude_login ? `так (${item.claude_auth || "вхід"})` : "ні: claude /login під цим користувачем"}<div className="muted mono">{item.claude_config_dir}</div></td>
        <td className="mono">{item.home || "—"}</td>
        <td>{(item.active || []).length}{item.slots ? ` з ${item.slots}` : ""}</td>
      </tr>)}</tbody>
    </table> : <p className="plugin-note">Ранерів ще немає. Створіть токен і запустіть ранер (вкладка «Інструкція»).</p>}
    <div className="agent-token">
      <h4>Новий токен ранера</h4>
      <div className="agent-actions" style={{ justifyContent: "flex-start" }}>
        <input value={name} onChange={(event) => setName(event.target.value)} placeholder="назва ранера" aria-label="Назва ранера" />
        <button className="primary" disabled={busy || !name.trim()} onClick={create}>Створити токен</button>
      </div>
      {token && <div className="agent-token-once">
        <p><b>Токен ранера «{token.name}» показується один раз.</b> Під користувачем ранера виконайте й вставте токен у запит:</p>
        <pre>pwsh -File D:\env-dev-2\Aftertime\scripts\Start-AgentRunner.ps1 -SaveToken</pre>
        <input readOnly value={token.token} onFocus={(event) => event.currentTarget.select()} aria-label="Токен" />
        <div className="agent-actions" style={{ justifyContent: "flex-start" }}>
          <button onClick={() => navigator.clipboard?.writeText(token.token)}>Копіювати</button>
          <button onClick={() => setToken(null)}>Сховати</button>
        </div>
        <p className="plugin-note">Відкликати токен - «Тести → Агенти».</p>
      </div>}
    </div>
  </div>;
}

function Connections({ data, runners, send, onError, onChanged }: { data: Row; runners: Row[]; send: ReturnType<typeof pluginSend>; onError: (m: string) => void; onChanged: () => void }) {
  const [open, setOpen] = useState<string | null>(null), [newId, setNewId] = useState("");
  const items: Row[] = data.items || [];
  const draft = newId && !items.some((item) => item.id === newId)
    ? { id: newId, title: "", engine: "claude", auth: "gateway", enabled: true, models: [], effort: "", thinking: "summarized", env: {}, secret_env: [], command: [], secrets: {}, missing: [], runners: {}, isNew: true }
    : null;
  return <div className="agent-setup-section">
    <p className="plugin-note">Підключення - чим і як думає агент: рушій, вхід, моделі. Сесія обирає підключення й модель; типове позначене ★. Секрети вводяться тут, Aftertime їх не показує.</p>
    {[...items, ...(draft ? [draft] : [])].map((item) => <ConnectionCard key={item.id} item={item} data={data} runners={runners} isDefault={data.default === item.id}
      open={open === item.id || Boolean(item.isNew)} onToggle={() => setOpen(open === item.id ? null : item.id)} send={send} onError={onError}
      onChanged={() => { setNewId(""); onChanged(); }} />)}
    <div className="agent-actions" style={{ justifyContent: "flex-start" }}>
      <input value={newId} placeholder="id нового підключення (напр. litellm)" onChange={(event) => setNewId(event.target.value.toLowerCase().replace(/[^a-z0-9-]/g, ""))} aria-label="id нового підключення" />
      {newId && <span className="muted">заповніть картку нижче й збережіть</span>}
    </div>
  </div>;
}

function ConnectionCard({ item, data, runners, isDefault, open, onToggle, send, onError, onChanged }: {
  item: Row; data: Row; runners: Row[]; isDefault: boolean; open: boolean; onToggle: () => void;
  send: ReturnType<typeof pluginSend>; onError: (m: string) => void; onChanged: () => void;
}) {
  const initial = () => ({ ...item, models: lines(item.models), env: envText(item.env), secret_env: lines(item.secret_env), command: lines(item.command), max_budget_usd: item.max_budget_usd ?? "" });
  const [form, setForm] = useState<Row>(initial);
  const [secrets, setSecrets] = useState<Row>({});
  const [busy, setBusy] = useState(false), [saved, setSaved] = useState("");
  useEffect(() => { setForm(initial()); }, [item]); // eslint-disable-line react-hooks/exhaustive-deps
  const set = (key: string, value: unknown) => setForm((all) => ({ ...all, [key]: value }));
  const secretNames: string[] = [...(form.engine === "claude" ? data.auth_secrets?.[form.auth] || [] : []),
    ...String(form.secret_env || "").split(/[\n,]+/).map((name) => name.trim()).filter(Boolean)];
  const variables: string[] = form.engine === "claude" ? data.auth_variables?.[form.auth] || [] : [];
  const act = (task: Promise<unknown>, note: string) => {
    setBusy(true);
    setSaved("");
    task.then(() => { setSaved(note); onChanged(); }).catch((error) => onError(String(error.message || error))).finally(() => setBusy(false));
  };
  const save = (extra: Row = {}) => act(send(`/connections/${item.id}`, {
    ...form, ...extra, models: form.models, secret_env: form.secret_env, command: String(form.command || "").split(/\r?\n/).filter((line: string) => line.trim()),
    env: parseEnv(String(form.env || "")), max_budget_usd: form.max_budget_usd === "" ? null : form.max_budget_usd,
  }, "PUT"), "Збережено");
  const saveSecrets = (values: Row) => act(send(`/connections/${item.id}/secrets`, values, "PUT").then(() => setSecrets({})), "Секрети збережено");
  const problems = Object.entries(item.runners || {});
  return <article className={`plugin-card ${item.enabled ? "on" : ""}`}>
    <div className="plugin-card-head">
      <div>
        <b>{isDefault ? "★ " : ""}{item.title || item.id}</b> <span className="muted">{item.id} · {data.engines?.[item.engine] || item.engine} · {data.auth?.[item.auth] || item.auth}{item.default_model ? ` · ${item.default_model}` : ""}</span>
        {item.note && <p>{item.note}</p>}
        {item.missing?.length > 0 && <p className="late">Бракує: {item.missing.join(", ")}</p>}
        {problems.length > 0 && <p className="muted">{problems.map(([runner, problem]) => `${runner}: ${problem || "може виконувати"}`).join(" · ")}</p>}
        {item.auth === "subscription" && <p className="muted">
          {Object.entries(item.accounts || {}).map(([runner, account]: [string, any]) => account
            ? `${runner}: ${account.login ? `увійшов ${account.email || "(адреса невідома)"}${account.plan ? `, план ${account.plan}` : ""}` : account.missing ? "теки немає" : "не увійшов"}`
            : `${runner}: вхід ще не перевірено`).join(" · ")}
          {item.pool ? ` · пул облікових записів, пріоритет ${item.priority ?? 100}` : ""}
          {item.package_price != null ? ` · пакет $${item.package_price} / ${item.package_period === "year" ? "рік" : "місяць"}` : ""}
        </p>}
      </div>
      <div className="plugin-card-actions">
        <button onClick={onToggle}>{open ? "Згорнути" : "Змінити"}</button>
        {!isDefault && !item.isNew && <button disabled={busy || !item.enabled} onClick={() => save({ make_default: true })}>Зробити типовим</button>}
      </div>
    </div>
    {open && <form className="agent-conn-form" onSubmit={(event) => { event.preventDefault(); save(); }}>
      <label>Назва <input value={form.title} onChange={(event) => set("title", event.target.value)} /></label>
      <label className="check"><input type="checkbox" checked={Boolean(form.enabled)} onChange={(event) => set("enabled", event.target.checked)} /> увімкнене</label>
      <label>Рушій <select value={form.engine} onChange={(event) => set("engine", event.target.value)}>
        {Object.entries(data.engines || {}).map(([key, value]) => <option key={key} value={key}>{String(value)}</option>)}</select></label>
      {form.engine === "claude" && <label>Вхід <select value={form.auth} onChange={(event) => set("auth", event.target.value)}>
        {Object.entries(data.auth || {}).filter(([key]) => key !== "none").map(([key, value]) => <option key={key} value={key}>{String(value)}</option>)}</select></label>}
      {form.engine === "claude" && form.auth === "subscription" && <>
        <label>Тека облікового запису Claude (CLAUDE_CONFIG_DIR) <input value={form.config_dir || ""} placeholder="порожньо - ~/.claude користувача ранера"
          onChange={(event) => set("config_dir", event.target.value)} />
          <small>інший обліковий запис: під користувачем ранера $env:CLAUDE_CONFIG_DIR='тека'; claude auth login</small></label>
      </>}
      {form.engine === "claude" && <>
        <label className="check"><input type="checkbox" checked={Boolean(form.pool)} onChange={(event) => set("pool", event.target.checked)} /> у пулі облікових записів: коли ліміт вичерпано, хід іде на наступне підключення пулу за пріоритетом (і повертається, щойно пріоритетніше вільне)</label>
        <label>Пріоритет (менше - раніше) <input type="number" step="1" value={form.priority ?? 100} onChange={(event) => set("priority", event.target.value === "" ? 100 : Number(event.target.value))} /></label>
      </>}
      {form.engine === "claude" && form.auth === "gateway" && <label>Адреса шлюзу (ANTHROPIC_BASE_URL) <input value={form.base_url || ""} placeholder="https://llm.example/anthropic" onChange={(event) => set("base_url", event.target.value)} /></label>}
      <label>Моделі (по рядку) <textarea rows={4} value={form.models} onChange={(event) => set("models", event.target.value)} /></label>
      <label>Модель за замовчуванням <input value={form.default_model || ""} list={`models-${item.id}`} onChange={(event) => set("default_model", event.target.value)} /></label>
      <datalist id={`models-${item.id}`}>{String(form.models).split(/\n/).filter(Boolean).map((model) => <option key={model} value={model} />)}</datalist>
      {form.engine === "claude" && <>
        <label>Резервна модель <input value={form.fallback_model || ""} list={`models-${item.id}`} onChange={(event) => set("fallback_model", event.target.value)} /></label>
        <label>Effort <select value={form.effort || ""} onChange={(event) => set("effort", event.target.value)}>
          {(data.efforts || []).map((value: string) => <option key={value} value={value}>{value || "типовий моделі"}</option>)}</select></label>
        <label>Міркування в розмові <select value={form.thinking || "summarized"} onChange={(event) => set("thinking", event.target.value)}>
          <option value="summarized">короткий зміст</option><option value="omitted">не показувати</option></select></label>
        <label>Бюджет повідомлення, $ <input type="number" min="0" step="0.5" value={form.max_budget_usd} onChange={(event) => set("max_budget_usd", event.target.value)} /></label>
        <label>Вартість пакету, $ <input type="number" min="0" step="1" value={form.package_price ?? ""} placeholder="порожньо - без пакету (оплата за токени)"
          onChange={(event) => set("package_price", event.target.value === "" ? null : Number(event.target.value))} />
          <small>напр. 24 / 120 - ціна плану облікового запису Claude; у «Статистиці ранера» ділиться пропорційно часу</small></label>
        <label>Період пакету <select value={form.package_period || "month"} onChange={(event) => set("package_period", event.target.value)}>
          {Object.entries(data.package_periods || { month: "місяць", year: "рік" }).map(([key, value]) => <option key={key} value={key}>{String(value)}</option>)}</select></label>
        <label>Шлях до Claude Code <input value={form.cli_path || ""} placeholder="вбудований у SDK" onChange={(event) => set("cli_path", event.target.value)} /></label>
      </>}
      {form.engine === "command" && <>
        <label>Команда (по рядку: програма, аргументи; {"{prompt}"}, {"{model}"}, {"{cwd}"}) <textarea rows={4} value={form.command} placeholder={"codex\nexec\n--model\n{model}\n{prompt}"} onChange={(event) => set("command", event.target.value)} /></label>
        <label className="check"><input type="checkbox" checked={Boolean(form.trusted)} onChange={(event) => set("trusted", event.target.checked)} /> довірене: Aftertime не контролює окремі виклики цього агента</label>
      </>}
      <label>Лише ранер <select value={form.runner || ""} onChange={(event) => set("runner", event.target.value)}>
        <option value="">будь-який</option>{runners.map((runner) => <option key={runner.runner} value={runner.runner}>{runner.runner}</option>)}</select></label>
      <label>Змінні середовища (NAME=значення) {variables.length > 0 && <small>потрібні: {variables.join(", ")}</small>}<textarea rows={3} value={form.env} onChange={(event) => set("env", event.target.value)} /></label>
      <label>Секретні змінні (назви, по рядку) <textarea rows={2} value={form.secret_env} onChange={(event) => set("secret_env", event.target.value)} /></label>
      <label>Примітка <input value={form.note || ""} onChange={(event) => set("note", event.target.value)} /></label>
      <div className="agent-actions">
        {saved && <span className="saved">{saved}</span>}
        {!item.isNew && !isDefault && <button type="button" className="danger" disabled={busy} onClick={() => { if (window.confirm(`Видалити підключення «${item.title}» і його секрети?`)) act(send(`/connections/${item.id}`, undefined, "DELETE"), "Видалено"); }}>Видалити</button>}
        <button type="submit" className="primary" disabled={busy}>Зберегти</button>
      </div>
    </form>}
    {open && !item.isNew && secretNames.length > 0 && <div className="agent-secrets">
      <h4>Секрети</h4>
      {secretNames.map((name) => <label key={name}><span className="mono">{name}</span>
        <input type="password" autoComplete="off" value={secrets[name] || ""} placeholder={item.secrets?.[name] ? "задано - введіть, щоб замінити" : "не задано"}
          onChange={(event) => setSecrets({ ...secrets, [name]: event.target.value })} />
        {item.secrets?.[name] && <button type="button" className="link" disabled={busy} onClick={() => saveSecrets({ [name]: null })}>видалити</button>}
      </label>)}
      <div className="agent-actions"><button className="primary" disabled={busy || !Object.values(secrets).some((value) => String(value || "").trim())} onClick={() => saveSecrets(secrets)}>Зберегти секрети</button></div>
    </div>}
  </article>;
}

function Guide({ get, onError }: { get: PluginViewProps["get"]; onError: (m: string) => void }) {
  const [markdown, setMarkdown] = useState("");
  useEffect(() => { get<Row>("/guide").then((data) => setMarkdown(String(data.markdown || ""))).catch((error) => onError(String(error.message || error))); }, [get, onError]);
  const html = useMemo(() => renderNote(markdown, [], () => "#"), [markdown]);
  return <article className="vault-note agent-guide" dangerouslySetInnerHTML={{ __html: html }} />;
}
