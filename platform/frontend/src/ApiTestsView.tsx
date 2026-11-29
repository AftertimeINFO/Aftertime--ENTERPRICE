import { Fragment, useCallback, useEffect, useMemo, useState } from "react";
import { api, type Row } from "./api";
import { EmptyState, StatusBadge } from "./ui";

type Props = { environment: string; onOpenTest: (id: string) => void; onError: (message: string) => void };

export const NEW_TEMPLATE = `id: my.new-test
title: "Новий API-тест"
system: b24            # система точок входу контуру (endpoint.system)
mutates: false         # true - тест змінює дані: на контурі лише для читання пропускається
# environments: [dev]  # лише на цих контурах
vars: {}
steps:
  - name: версія
    request: {method: GET, path: test/version}
    expect:
      status: 200
      json:
        - {path: $.ConfigVersion, matches: '^\\d+\\.\\d+'}
`;

const HELP = [
  ["request", "method, path (відносно адреси точки входу) або url, query, headers, json, body, timeout"],
  ["expect", "status (число або список), maxMs, headers {Назва: {equals|matches|exists}}, bodyContains, json [перевірки]"],
  ["перевірка json", "path ($.a.b[0], [*], [?(@.x==1 && @.y=~'re')]) + equals, notEquals, matches, type, exists, minLength, maxLength, gt, gte, lt, lte, in, contains, count, each [перевірки елементів]"],
  ["capture", "змінна: $.шлях (перший збіг) або {path, all: true} - далі {{змінна}}, {{змінна.поле}}"],
  ["вбудовані", "{{today}}, {{now}}, {{uuid}}, {{timestamp}}, {{env.<змінна контуру>}}, {{endpoint.scheme}}"],
];

const RUN_STATUS: Record<string, string> = { queued: "у черзі", running: "виконується", passed: "пройдено", failed: "є збої", broken: "зламано", empty: "нічого не виконано" };

/**
 * API tests written as templates by the people who use Aftertime: no browser and no video - requests and checks only.
 * One run takes the templates on the contour picked in the top bar: each template on every entry point of its system
 * (https through the gateway, http publication...), and the access policies of the contour (closed ports, 401 without a key).
 */
export function ApiTestsView({ environment, onOpenTest, onError }: Props) {
  const [templates, setTemplates] = useState<Row[]>([]);
  const [selected, setSelected] = useState<string | null>(null);
  const [runs, setRuns] = useState<Row[]>([]);
  const [run, setRun] = useState<Row | null>(null);
  const [contour, setContour] = useState<Row | null>(null);
  const [chosen, setChosen] = useState<Set<string>>(new Set());
  const [endpoints, setEndpoints] = useState<Set<string>>(new Set());
  const [policies, setPolicies] = useState(true);

  const loadTemplates = useCallback(() => api.apiTemplates().then(setTemplates).catch((error) => onError(String(error))), [onError]);
  const loadRuns = useCallback(() => api.apiRuns(environment || undefined).then(setRuns).catch((error) => onError(String(error))), [environment, onError]);
  useEffect(() => { loadTemplates(); }, [loadTemplates]);
  useEffect(() => { loadRuns(); setRun(null); }, [loadRuns]);
  useEffect(() => {
    setEndpoints(new Set());
    if (environment) api.environment(environment).then(setContour).catch(() => setContour(null)); else setContour(null);
  }, [environment]);
  useEffect(() => {
    if (!run || !["queued", "running"].includes(run.status)) return;
    const timer = window.setInterval(() => api.apiRun(run.id).then((next) => { setRun(next); if (!["queued", "running"].includes(next.status)) loadRuns(); }).catch(() => {}), 1500);
    return () => window.clearInterval(timer);
  }, [run, loadRuns]);

  const start = async () => {
    try {
      const next = await api.startApiRun({ environment, templates: [...chosen], endpoints: [...endpoints], policies });
      setRun(next); loadRuns();
    } catch (error) { onError(String(error)); }
  };
  const busy = runs.some((item) => ["queued", "running"].includes(item.status));
  const contourEndpoints: Row[] = contour?.model?.endpoints || [];

  return <div className="ux api-view">
    <header className="ux-header">
      <div>
        <h2>API-тести {contour ? `· ${contour.title}` : ""}</h2>
        <p>Шаблони тестів API (YAML) без браузера й відео. Контур обирається вгорі; кожен шаблон іде на всі точки входу своєї системи (http і https), а політики доступу контуру перевіряються окремо.</p>
      </div>
    </header>
    {!environment ? <EmptyState title="Оберіть контур угорі" /> : <div className="api-layout">
      <section className="api-run-panel">
        <h3>Запуск на {contour?.title || environment}{contour?.readonly ? " (лише читання)" : ""}</h3>
        <div className="api-endpoints">
          {contourEndpoints.map((item) => <label key={item.id} title={item.url}>
            <input type="checkbox" checked={!endpoints.size || endpoints.has(item.id)} onChange={(event) => {
              const all = new Set(endpoints.size ? endpoints : contourEndpoints.map((row) => row.id));
              if (event.target.checked) all.add(item.id); else all.delete(item.id);
              setEndpoints(all.size === contourEndpoints.length ? new Set() : all);
            }} />
            <span className={`scheme ${String(item.url).split(":")[0]}`}>{String(item.url).split(":")[0]}</span> {item.title}
            <small className="muted"> {item.role === "policy" ? "політика" : item.system}</small>
          </label>)}
          <label><input type="checkbox" checked={policies} onChange={(event) => setPolicies(event.target.checked)} /> Перевіряти політики доступу</label>
        </div>
        <div className="ux-toolbar">
          <span className="muted">{chosen.size ? `Обрано шаблонів: ${chosen.size}` : "Усі шаблони"}</span>
          {chosen.size > 0 && <button className="link" onClick={() => setChosen(new Set())}>усі</button>}
          <span className="ux-spacer" />
          <button className="primary" disabled={busy} onClick={start}>{busy ? "Прогін іде…" : "Запустити"}</button>
        </div>
        <h3>Прогони</h3>
        <ul className="api-runs">
          {runs.map((item) => <li key={item.id}><button className={`link ${run?.id === item.id ? "active" : ""}`} onClick={() => api.apiRun(item.id).then(setRun)}>
            {new Date(item.created_at).toLocaleString("uk-UA")} · <b className={`run-${item.status}`}>{RUN_STATUS[item.status] || item.status}</b>
            {item.summary?.tests ? ` · ${item.summary.passed}/${item.summary.tests}` : ""}
          </button></li>)}
          {!runs.length && <li className="muted">Ще не запускались на цьому контурі</li>}
        </ul>
      </section>
      <section className="api-templates">
        <div className="ux-toolbar"><h3>Шаблони</h3><span className="ux-spacer" /><button onClick={() => setSelected("")}>＋ Шаблон</button></div>
        <table className="env-table"><thead><tr><th /><th>Шаблон</th><th>Кроків</th><th>Система</th><th /></tr></thead>
          <tbody>{templates.map((item) => <tr key={item.id} className={selected === item.id ? "active" : ""}>
            <td><input type="checkbox" aria-label={`Запускати ${item.title}`} checked={chosen.has(item.id)} onChange={(event) => {
              const next = new Set(chosen); if (event.target.checked) next.add(item.id); else next.delete(item.id); setChosen(next);
            }} /></td>
            <td><button className="link" onClick={() => setSelected(item.id)}>{item.title}</button><small className="block">{item.id}{item.mutates ? " · змінює дані" : ""}{item.problems.length ? ` · помилка: ${item.problems[0]}` : ""}</small></td>
            <td>{item.steps}</td><td>{item.system}</td>
            <td><button className="link" title="Історія результатів у вкладці «Тести»" onClick={() => onOpenTest(item.test_id)}>історія</button></td>
          </tr>)}</tbody>
        </table>
      </section>
      {selected !== null && <TemplateEditor key={selected || "new"} id={selected} onClose={() => setSelected(null)}
        onSaved={(id) => { loadTemplates(); setSelected(id); }} onError={onError} />}
      {run && <RunView run={run} />}
    </div>}
  </div>;
}

function TemplateEditor({ id, onClose, onSaved, onError }: { id: string; onClose: () => void; onSaved: (id: string) => void; onError: (message: string) => void }) {
  const [row, setRow] = useState<Row | null>(null);
  const [text, setText] = useState(id ? "" : NEW_TEMPLATE);
  const [problems, setProblems] = useState<string[]>([]);
  const [note, setNote] = useState("");
  const [versions, setVersions] = useState<Row[] | null>(null);
  useEffect(() => {
    if (!id) return;
    api.apiTemplate(id).then((value) => { setRow(value); setText(value.source); }).catch((error) => onError(String(error)));
  }, [id, onError]);
  useEffect(() => {
    const timer = window.setTimeout(() => api.validateApiTemplate(text).then((result) => setProblems(result.errors)).catch(() => {}), 400);
    return () => window.clearTimeout(timer);
  }, [text]);
  const dirty = row ? text !== row.source : true;
  const save = async () => {
    try {
      const saved = row ? await api.saveApiTemplate(row.id, text, row.revision, note) : await api.createApiTemplate(text, note);
      setRow(saved); setNote(""); onSaved(saved.id);
    } catch (error) { onError(String(error)); }
  };
  return <section className="api-editor">
    <div className="ux-toolbar">
      <h3>{row ? `${row.title} · ревізія ${row.revision}` : "Новий шаблон"}</h3><span className="ux-spacer" />
      {row && <button onClick={() => api.apiTemplateVersions(row.id).then(setVersions)}>Версії</button>}
      {row && <button onClick={() => window.confirm(`Архівувати шаблон ${row.id}? Історія результатів лишиться.`) && api.archiveApiTemplate(row.id).then(() => { onSaved(""); onClose(); })}>Архівувати</button>}
      <button onClick={onClose}>Закрити</button>
    </div>
    <details className="api-help"><summary>Як писати шаблон</summary><dl>{HELP.map(([term, text]) => <div key={term}><dt>{term}</dt><dd>{text}</dd></div>)}</dl></details>
    <textarea className="code-editor" spellCheck={false} value={text} onChange={(event) => setText(event.target.value)} aria-label="Шаблон YAML" />
    {problems.length > 0 ? <div className="ux-notice warn" role="alert">{problems.join("; ")}</div> : <div className="muted">Шаблон коректний</div>}
    <div className="ux-toolbar">
      <input className="grow" placeholder="Що змінено (для версії)" value={note} onChange={(event) => setNote(event.target.value)} />
      <button className="primary" disabled={!dirty || problems.length > 0} onClick={save}>Зберегти</button>
    </div>
    {versions && <table className="env-table"><thead><tr><th>Ревізія</th><th>Коли</th><th>Що змінено</th><th /></tr></thead>
      <tbody>{versions.map((version) => <tr key={version.id}><td>{version.revision}</td><td>{new Date(version.saved_at).toLocaleString("uk-UA")}</td><td>{version.note || "—"}</td>
        <td><button className="link" onClick={() => setText(version.source)}>Взяти в редактор</button></td></tr>)}</tbody></table>}
  </section>;
}

function RunView({ run }: { run: Row }) {
  const cases: Row[] = run.cases || [];
  const [open, setOpen] = useState<number | null>(null);
  const byScheme = useMemo(() => {
    const counts: Record<string, { passed: number; total: number }> = {};
    for (const item of cases) {
      const slot = counts[item.scheme] ||= { passed: 0, total: 0 };
      slot.total += 1; if (item.status === "passed") slot.passed += 1;
    }
    return counts;
  }, [cases]);
  return <section className="api-run">
    <div className="ux-toolbar">
      <h3>Прогін {run.id.slice(0, 8)} · {RUN_STATUS[run.status] || run.status}</h3>
      {Object.entries(byScheme).map(([scheme, value]) => <span key={scheme} className="chip"><span className={`scheme ${scheme}`}>{scheme}</span> {value.passed}/{value.total}</span>)}
      <span className="ux-spacer" />
      {!["queued", "running"].includes(run.status) && <>
        <a href={api.apiRunFileUrl(run.id, "ctrf.json")} download>CTRF JSON</a>
        <a href={api.apiRunFileUrl(run.id, "junit.xml")} download>JUnit XML</a>
      </>}
    </div>
    {run.error && <div className="ux-notice warn" role="alert">{run.error}</div>}
    <table className="env-table">
      <thead><tr><th>Стан</th><th>Тест</th><th>Точка входу</th><th>Час</th><th>Причина</th></tr></thead>
      <tbody>{cases.map((item, index) => <Fragment key={index}>
        <tr className="clickable" onClick={() => setOpen(open === index ? null : index)}>
          <td><StatusBadge status={item.status} /></td>
          <td>{item.title}</td>
          <td><span className={`scheme ${item.scheme}`}>{item.scheme}</span> {item.endpoint_title}</td>
          <td>{((item.stop - item.start) / 1000).toFixed(1)} с</td>
          <td className="reason">{item.message}</td>
        </tr>
        {open === index && <tr><td colSpan={5}>
          <ol className="api-steps">{(item.steps || []).map((step: Row, position: number) => <li key={position}>
            <StatusBadge status={step.status} compact /> <b>{step.name}</b> <code>{step.request?.method} {step.request?.url}</code> → {step.response ? `HTTP ${step.response.status}, ${step.response.ms} мс` : "немає відповіді"}
            {step.message && <div className="bad">{step.message}</div>}
            {step.request?.json !== undefined && <details><summary>Запит</summary><pre className="code-view">{JSON.stringify(step.request.json, null, 2)}</pre></details>}
            {step.response?.body && <details><summary>Відповідь</summary><pre className="code-view">{step.response.body}</pre></details>}
          </li>)}</ol>
        </td></tr>}
      </Fragment>)}</tbody>
    </table>
  </section>;
}
