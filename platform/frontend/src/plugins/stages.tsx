import { useCallback, useEffect, useMemo, useState } from "react";
import type { Row } from "../api";
import { pluginGet, pluginSend, type PluginViewProps } from "./pluginApi";

/**
 * 1.32.0: the stages of a task (plugin «Хуки задач»): the panel «Стадії» of an agent tab - Розробка, Оновлення, Закриття,
 * what Aftertime did at each stage (the steps of the last run of its hook) and the buttons a person runs them with; and
 * the view «Розробка → Хуки» where the hooks are set up.
 */

export const RUN_STATES: Record<string, string> = {
  pending: "очікує", running: "виконується", queued: "у черзі", success: "виконано", failed: "помилка", skipped: "пропущено", canceled: "скасовано", // 0.9.0 (hooks): «у черзі» - waits for the update of another task
  active: "в роботі", done: "завершено", review: "на перевірці",
  control: "на контролі", // 0.8.0 (hooks): closed, the creator has not pressed «Затвердити» in Bitrix24 yet - the icon blinks
};
const STEP_ICONS: Record<string, string> = { pending: "○", running: "◌", success: "✓", failed: "✕", skipped: "–", canceled: "–" };
const BY: Record<string, string> = { agent: "запит агента", person: "людина", auto: "автоматично", covered: "охоплено оновленням" };

const at = (value?: string | null) => value
  ? new Date(value).toLocaleString("uk-UA", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }) : "";

/** «1:05» from minutes. */
export function hm(minutes: number): string {
  return `${Math.floor(minutes / 60)}:${String(Math.round(minutes) % 60).padStart(2, "0")}`;
}

/** Whether a stage is being run now (the panel then refreshes more often). */
export function anyRunning(data: Row | null): boolean {
  return !!data?.runs?.some((run: Row) => run.status === "running" || run.status === "queued");
}

/** 0.9.0 (hooks): the tasks one update of the infobase is for - «#26126 (1.90.1.2), #26128» - or "" for one task. */
export function coveredTasks(run: Row | null | undefined, own?: number | string | null): string {
  const covers: Row[] = (run?.covers || []).filter((cover: Row) => cover.task_id);
  if (covers.length < 2 && !(covers.length === 1 && own && String(covers[0].task_id) !== String(own))) return "";
  return covers.map((cover) => `#${cover.task_id}${String(cover.task_id) === String(own) ? " (ця)" : ""}`
    + (cover.version ? ` ${cover.version}` : "") + (cover.by === "covered" ? " ↺" : "")).join(", ");
}

function Steps({ run }: { run: Row }) {
  return <ul className="stage-steps">{(run.steps || []).map((step: Row, index: number) =>
    <li key={index} className={`stage-step ${step.status}`} title={step.log || undefined}>
      <span aria-hidden="true">{STEP_ICONS[step.status] || "·"}</span>
      <span><b>{step.title}</b>{step.detail ? <small> - {step.detail}</small> : null}</span>
    </li>)}</ul>;
}

/** The panel «Стадії» of an agent tab. */
export function StagesPanel({ sessionId, onClose, onError, onTaskClosed }: {
  sessionId: string; onClose: () => void; onError: (message: string) => void;
  /** 1.38.0: the hook «Закриття задачі» succeeded - the tab asks Bitrix24 again and turns its icon green */
  onTaskClosed?: () => void;
}) {
  const get = useMemo(() => pluginGet("hooks"), []);
  const send = useMemo(() => pluginSend("hooks"), []);
  const [data, setData] = useState<Row | null>(null);
  const [problem, setProblem] = useState("");
  const [version, setVersion] = useState("");
  const [summary, setSummary] = useState("");
  const [comment, setComment] = useState("");
  const [busy, setBusy] = useState("");
  const load = useCallback(() => get<Row>(`/sessions/${sessionId}/stages`, 20_000)
    .then((value) => { setData(value); setProblem(""); })
    .catch((error) => setProblem(String(error.message || error))), [get, sessionId]);
  useEffect(() => { load(); }, [load]);
  const closedAt = data?.stages?.find((stage: Row) => stage.id === "close" && stage.completed)?.last?.finished_at || "";
  useEffect(() => { if (closedAt) onTaskClosed?.(); }, [closedAt]); // eslint-disable-line react-hooks/exhaustive-deps
  const running = anyRunning(data);
  useEffect(() => {
    const timer = window.setInterval(load, running ? 3000 : 15000);
    return () => window.clearInterval(timer);
  }, [load, running]);
  const run = async (hook: string, body: Row, question: string) => {
    if (!window.confirm(question)) return;
    setBusy(hook);
    try {
      await send(`/sessions/${sessionId}/run/${hook}?by=person`, body);
      await load();
    } catch (error) { onError(String((error as Error).message || error)); } finally { setBusy(""); }
  };
  const develop = async (done: boolean) => {
    if (!window.confirm(done ? "Завершити стадію «Розробка»? Далі відкриється «Оновлення»." : "Повернути задачу в стадію «Розробка»?")) return;
    setBusy("development");
    try {
      await send(`/sessions/${sessionId}/development`, { done });
      await load();
    } catch (error) { onError(String((error as Error).message || error)); } finally { setBusy(""); }
  };
  // 0.4.0 (hooks): «Перевірка» - «Пройдено» opens «Закриття», «Повернути у розробку» makes «Розробка» active again
  const [remark, setRemark] = useState("");
  const check = async (passed: boolean) => {
    if (!window.confirm(passed ? "Перевірку пройдено? Далі відкриється «Закриття»."
      : "Повернути задачу у розробку? Стадія «Розробка» стане активною, після доопрацювання - знову «Оновлення» і «Перевірка».")) return;
    setBusy("review");
    try {
      await send(`/sessions/${sessionId}/review`, { passed, comment: remark.trim() || undefined });
      setRemark("");
      await load();
    } catch (error) { onError(String((error as Error).message || error)); } finally { setBusy(""); }
  };
  // 0.5.0 (hooks, вимога користувача 30.11): «Архівування» - the only place a session goes to the archive
  const archive = async () => {
    if (!window.confirm(`Заархівувати сесію агента задачі #${data?.task_id}? Повідомлення їй більше не надсилаються; повернути - «З архіву».`)) return;
    setBusy("archive");
    try {
      await send(`/sessions/${sessionId}/archive`, {});
      await load();
    } catch (error) { onError(String((error as Error).message || error)); } finally { setBusy(""); }
  };
  // 0.10.0 (hooks, вимога користувача 01.12): «Оновити дані задачі» - the status of the task is read from Bitrix24 now; a task
  // the creator returned to rework goes back to «Розробка» (a background check does the same once in 5 minutes)
  const [synced, setSynced] = useState<Row | null>(null);
  const sync = async () => {
    setBusy("sync");
    try {
      setSynced({ ...(await send(`/sessions/${sessionId}/sync`, {})), at: new Date().toISOString() });
      onTaskClosed?.();
      await load();
    } catch (error) { onError(String((error as Error).message || error)); } finally { setBusy(""); }
  };
  const pending: Row[] = data?.time_pending || [];
  const preview: Row = data?.close_preview || {};
  return <aside className="agent-info stages-panel" aria-label="Стадії задачі">
    <header>
      <b>Стадії</b>
      {data?.task_id ? <small className="muted">#{data.task_id}</small> : null}
      <span className="spacer" />
      <button className="link close" onClick={sync} disabled={!!busy} title="Оновити дані задачі з Bitrix24 (статус; повернуту на доопрацювання задачу - знову в «Розробку»)"
        aria-label="Оновити дані задачі">{busy === "sync" ? "…" : "↻"}</button>
      <button className="link close" onClick={onClose} title="Сховати панель" aria-label="Сховати панель стадій">✕</button>
    </header>
    <div className="agent-info-scroll">
      {synced && <p className="plugin-note">{synced.returned ? "Постановник повернув задачу на доопрацювання - стадія «Розробка» знову в роботі."
        : synced.checked ? (synced.status == null ? `Статус задачі в Bitrix24 не прочитано: ${synced.problem || "немає відповіді"}.` : `Статус задачі в Bitrix24: «${synced.status_title || synced.status}».`)
        : "Дані оновлено."} <small className="muted">{at(synced.at)}</small></p>}
      {problem && <p className="plugin-note">{problem.includes("вимкнений") ? "Плагін «Хуки задач» вимкнений («Розробка → Плагіни»)." : problem}</p>}
      {!data && !problem && <p className="plugin-note">Завантаження…</p>}
      {data && <ol className="stages-line">{data.stages.map((stage: Row, index: number) => {
        const last: Row | null = stage.last;
        const hook: Row | null = stage.hook;
        // 0.3.0: a done stage is green and folded (a click unfolds it); the key makes it fold when it becomes done
        return <li key={`${stage.id}-${stage.completed ? "done" : "open"}`} className={`stage ${stage.state} ${stage.completed ? "completed" : ""}`}>
          <details open={!stage.completed}>
          <summary className="stage-head">
            <span className="stage-index">{stage.completed ? "✓" : index + 1}</span>
            <b>{stage.title}</b>
            <span className={`stage-state ${stage.state}`}>{RUN_STATES[stage.state] || stage.state}</span>
          </summary>
          <div className="stage-body">
          {!hook && stage.id !== "review" && stage.id !== "archive" && <small className="muted">Хука для стадії немає або він не діє в контурі {data.contour}.</small>}          {hook && <small className="muted" title={hook.description}>{hook.actions.join(" → ")}{hook.confirm && hook.event === "request" ? " · запит агента схвалює людина" : ""}</small>}
          {last && <>
            <small className="muted">{at(last.created_at)} · {BY[last.by] || last.by}{last.params?.version ? ` · версія ${last.params.version}` : ""}</small>
            {stage.id === "update" && coveredTasks(last, data.task_id) && <small className="stage-covers"
              title="Одне оновлення бази для кількох задач: запити приєднуються до оновлення, що ще не почалось; ↺ - задача, чиє оновлення не вдалося, а версію принесло це оновлення">
              Одне оновлення для задач: {coveredTasks(last, data.task_id)}{last.task_id && String(last.task_id) !== String(data.task_id) ? ` · запущено задачею #${last.task_id}` : ""}</small>}
            <Steps run={last} />
          </>}
          {stage.id === "development" && data.development_done_at && <small className="muted">Розробку завершено {at(data.development_done_at)}</small>}
          {stage.id === "review" && data.review_passed_at && stage.completed && <small className="muted">Перевірку пройдено {at(data.review_passed_at)}</small>}
          {stage.id === "review" && !stage.completed && data.review_returned_at && <small className="muted">
            Повернуто у розробку {at(data.review_returned_at)}{data.review_comment ? `: ${data.review_comment}` : ""}</small>}
          {stage.note && <small className={`stage-note ${stage.available || stage.state === "active" || stage.completed ? "" : "locked"}`}>
            {stage.available || stage.state === "active" || stage.completed ? "" : "🔒 "}{stage.note}</small>}
          {stage.id === "review" && stage.available && <div className="stage-form">
            <textarea rows={2} value={remark} onChange={(event) => setRemark(event.target.value)}
              placeholder="Зауваження (необов'язково; потрапить у розмову сесії)" />
            <div className="stage-buttons">
              <button className="primary" disabled={!!busy} onClick={() => check(true)}>{busy === "review" ? "Запис…" : "Пройдено"}</button>
              <button className="secondary" disabled={!!busy} onClick={() => check(false)}>Повернути у розробку</button>
            </div>
          </div>}
          {/* 0.7.0 (hooks): the hook «Передача на перевірку» (DEV: Bitrix24 -> «Тестування») runs by itself; a failed one is repeated here */}
          {stage.id === "review" && hook && (last?.status === "failed" || (!last && stage.available)) && <div className="stage-buttons">
            <button className="secondary" disabled={!!busy}
              onClick={() => run(hook.id, {}, `${last ? "Повторити" : "Запустити"} хук «${hook.title}» (${hook.actions.join(", ")})?`)}>
              {last ? "Повторити хук" : "Запустити хук"}</button>
          </div>}
          {stage.id === "archive" && stage.completed && data.archived_at && <small className="muted">Заархівовано {at(data.archived_at)}</small>}
          {stage.id === "archive" && stage.available && <div className="stage-buttons">
            <button className="primary" disabled={!!busy} onClick={archive}>{busy === "archive" ? "Запис…" : "В архів"}</button>
          </div>}
          {stage.id === "development" && <div className="stage-buttons">
            {stage.state === "active" && <button className="primary" disabled={!!busy} onClick={() => develop(true)}>Завершено</button>}
            {stage.state === "done" && <button className="link" disabled={!!busy} onClick={() => develop(false)}>Повернути в розробку</button>}
            {hook && last?.status === "failed" && <button className="secondary" disabled={!!busy}
              onClick={() => run(hook.id, {}, `Повторити хук «${hook.title}» (${hook.actions.join(", ")})?`)}>Повторити хук</button>}
          </div>}
          {hook && stage.id === "update" && <div className="stage-form">
            <input value={version} onChange={(event) => setVersion(event.target.value)} placeholder="Очікувана версія x.y.z.w (необов'язково)"
              disabled={stage.available === false} />
            <button className="primary" disabled={!!busy || stage.available === false}
              onClick={() => run(hook.id, version.trim() ? { version: version.trim() } : {},
                "Оновити базу зараз? Aftertime зупинить Apache, оновить базу з EDT і запустить Apache знову.")}>
              {busy === hook.id ? "Запуск…" : "Оновити базу"}</button>
          </div>}
          {hook && stage.id === "close" && <div className="stage-form">
            {pending.length > 0
              ? <small>Буде записано час: {pending.map((day) => `${day.date} ${hm(day.minutes)}`).join(", ")}</small>
              : <small className="muted">Нового часу для запису немає.</small>}
            {!stage.completed && (preview.time || preview.comment) && <div className="stage-preview">
              <small className="muted">Стандартне закриття (поля нижче необов'язкові):</small>
              {preview.time && <small>Коментар часу: {summary.trim() ? "шаблон хука з вашим текстом «Що зроблено»" : `«${preview.time}»`}</small>}
              {preview.comment && <small>Звіт: «{comment.trim() || preview.comment}»</small>}
            </div>}
            <input value={summary} onChange={(event) => setSummary(event.target.value)}
              placeholder="Що зроблено (необов'язково; типово - назва задачі)" disabled={stage.available === false} />
            <textarea rows={2} value={comment} onChange={(event) => setComment(event.target.value)}
              placeholder="Звіт постановнику (необов'язково; типово - шаблон хука)" disabled={stage.available === false} />
            <button className="primary" disabled={!!busy || stage.available === false}
              onClick={() => run(hook.id, { summary: summary.trim() || undefined, comment: comment.trim() || undefined },
                `Закрити задачу #${data.task_id}? Буде записано час, додано звіт, увімкнено контроль і натиснуто «Завершити».`)}>
              {busy === hook.id ? "Запуск…" : "Закрити задачу"}</button>
          </div>}
          </div>
          </details>
        </li>;
      })}</ol>}
      {data && data.runs.length > 0 && <details className="agent-info-section">
        <summary><span>Журнал хуків</span><span className="agent-info-extra">{data.runs.length}</span></summary>
        <div className="agent-info-body">{data.runs.map((item: Row) => <div key={item.id} className={`stage-run ${item.status}`}>
          <small>{at(item.created_at)} · <b>{item.title}</b> · {RUN_STATES[item.status] || item.status} · {BY[item.by] || item.by}
            {coveredTasks(item, data.task_id) ? ` · задачі ${coveredTasks(item, data.task_id)}` : ""}</small>
          {item.error ? <small className="error-text">{item.error}</small> : null}
        </div>)}</div>
      </details>}
    </div>
  </aside>;
}

/** «Розробка → Хуки»: the hooks of the stages - event, actions (JSON), approval by a person, contours; the journal. */
export function HooksView({ get, onError }: PluginViewProps) {
  const send = useMemo(() => pluginSend("hooks"), []);
  const [data, setData] = useState<Row | null>(null);
  const [runs, setRuns] = useState<Row[]>([]);
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const load = useCallback(() => {
    get<Row>("/hooks").then((value) => {
      setData(value);
      setDrafts(Object.fromEntries(value.hooks.map((hook: Row) => [hook.id, JSON.stringify(hook.actions, null, 2)])));
    }).catch((error) => onError(String(error.message || error)));
    get<Row[]>("/runs?limit=30").then(setRuns).catch(() => undefined);
  }, [get, onError]);
  useEffect(() => { load(); }, [load]);
  const save = async (hook: Row, change: Row) => {
    try {
      const actions = change.actions ?? JSON.parse(drafts[hook.id] || "[]");
      await send(`/hooks/${hook.id}`, { ...hook, ...change, actions }, "PUT");
      load();
    } catch (error) { onError(error instanceof SyntaxError ? `Дії хука «${hook.title}»: не JSON (${error.message})` : String((error as Error).message || error)); }
  };
  const reset = async () => {
    if (!window.confirm("Повернути типові хуки (Розробка, Оновлення бази, Передача на перевірку, Закриття задачі)? Ваші зміни хуків буде замінено.")) return;
    try { await send("/hooks/reset", {}); load(); } catch (error) { onError(String((error as Error).message || error)); }
  };
  if (!data) return <p className="plugin-note">Завантаження…</p>;
  return <div className="plugin-view hooks-view">
    <p className="plugin-note">Хуки виконують штатні операції стадій задачі замість агента. Подія «{data.events.session_created}» спрацьовує, коли
      для задачі створюють агента; «{data.events.request}» - коли агент просить Aftertime (curl з системного запиту) або людина натискає кнопку
      в панелі «Стадії» сесії; «{data.events.stage_opened}» - коли відкривається стадія «Перевірка» (базу успішно оновлено). Дії виконуються по черзі; дія з <code>"always": true</code> виконується й після помилки попередньої.</p>
    {data.template_fields && <p className="plugin-note">Шаблони закриття (<code>template</code> дій <code>b24_time</code>, <code>b24_comment</code>) - стандартний
      текст, коли людина чи агент нічого не написали. Поля: {Object.entries(data.template_fields as Record<string, string>)
        .map(([key, title]) => <span key={key}><code>{`{${key}}`}</code> - {title}; </span>)}</p>}
    <div className="hooks-toolbar">
      <button className="secondary" onClick={reset}>Типові хуки</button>
      <small className="muted">{data.custom ? "Хуки змінено вручну" : "Діють типові хуки"}</small>
    </div>
    {data.hooks.map((hook: Row) => <section key={hook.id} className="hook-card">
      <header>
        <b>{hook.title}</b> <code>{hook.id}</code>
        <span className="muted">· {data.events[hook.event] || hook.event}{hook.stage ? ` · стадія «${data.stages[hook.stage] || hook.stage}»` : ""}</span>
        <span className="spacer" />
        <label><input type="checkbox" checked={hook.enabled} onChange={(event) => save(hook, { enabled: event.target.checked })} /> увімкнено</label>
        {hook.event === "request" && <label title="Запит агента чекає схвалення людини (картка в сесії); кнопка людини виконує одразу">
          <input type="checkbox" checked={hook.confirm} onChange={(event) => save(hook, { confirm: event.target.checked })} /> схвалює людина</label>}
      </header>
      {hook.description && <p className="muted">{hook.description}</p>}
      <label className="hook-field">Контури (через кому)
        <input defaultValue={(hook.contours || []).join(", ")} onBlur={(event) => {
          const contours = event.target.value.split(",").map((item) => item.trim()).filter(Boolean);
          if (contours.join(",") !== (hook.contours || []).join(",")) save(hook, { contours });
        }} /></label>
      <label className="hook-field">Дії (JSON: {Object.keys(data.actions).join(", ")})
        <textarea rows={Math.min(14, 2 + (drafts[hook.id] || "").split("\n").length)} className="mono" value={drafts[hook.id] || ""}
          onChange={(event) => setDrafts({ ...drafts, [hook.id]: event.target.value })} /></label>
      <div className="hook-actions-help">{hook.actions.map((action: Row, index: number) => {
        const kind = data.actions[action.type];
        const params = { ...(kind?.params || {}), ...action };
        delete params.type;
        return <small key={index} className="muted">{index + 1}. {action.title || kind?.title || action.type}
          {Object.keys(params).length ? ` (${Object.entries(params).map(([key, value]) => `${key}: ${JSON.stringify(value)}`).join(", ")})` : ""}</small>;
      })}</div>
      <button className="primary" onClick={() => save(hook, {})}>Зберегти дії</button>
    </section>)}
    <section className="hook-card">
      <header><b>Журнал запусків</b><span className="spacer" /><button className="link" onClick={load}>↻ Оновити</button></header>
      {runs.length ? <table className="hooks-runs"><thead><tr><th>Коли</th><th>Хук</th><th>Задача</th><th>Хто</th><th>Стан</th><th>Кроки</th></tr></thead>
        <tbody>{runs.map((item) => <tr key={item.id} className={item.status}>
          <td>{at(item.created_at)}</td><td>{item.title}</td><td>{coveredTasks(item) || (item.task_id ? `#${item.task_id}` : "—")}</td><td>{BY[item.by] || item.by}</td>
          <td>{RUN_STATES[item.status] || item.status}</td>
          <td><Steps run={item} /></td>
        </tr>)}</tbody></table> : <small className="muted">Запусків ще не було.</small>}
    </section>
  </div>;
}
