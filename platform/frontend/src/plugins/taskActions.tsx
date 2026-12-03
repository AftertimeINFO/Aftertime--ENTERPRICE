import { useEffect, useMemo, useRef, useState } from "react";
import type { Row } from "../api";
import { pluginGet, pluginSend } from "./pluginApi";

/**
 * devportal 0.21.0-0.22.0 (Aftertime 1.85.0, вимоги користувача 03.12): actions on a task straight from the interface,
 * through the integration module (Bitrix24 now) - the stage is changed from its chip (a list of the stages of the
 * project of the task in their colors), «Завершити» completes the task (with the control of the creator). The new value
 * is kept in Aftertime at once; an error is shown beside the control.
 */

export function StagePicker({ task, color, onMoved }: { task: Row; color?: string; onMoved?: (stage: Row) => void }) {
  const [open, setOpen] = useState(false), [stages, setStages] = useState<Row[] | null>(null);
  const [busy, setBusy] = useState(false), [problem, setProblem] = useState("");
  const box = useRef<HTMLSpanElement>(null);
  const send = useMemo(() => pluginSend("devportal"), []);
  useEffect(() => {
    if (!open) return;
    let alive = true;
    setProblem("");
    pluginGet("devportal")<Row>(`/tasks/${encodeURIComponent(String(task.id))}/stages`)
      .then((row) => { if (alive) setStages(row.stages || []); })
      .catch((error) => { if (alive) { setStages([]); setProblem(String(error.message || error)); } });
    const close = (event: Event) => { if (!box.current?.contains(event.target as Node)) setOpen(false); };
    const key = (event: KeyboardEvent) => { if (event.key === "Escape") setOpen(false); };
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", key);
    return () => { alive = false; document.removeEventListener("mousedown", close); document.removeEventListener("keydown", key); };
  }, [open, task.id]);
  const move = (stage: Row) => {
    if (busy || Number(stage.id) === Number(task.stage_id)) { setOpen(false); return; }
    setBusy(true); setProblem("");
    send(`/tasks/${encodeURIComponent(String(task.id))}/stage`, { stage_id: stage.id })
      .then((row: Row) => { setOpen(false); onMoved?.({ stage: row.stage, stage_id: row.stage_id, color: stage.color }); })
      .catch((error) => setProblem(String((error as Error).message || error)))
      .finally(() => setBusy(false));
  };
  return <span className="stage-picker" ref={box} onClick={(event) => event.stopPropagation()}>
    <button type="button" className="stage-picker-btn" onClick={() => setOpen(!open)} disabled={busy} title="Змінити стадію" aria-haspopup="listbox" aria-expanded={open}>
      {task.stage ? <span className="dev-chip" style={color ? { ["--chip" as string]: color } : undefined}>{task.stage}</span> : <span className="muted">—</span>}
      <i aria-hidden="true">▾</i>
    </button>
    {open && <span className="stage-picker-pop" role="listbox" aria-label="Стадії">
      {!stages && !problem && <span className="muted">Завантаження…</span>}
      {(stages || []).map((stage) => <button key={stage.id} type="button" role="option" aria-selected={Number(stage.id) === Number(task.stage_id)}
        className={Number(stage.id) === Number(task.stage_id) ? "current" : ""} onClick={() => move(stage)}>
        <span className="dev-chip" style={{ ["--chip" as string]: stage.color }}>{stage.title}</span>{Number(stage.id) === Number(task.stage_id) ? " ✓" : ""}
      </button>)}
      {stages && !stages.length && !problem && <span className="muted">У проєкту задачі немає стадій</span>}
      {problem && <span className="task-action-error">{problem}</span>}
    </span>}
    {!open && problem && <span className="task-action-error inline" onClick={() => setProblem("")}>{problem}</span>}
  </span>;
}

export function CompleteButton({ task, onDone }: { task: Row; onDone?: (row: Row) => void }) {
  const [busy, setBusy] = useState(false), [problem, setProblem] = useState("");
  const send = useMemo(() => pluginSend("devportal"), []);
  useEffect(() => { if (!problem) return; const timer = window.setTimeout(() => setProblem(""), 12000); return () => window.clearTimeout(timer); }, [problem]);
  if (task.open === false) return null;
  const complete = () => {
    if (!window.confirm(`Завершити задачу #${task.id} «${task.name || task.title}»?\nПостановник отримає її на контроль («Очікує на контроль»).`)) return;
    setBusy(true); setProblem("");
    send(`/tasks/${encodeURIComponent(String(task.id))}/complete`, {})
      .then((row: Row) => onDone?.(row))
      .catch((error) => setProblem(String((error as Error).message || error)))
      .finally(() => setBusy(false));
  };
  return <span className="task-timer-wrap">
    <button type="button" className="task-complete" disabled={busy} onClick={complete} title="Завершити задачу (на контроль постановнику)">{busy ? "…" : "✓ Завершити"}</button>
    {problem && <span className="task-timer-error" role="alert" onClick={() => setProblem("")}>{problem}</span>}
  </span>;
}
