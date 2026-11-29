import { useCallback, useEffect, useMemo, useState } from "react";
import type { Row } from "../api";
import { DECISION_TITLES, PolicySteps, RULE_KINDS } from "./agents";
import { pluginSend, type PluginViewProps } from "./pluginApi";

/**
 * «Дозволи агентів» (Aftertime 1.16.0, plugin agents 0.3.0): the permission engine of Aftertime. Its rules allow, deny
 * or send to a person the calls of an agent; a check shows what it would decide on any command and why; the audit lists
 * every decision, its layer and rule. Rules are a convenience, not a security boundary: the hard denials of the contour
 * (plugin settings) still come first.
 */

const when = (value?: string) => value ? new Date(value).toLocaleString("uk-UA", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" }) : "";
const EMPTY: Row = { title: "", contour: "*", tool: "^Bash$", kind: "command", pattern: "", decision: "allow", priority: 100, enabled: true, note: "", tests: { match: [], not_match: [] } };

export function AgentPolicyView({ plugin, get, onError }: PluginViewProps) {
  const send = useMemo(() => pluginSend(plugin.id), [plugin.id]);
  const [tab, setTab] = useState<"check" | "rules" | "log">("check");
  const [rules, setRules] = useState<Row[]>([]);
  const [contours, setContours] = useState<Row[]>([]);
  const fail = useCallback((error: any) => onError(String(error?.message || error)), [onError]);
  const loadRules = useCallback(() => get<Row[]>("/policy/rules").then(setRules).catch(fail), [get, fail]);
  useEffect(() => { loadRules(); get<Row[]>("/contours").then(setContours).catch(fail); }, [loadRules, get, fail]);

  return <div className="plugin-view agents-view agent-policy">
    <p className="plugin-note">Перш ніж питати вас, ранер питає тут: правила дозволяють, забороняють або лишають виклик людині.
      Команди оболонки розбираються на прості команди, запис дозволено лише в тимчасову теку агента, скрипти PowerShell, які агент
      запускає, перевіряються за їхнім текстом. Заборони контуру з налаштувань плагіна діють першими.</p>
    <nav className="agent-tabs" role="tablist">
      {([["check", "Перевірити виклик"], ["rules", `Правила (${rules.length})`], ["log", "Журнал рішень"]] as const).map(([key, label]) =>
        <button key={key} role="tab" aria-selected={tab === key} className={tab === key ? "active" : ""} onClick={() => setTab(key)}>{label}</button>)}
    </nav>
    {tab === "check" && <CheckTab send={send} contours={contours} onError={fail} />}
    {tab === "rules" && <RulesTab rules={rules} contours={contours} send={send} reload={loadRules} onError={fail} />}
    {tab === "log" && <LogTab get={get} rules={rules} onError={fail} />}
  </div>;
}

function CheckTab({ send, contours, onError }: { send: ReturnType<typeof pluginSend>; contours: Row[]; onError: (error: any) => void }) {
  const [tool, setTool] = useState("Bash"), [text, setText] = useState(""), [contour, setContour] = useState("dev"), [cwd, setCwd] = useState("");
  const [result, setResult] = useState<Row | null>(null);
  const shell = tool === "Bash" || tool === "PowerShell";
  const check = () => {
    let input: Row;
    if (shell) input = { command: text };
    else {
      try { input = text.trim() ? JSON.parse(text) : {}; } catch { onError("Вхідні дані інструмента - JSON, напр. {\"file_path\": \"D:\\\\x.txt\"}"); return; }
    }
    send<Row>("/policy/check", { tool, input, contour, cwd: cwd || undefined }).then(setResult).catch(onError);
  };
  return <div className="agent-policy-check">
    <div className="agent-new-grid">
      <label>Інструмент <input value={tool} list="policy-tools" onChange={(event) => setTool(event.target.value)} /></label>
      <datalist id="policy-tools">{["Bash", "PowerShell", "Edit", "Write", "Read", "mcp__edt__update_database"].map((name) => <option key={name} value={name} />)}</datalist>
      <label>Контур <select value={contour} onChange={(event) => setContour(event.target.value)}>
        {contours.map((item) => <option key={item.id} value={item.id}>{item.title}</option>)}
      </select></label>
      {shell && <label>Робоча тека <input value={cwd} placeholder="тека агента з налаштувань" onChange={(event) => setCwd(event.target.value)} /></label>}
    </div>
    <label className="agent-prompt">{shell ? "Команда" : "Вхідні дані (JSON)"}
      <textarea rows={7} className="mono" value={text} onChange={(event) => setText(event.target.value)}
        placeholder={shell ? "cd /c/Users/.../Temp/x; cat > p.ps1 <<'EOF' ... EOF; powershell -File p.ps1" : "{\"file_path\": \"D:\\\\DEV2\\\\x.md\"}"}
        onKeyDown={(event) => { if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) { event.preventDefault(); check(); } }} />
    </label>
    <div className="agent-actions"><span className="agent-kbd">Ctrl+Enter</span><button className="primary" onClick={check}>Перевірити</button></div>
    {result && <div className={`agent-policy-result decision-${result.decision}`}>
      <h4>{DECISION_TITLES[result.decision] || result.decision}</h4>
      <p>{result.layer}{result.rule ? ` · ${result.rule}` : ""}{result.reason ? ` · ${result.reason}` : ""}</p>
      <PolicySteps steps={result.steps || []} />
      {result.analysis && <details><summary>Розбір команди</summary><pre>{JSON.stringify(result.analysis, null, 2)}</pre></details>}
      {(result.suggest || []).length > 0 && <p className="plugin-note">Щоб дозволити без питання, додайте правило: {(result.suggest as Row[]).map((item) => `${RULE_KINDS[item.kind]} «${item.pattern || item.tool}»`).join(", ")}.</p>}
    </div>}
  </div>;
}

function RulesTab({ rules, contours, send, reload, onError }: {
  rules: Row[]; contours: Row[]; send: ReturnType<typeof pluginSend>; reload: () => void; onError: (error: any) => void;
}) {
  const [editing, setEditing] = useState<Row | null>(null);
  const [filter, setFilter] = useState("");
  const shown = rules.filter((rule) => !filter || `${rule.title} ${rule.tool} ${rule.pattern}`.toLowerCase().includes(filter.toLowerCase()));
  const save = (rule: Row) => (rule.id ? send<Row>(`/policy/rules/${rule.id}`, rule, "PUT") : send<Row>("/policy/rules", rule))
    .then(() => { setEditing(null); reload(); }).catch(onError);
  const toggle = (rule: Row) => send(`/policy/rules/${rule.id}`, { enabled: !rule.enabled }, "PUT").then(reload).catch(onError);
  const remove = (rule: Row) => { if (window.confirm(`Видалити правило «${rule.title}»?${rule.seed_key ? " Типове правило можна вимкнути замість видалення." : ""}`)) send(`/policy/rules/${rule.id}`, undefined, "DELETE").then(reload).catch(onError); };
  return <div>
    <div className="agent-policy-tools">
      <input type="search" placeholder="Пошук правил" value={filter} onChange={(event) => setFilter(event.target.value)} />
      <button className="primary" onClick={() => setEditing({ ...EMPTY })}>+ Правило</button>
      <button onClick={() => send<Row>("/policy/rules/seed").then((answer) => { reload(); if (!answer.added) onError("Усі типові правила вже є"); }).catch(onError)}
        title="Додати типові правила, яких немає (видалені раніше)">Додати типові</button>
    </div>
    {editing && <RuleForm rule={editing} contours={contours} onSave={save} onCancel={() => setEditing(null)} />}
    <table className="dev-table agent-rules">
      <thead><tr><th>Пріоритет</th><th>Правило</th><th>Вид</th><th>Рішення</th><th>Контур</th><th>Спрацювало</th><th /></tr></thead>
      <tbody>{shown.map((rule) => <tr key={rule.id} className={rule.enabled ? "" : "off"}>
        <td>{rule.priority}</td>
        <td><b>{rule.title}</b>{rule.source === "seed" ? <span className="muted"> · типове</span> : null}
          <div className="mono muted agent-rule-pattern" title={rule.pattern}>{rule.tool ? `${rule.tool} ` : ""}{String(rule.pattern || "").split("\n").slice(0, 3).join(" · ")}{String(rule.pattern || "").split("\n").length > 3 ? " …" : ""}</div></td>
        <td>{RULE_KINDS[rule.kind] || rule.kind}</td>
        <td><span className={`agent-policy-decision decision-${rule.decision}`}>{DECISION_TITLES[rule.decision]}</span></td>
        <td>{rule.contour === "*" ? "усі" : rule.contour}</td>
        <td>{rule.hits || 0}{rule.last_hit_at ? <small className="muted"> · {when(rule.last_hit_at)}</small> : null}</td>
        <td className="agent-rule-actions">
          <label className="agent-check" title="Увімкнено"><input type="checkbox" checked={rule.enabled} onChange={() => toggle(rule)} /></label>
          <button className="link" onClick={() => setEditing({ ...rule })}>змінити</button>
          <button className="link" onClick={() => remove(rule)}>видалити</button>
        </td>
      </tr>)}</tbody>
    </table>
  </div>;
}

function RuleForm({ rule, contours, onSave, onCancel }: { rule: Row; contours: Row[]; onSave: (rule: Row) => void; onCancel: () => void }) {
  const [value, setValue] = useState<Row>(rule);
  const set = (key: string, next: unknown) => setValue((current) => ({ ...current, [key]: next }));
  const tests = value.tests || {};
  return <form className="agent-new agent-rule-form" onSubmit={(event) => { event.preventDefault(); onSave(value); }}>
    <fieldset>
      <legend>{rule.id ? "Правило" : "Нове правило"}</legend>
      <div className="agent-new-grid">
        <label className="wide">Назва <input value={value.title} placeholder="що дозволяє чи забороняє" onChange={(event) => set("title", event.target.value)} /></label>
        <label>Вид <select value={value.kind} onChange={(event) => set("kind", event.target.value)}>
          {Object.entries(RULE_KINDS).map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select></label>
        <label>Рішення <select value={value.decision} onChange={(event) => set("decision", event.target.value)}>
          {Object.entries(DECISION_TITLES).map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select></label>
        <label>Пріоритет <input type="number" value={value.priority} onChange={(event) => set("priority", Number(event.target.value))} /></label>
        <label>Контур <select value={value.contour} onChange={(event) => set("contour", event.target.value)}>
          <option value="*">усі</option><option value="@write">контури із записом</option><option value="@read">контури лише для читання</option>
          {contours.map((item) => <option key={item.id} value={item.id}>{item.title}</option>)}</select></label>
        <label className="wide">Інструмент (regex назви; порожньо - будь-який) <input className="mono" value={value.tool} onChange={(event) => set("tool", event.target.value)} /></label>
      </div>
      <label className="agent-prompt">{KIND_HELP[value.kind] || "Шаблон"}
        <textarea rows={5} className="mono" value={value.pattern} onChange={(event) => set("pattern", event.target.value)} /></label>
      <div className="agent-new-grid">
        <label>Приклади, що мають збігатися (по рядку) <textarea rows={3} className="mono" value={(tests.match || []).join("\n")}
          onChange={(event) => set("tests", { ...tests, match: event.target.value.split("\n") })} /></label>
        <label>Приклади, що не мають збігатися <textarea rows={3} className="mono" value={(tests.not_match || []).join("\n")}
          onChange={(event) => set("tests", { ...tests, not_match: event.target.value.split("\n") })} /></label>
      </div>
      <label className="agent-prompt">Примітка <input value={value.note || ""} onChange={(event) => set("note", event.target.value)} /></label>
      <label className="agent-check"><input type="checkbox" checked={value.enabled} onChange={(event) => set("enabled", event.target.checked)} /> увімкнено</label>
    </fieldset>
    <div className="agent-actions"><button type="button" onClick={onCancel}>Скасувати</button><button className="primary" type="submit">Зберегти</button></div>
  </form>;
}

const KIND_HELP: Record<string, string> = {
  tool: "Шаблон не потрібен: правило діє на інструмент, названий вище",
  command: "Початок простої команди, по рядку (git status, cat, make *): кожна команда ланцюжка має мати дозвіл",
  script: "Regex по тексту скрипта PowerShell (here-string і коментарі не враховуються)",
  path: "Glob шляху запису, по рядку (d:/dev2/docs/**)",
  regex: "Regex по назві інструмента й вхідних даних (для команд оболонки - лише «спитати» чи «заборонити»)",
};

function LogTab({ get, rules, onError }: { get: PluginViewProps["get"]; rules: Row[]; onError: (error: any) => void }) {
  const [rows, setRows] = useState<Row[]>([]), [decision, setDecision] = useState(""), [open, setOpen] = useState<number | null>(null);
  const load = useCallback(() => get<Row[]>(`/policy/decisions?limit=300${decision ? `&decision=${decision}` : ""}`).then(setRows).catch(onError), [get, decision, onError]);
  useEffect(() => { load(); const timer = window.setInterval(load, 10000); return () => window.clearInterval(timer); }, [load]);
  const names = Object.fromEntries(rules.map((rule) => [rule.id, rule.title]));
  const counts = rows.reduce((all: Record<string, number>, row) => ({ ...all, [row.decision]: (all[row.decision] || 0) + 1 }), {});
  return <div>
    <div className="agent-policy-tools">
      <select value={decision} onChange={(event) => setDecision(event.target.value)} aria-label="Рішення">
        <option value="">усі рішення</option>{Object.entries(DECISION_TITLES).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
      </select>
      <span className="muted">{Object.entries(counts).map(([key, value]) => `${DECISION_TITLES[key] || key}: ${value}`).join(" · ")}</span>
    </div>
    <table className="dev-table agent-decisions">
      <thead><tr><th>Час</th><th>Рішення</th><th>Виклик</th><th>Хто вирішив</th><th>Контур</th></tr></thead>
      <tbody>{rows.map((row) => [
        <tr key={row.id} onClick={() => setOpen(open === row.id ? null : row.id)} className="clickable">
          <td>{when(row.at)}</td>
          <td><span className={`agent-policy-decision decision-${row.decision}`}>{DECISION_TITLES[row.decision] || row.decision}</span></td>
          <td><b>{row.tool}</b> <span className="mono muted">{String(row.subject || "").slice(0, 140)}</span></td>
          <td>{row.layer}{row.rule_id ? ` · ${names[row.rule_id] || "правило"}` : ""}{row.reason ? <small className="muted"> · {row.reason}</small> : null}</td>
          <td>{row.contour}</td>
        </tr>,
        open === row.id && <tr key={`${row.id}-d`}><td colSpan={5}><pre className="agent-command">{row.subject}</pre><PolicySteps steps={row.steps || []} /></td></tr>,
      ])}</tbody>
    </table>
    {!rows.length && <p className="plugin-note">Рішень ще немає.</p>}
  </div>;
}
