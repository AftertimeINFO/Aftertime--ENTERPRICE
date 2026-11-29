import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { api, type Row } from "./api";
import { EmptyState } from "./ui";

type Props = { onError: (message: string) => void };

const STATUS: Record<string, { icon: string; label: string }> = {
  success: { icon: "✓", label: "успішно" }, failed: { icon: "✕", label: "впав" }, running: { icon: "◔", label: "виконується" },
  pending: { icon: "…", label: "у черзі" }, manual: { icon: "▶", label: "вручну" }, skipped: { icon: "»", label: "пропущено" },
  canceled: { icon: "⊘", label: "скасовано" }, created: { icon: "○", label: "створено" },
};
const MODE: Record<string, string> = { script: "скрипт GitLab", local: "локальний скрипт", skip: "пропускається", gitlab: "потрібен GitLab" };

export function GitlabBadge({ status, compact = false }: { status: Row | null; compact?: boolean }) {
  const state = status?.status || "unknown";
  const label = state === "up" ? "GitLab доступний" : state === "down" ? "GitLab недоступний" : "GitLab: невідомо";
  const title = `${label}${status?.checked_at ? ` · перевірено ${new Date(status.checked_at).toLocaleTimeString("uk-UA")}` : ""}${status?.detail ? ` · ${status.detail}` : ""}`;
  return <span className={`gitlab-badge ${state}`} title={title}><i />{compact ? "GitLab" : label}{!compact && status?.ms != null ? ` · ${status.ms} мс` : ""}</span>;
}

function Status({ value }: { value: string }) {
  const view = STATUS[value] || { icon: "?", label: value };
  return <span className={`pipe-status ${value}`} title={view.label}><i>{view.icon}</i>{view.label}</span>;
}

/** Stages as columns, jobs as cards: the layout of the pipeline graph of GitLab, here for the file and for each run. */
function StageGraph({ stages, jobs, selected, onSelect, extra }: {
  stages: string[]; jobs: Row[]; selected?: string | null; onSelect?: (job: Row) => void; extra?: (job: Row) => ReactNode;
}) {
  const used = stages.filter((stage) => jobs.some((job) => job.stage === stage));
  return <div className="pipe-graph" role="list">
    {used.map((stage, index) => <div key={stage} className="pipe-stage" role="listitem">
      <div className="pipe-stage-title">{index + 1}. {stage}</div>
      {jobs.filter((job) => job.stage === stage).map((job) => <button key={job.id || job.name} className={`pipe-job ${job.status || ""} mode-${job.mode || "script"} ${selected === (job.id || job.name) ? "active" : ""}`}
        onClick={() => onSelect?.(job)} title={job.reason || job.description || ""}>
        {job.status && <Status value={job.status} />}
        <b>{job.name}</b>
        {extra?.(job)}
      </button>)}
      {index < used.length - 1 && <span className="pipe-arrow" aria-hidden="true">→</span>}
    </div>)}
  </div>;
}

/**
 * CI/CD pipelines of the stand. The source is the .gitlab-ci.yml GitLab runs (read by the bridge); its hidden part
 * .aftertime-local says what starts a pipeline and how each job runs here when GitLab is down.
 */
export function PipelinesView({ onError }: Props) {
  const [definition, setDefinition] = useState<Row | null>(null);
  const [gitlab, setGitlab] = useState<Row | null>(null);
  const [tab, setTab] = useState<"scheme" | "events" | "runs" | "file">("scheme");
  const [plans, setPlans] = useState<Record<string, Row[]>>({});
  const [runs, setRuns] = useState<Row[]>([]);
  const [run, setRun] = useState<Row | null>(null);
  const [job, setJob] = useState<Row | null>(null);
  const [picked, setPicked] = useState<Row | null>(null);
  const [notice, setNotice] = useState("");

  const pipeline: Row | null = definition?.pipeline || null;
  const load = useCallback(() => {
    api.pipelineDefinition().then(setDefinition).catch((error) => onError(String(error)));
    api.gitlabStatus().then(setGitlab).catch(() => {});
    api.pipelineRuns().then(setRuns).catch(() => {});
  }, [onError]);
  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    if (!pipeline) return;
    Promise.all(pipeline.events.map((event: Row) => api.pipelinePlan(event.id).then((plan) => [event.id, plan.jobs] as const)))
      .then((items) => setPlans(Object.fromEntries(items))).catch((error) => onError(String(error)));
  }, [pipeline, gitlab?.status, onError]);
  // a run that goes on refreshes itself, and so does the open job log
  useEffect(() => {
    const live = run && ["running", "pending", "created"].includes(run.status);
    const timer = window.setInterval(() => {
      api.gitlabStatus().then(setGitlab).catch(() => {});
      if (live) api.pipelineRun(run!.id).then(setRun).catch(() => {});
      if (job && ["running", "pending"].includes(job.status)) api.pipelineJob(job.id).then(setJob).catch(() => {});
      api.pipelineRuns().then(setRuns).catch(() => {});
    }, live ? 3000 : 30000);
    return () => window.clearInterval(timer);
  }, [run, job]);

  const start = async (event: string) => {
    try {
      const created = await api.startPipelineRun({ event });
      setRun(created); setJob(null); setTab("runs"); load();
      setNotice(`Локальний прогін «${created.title}» створено: ${created.jobs.length} job. Job «вручну» запускаються кнопкою ▶.`);
    } catch (error) { onError(String(error)); }
  };
  const openJob = (row: Row) => (row.id ? api.pipelineJob(row.id).then(setJob).catch((error) => onError(String(error))) : null);
  const act = async (action: () => Promise<unknown>) => {
    try { await action(); if (run) setRun(await api.pipelineRun(run.id)); if (job) setJob(await api.pipelineJob(job.id)); load(); } catch (error) { onError(String(error)); }
  };

  if (!definition) return <div className="ux pipe-view"><EmptyState title="Завантаження пайплайнів…" /></div>;
  if (!definition.configured) return <div className="ux pipe-view"><EmptyState title="Пайплайн ще не передано">
    Міст передає .gitlab-ci.yml тестового контуру (PIPELINE_FILE у bridge.env) кожні 30 с після запуску.</EmptyState></div>;

  return <div className="ux pipe-view">
    <header className="ux-header">
      <div>
        <h2>Пайплайни CI/CD</h2>
        <p>Те саме <code>.gitlab-ci.yml</code>, що виконує GitLab ({pipeline?.project}); розділ <code>.aftertime-local</code> каже, що запускає пайплайн і як кожен job виконується тут, коли GitLab недоступний.</p>
      </div>
      <div className="ux-toolbar">
        <GitlabBadge status={gitlab} />
        <button onClick={() => act(() => api.gitlabCheck())}>Перевірити</button>
        <button disabled={gitlab?.status !== "up" || !gitlab?.read_token} title={gitlab?.read_token ? "Прочитати пайплайни GitLab" : "Потрібен секрет GITLAB_READ_TOKEN (read_api)"}
          onClick={() => act(async () => setNotice(`З GitLab прочитано пайплайнів: ${(await api.gitlabSync()).pipelines}`))}>Синхронізувати з GitLab</button>
      </div>
    </header>
    {notice && <div className="ux-notice" role="status">{notice}<button className="link" onClick={() => setNotice("")}>закрити</button></div>}
    {gitlab?.status === "down" && <div className="ux-notice warn" role="status">GitLab недоступний{gitlab.changed_after ? ` з ${new Date(gitlab.changed_after).toLocaleString("uk-UA")}` : ""} ({gitlab.detail}). Пайплайни можна виконати локально: вкладка «Події та запуск».</div>}
    {definition.problem && <div className="ux-notice warn" role="alert">Файл пайплайна має помилки: {definition.problem}</div>}
    <nav className="env-tabs" role="tablist">
      {([["scheme", "Схема"], ["events", "Події та запуск"], ["runs", "Прогони"], ["file", "Файл"]] as const).map(([key, title]) =>
        <button key={key} role="tab" aria-selected={tab === key} className={tab === key ? "active" : ""} onClick={() => setTab(key)}>{title}</button>)}
    </nav>

    {tab === "scheme" && pipeline && <>
      <p className="muted">Етапи по черзі (як у GitLab): job наступного етапу починаються, коли попередній пройшов. Під кожним job - коли він потрапляє в пайплайн і як виконується локально.</p>
      <StageGraph stages={pipeline.stages} jobs={pipeline.jobs.map((item: Row) => ({ ...item, mode: item.local.skip ? "skip" : item.local.script.length ? "local" : item.local.gitlab ? "gitlab" : "script" }))}
        selected={picked?.name} onSelect={setPicked}
        extra={(item) => <small>{MODE[item.mode]}{item.local.manual ? " · вручну" : ""}{item.resource_group ? ` · черга ${item.resource_group}` : ""}</small>} />
      {picked && <JobDefinition job={picked} />}
      <h3>Події й потік гілок</h3>
      <EventFlow events={pipeline.events} plans={plans} />
    </>}

    {tab === "events" && pipeline && <table className="env-table">
      <thead><tr><th>Подія (що запускає пайплайн у GitLab)</th><th>Job і як виконуються тут</th><th /></tr></thead>
      <tbody>{pipeline.events.map((event: Row) => <tr key={event.id}>
        <td><b>{event.title}</b><small className="block">{event.id}{event.description ? ` · ${event.description}` : ""}</small>
          <small className="block muted">{Object.entries(event.variables).map(([key, value]) => `${key}=${value}`).join("  ")}</small></td>
        <td>{(plans[event.id] || []).map((item) => <div key={item.name} className="pipe-plan-line">
          <span className={`chip mode-${item.mode}`}>{MODE[item.mode]}{item.when === "manual" ? " · вручну" : ""}</span> <b>{item.name}</b> <span className="muted">{item.reason}</span>
        </div>)}{plans[event.id]?.length === 0 && <span className="muted">жоден job не підходить</span>}</td>
        <td><button className="primary" disabled={!plans[event.id]?.some((item) => item.mode === "script" || item.mode === "local")} onClick={() => start(event.id)}>Запустити локально</button></td>
      </tr>)}</tbody>
    </table>}

    {tab === "runs" && <div className="pipe-runs-layout">
      <ul className="api-runs pipe-run-list">
        {runs.map((item) => <li key={item.id}><button className={`link ${run?.id === item.id ? "active" : ""}`} onClick={() => { setRun(item); setJob(null); }}>
          <span className={`source ${item.source}`}>{item.source === "local" ? "локально" : "GitLab"}</span> <Status value={item.status} /> {item.title}
          <small className="block muted">{new Date(item.created_at).toLocaleString("uk-UA")}{item.gitlab_offline ? " · GitLab був недоступний" : ""}{Object.keys(item.pushed || {}).length ? " · передано в GitLab" : ""}</small>
        </button></li>)}
        {!runs.length && <li className="muted">Прогонів ще немає</li>}
      </ul>
      {run ? <section className="pipe-run">
        <div className="ux-toolbar">
          <h3>{run.title}</h3><Status value={run.status} />
          {run.web_url && <a href={run.web_url} target="_blank" rel="noreferrer">у GitLab</a>}
          <span className="ux-spacer" />
          {run.source === "local" && ["running", "manual", "created"].includes(run.status) && <button onClick={() => act(() => api.cancelPipelineRun(run.id))}>Скасувати прогін</button>}
          {run.source === "local" && <button disabled={gitlab?.status !== "up" || !gitlab?.status_token}
            title={!gitlab?.status_token ? "Потрібен секрет GITLAB_STATUS_TOKEN (api)" : gitlab?.status !== "up" ? "GitLab недоступний" : "Статуси job як aftertime-local/<job> на коміті"}
            onClick={() => { const sha = window.prompt("Коміт (SHA), на який записати статуси", run.sha || run.variables?.CI_COMMIT_SHA || ""); if (sha) act(() => api.pushPipelineRun(run.id, sha)); }}>Передати в GitLab</button>}
        </div>
        <StageGraph stages={[...new Set<string>((run.jobs || []).map((item: Row) => item.stage))]} jobs={run.jobs || []} selected={job?.id} onSelect={openJob}
          extra={(item) => <small>{run.source === "local" ? MODE[item.mode] : ""}</small>} />
        {job && <div className="pipe-job-detail">
          <div className="ux-toolbar"><b>{job.name}</b><Status value={job.status} /><span className="muted">{job.reason}</span><span className="ux-spacer" />
            {run.source === "local" && ["manual", "success", "failed", "canceled"].includes(job.status) && job.mode !== "skip" && job.mode !== "gitlab" &&
              <button className="primary" onClick={() => window.confirm(`Запустити job ${job.name} локально?\n${job.reason}`) && act(() => api.playPipelineJob(job.id))}>▶ Запустити</button>}
            {run.source === "local" && ["running", "pending"].includes(job.status) && <button onClick={() => act(() => api.cancelPipelineJob(job.id))}>Зупинити</button>}
            {job.web_url && <a href={job.web_url} target="_blank" rel="noreferrer">журнал у GitLab</a>}
          </div>
          {job.script?.length > 0 && <details><summary>Скрипт</summary><pre className="code-view">{job.script.join("\n")}</pre></details>}
          <pre className="code-view pipe-log">{job.log || (job.mode === "gitlab" && run.source === "gitlab" ? "Журнал - у GitLab" : "Журналу ще немає")}</pre>
        </div>}
      </section> : <EmptyState title="Оберіть прогін" />}
    </div>}

    {tab === "file" && <div>
      <p className="muted"><code>{definition.path}</code> · коміт {definition.git?.head?.slice(0, 8)} ({definition.git?.branch}){definition.git?.dirty ? " · є незакомічені зміни" : ""} · отримано {new Date(definition.received_at).toLocaleString("uk-UA")}</p>
      <pre className="code-view pipe-file">{definition.source}</pre>
    </div>}
  </div>;
}

function JobDefinition({ job }: { job: Row }) {
  return <div className="pipe-job-detail">
    <h4>{job.name} <span className="muted">· етап {job.stage}{job.timeout_s ? ` · тайм-аут ${Math.round(job.timeout_s / 60)} хв` : ""}</span></h4>
    {job.description && <p>{job.description}</p>}
    <div className="env-columns">
      <div><b>Коли потрапляє в пайплайн (rules)</b>
        <ol>{job.rules.map((rule: Row, index: number) => <li key={index}><code>{rule.if || "завжди"}</code>{rule.when !== "on_success" ? ` → ${rule.when}` : ""}</li>)}</ol>
        {!job.rules.length && <p className="muted">без правил: {job.when}</p>}</div>
      <div><b>У GitLab</b><pre className="code-view">{job.script.join("\n")}</pre>
        <b>Локально</b><p>{job.local.skip ? `пропускається: ${job.local.skip}` : job.local.gitlab ? "потрібен GitLab - не виконується" : job.local.script.length ? job.local.title || "інший скрипт" : "той самий скрипт"}{job.local.manual ? " · лише кнопкою" : ""}</p>
        {job.local.script.length > 0 && <pre className="code-view">{job.local.script.join("\n")}</pre>}</div>
    </div>
  </div>;
}

/** Events in the order branches flow (MR into DEV, merge into DEV, MR into main, merge into main, by hand) with their jobs. */
function EventFlow({ events, plans }: { events: Row[]; plans: Record<string, Row[]> }) {
  const groups = useMemo(() => {
    const order = ["mr-dev", "push-dev", "mr-main", "push-main"];
    const flow = order.map((id) => events.find((event) => event.id === id)).filter(Boolean) as Row[];
    const rest = events.filter((event) => !order.includes(event.id));
    return { flow, rest };
  }, [events]);
  const card = (event: Row) => <div key={event.id} className="pipe-event">
    <b>{event.title}</b>
    {(plans[event.id] || []).map((item) => <span key={item.name} className={`pipe-event-job mode-${item.mode}`} title={item.reason}>{item.name}{item.when === "manual" ? " ▶" : ""}</span>)}
  </div>;
  return <>
    <div className="pipe-flow">{groups.flow.map((event, index) => <div key={event.id} className="pipe-flow-step">{card(event)}{index < groups.flow.length - 1 && <span className="pipe-arrow">→</span>}</div>)}</div>
    {groups.rest.length > 0 && <div className="pipe-flow other">{groups.rest.map(card)}</div>}
    <p className="muted">Колір job: зелений - той самий скрипт, блакитний - локальний скрипт, сірий - пропускається, помаранчевий - потрібен GitLab. ▶ - лише кнопкою.</p>
  </>;
}
