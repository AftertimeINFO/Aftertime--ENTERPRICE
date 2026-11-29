import { useEffect, useMemo, useRef, useState } from "react";
import type { Row } from "../../api";
import { FormView } from "./FormView";
import { CodeArea, mockupsApi, when, WHO, type Mockup } from "./MockupsView";
import { MockSession, type Compiled } from "./runtime";

/**
 * Editor of a mockup v2 (mockups 0.2.0): the YAML specification (left) and the expected forms drawn live (right) with
 * the marks of the task's changes over the real forms from EDT. The server compiles (base + changes + mock), the
 * runtime draws; nothing is saved until «Зберегти».
 */
export function useCompiled(mockupKey: string, spec: string | undefined, onError?: (message: string) => void, version?: number) {
  const [compiled, setCompiled] = useState<Compiled | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (spec === undefined) return;
    let gone = false;
    const timer = window.setTimeout(() => {
      setBusy(true);
      mockupsApi.compile(mockupKey, spec).then((next) => { if (!gone) setCompiled(next); })
        .catch((error) => onError?.(String(error.message || error))).finally(() => !gone && setBusy(false));
    }, 300);
    return () => { gone = true; window.clearTimeout(timer); };
  }, [mockupKey, spec, onError, version]);
  return { compiled, busy };
}

/** Sources (real forms) named in a spec that are not imported yet. */
function missingSources(compiled: Compiled | null): string[] {
  return (compiled?.problems || []).map((problem) => /реальну форму (\S+) ще не імпортовано/.exec(problem)?.[1]).filter(Boolean) as string[];
}

export function SpecEditor({ mockupKey, onError, onChanged }: { mockupKey: string; onError: (message: string) => void; onChanged: () => void }) {
  const [item, setItem] = useState<Mockup | null>(null);
  const [draft, setDraft] = useState<{ title: string; spec: string; description: string; task_id: string }>({ title: "", spec: "", description: "", task_id: "" });
  const [comment, setComment] = useState("");
  const [history, setHistory] = useState<Row[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState("");
  const [fqn, setFqn] = useState("");
  const [marks, setMarks] = useState(true);
  const [showRemoved, setShowRemoved] = useState(true);
  const [formId, setFormId] = useState<string | null>(null);
  const [tick, setTick] = useState(0);
  const take = (next: Mockup) => {
    setItem(next);
    setDraft({ title: next.title, spec: next.spec || "", description: next.description || "", task_id: next.task_id ? String(next.task_id) : "" });
  };
  useEffect(() => { mockupsApi.get(mockupKey).then(take).catch((error) => onError(String(error.message || error))); }, [mockupKey, onError]);
  const { compiled, busy: compiling } = useCompiled(mockupKey, item ? draft.spec : undefined, onError, item?.version);
  const session = useMemo(() => compiled ? new MockSession(compiled, formId && compiled.forms.some((form) => form.id === formId) ? formId : undefined) : null, [compiled, formId]);
  const imported = useRef(false);
  const run = async (action: () => Promise<Mockup>, message: string) => {
    setBusy(true);
    try {
      const next = await action();
      take(next);
      setSaved(message);
      onChanged();
      if (history) setHistory(await mockupsApi.history(mockupKey));
    } catch (error: any) { onError(String(error.message || error)); } finally { setBusy(false); }
  };
  const missing = missingSources(compiled);
  // a mockup created from an example names real forms: import them once, automatically
  useEffect(() => {
    if (!item || imported.current || !missing.length || busy) return;
    imported.current = true;
    (async () => {
      for (const source of missing) await run(() => mockupsApi.importBase(mockupKey, source), `Імпортовано з EDT: ${source}`);
    })();
  }, [missing.join("|"), item?.key]);
  if (!item) return <p className="plugin-note">Завантаження макета…</p>;
  const dirty = draft.title !== item.title || draft.spec !== (item.spec || "") || draft.description !== (item.description || "") || draft.task_id !== (item.task_id ? String(item.task_id) : "");
  const save = () => run(() => mockupsApi.save(mockupKey, { ...draft, task_id: draft.task_id.trim() || null, expect_version: item.version }), "Збережено");
  const setStatus = (status: string) => run(async () => {
    if (dirty) await mockupsApi.save(mockupKey, { ...draft, task_id: draft.task_id.trim() || null, expect_version: item.version });
    const fresh = await mockupsApi.get(mockupKey);
    return mockupsApi.status(mockupKey, { status, comment, expect_version: fresh.version });
  }, "Стан змінено");
  const problems = (compiled?.problems || []).filter((problem) => !/ще не імпортовано/.test(problem) || !busy);
  return <section className="mockup-edit" aria-label={`Макет ${item.title}`}>
    <div className="mockup-head">
      <input className="mockup-title" aria-label="Назва макета" value={draft.title} onChange={(event) => setDraft({ ...draft, title: event.target.value })} />
      <span className={`mockup-status st-${item.status}`}>{item.status_title}</span>
      <span className="mockup-note">версія {item.version} · {when(item.updated_at)} · {WHO[item.updated_by] || item.updated_by}</span>
    </div>
    <div className="mockup-meta">
      <label htmlFor="mockup-task">Задача Bitrix24</label>
      <input id="mockup-task" placeholder="номер задачі" value={draft.task_id} onChange={(event) => setDraft({ ...draft, task_id: event.target.value })} />
      <label htmlFor="mockup-desc">Опис для агента</label>
      <textarea id="mockup-desc" value={draft.description} onChange={(event) => setDraft({ ...draft, description: event.target.value })} />
      <label>Реальні форми (EDT)</label>
      <div className="mockup-actions">
        {Object.values(item.bases || {}).map((base) => <span key={base.fqn} className="mockup-note" title={`імпорт ${when(base.imported_at)}, ${WHO[base.imported_by] || base.imported_by}`}>
          {base.title} ({base.elements} ел.) <button disabled={busy} onClick={() => run(() => mockupsApi.importBase(mockupKey, base.fqn), "Базу оновлено з EDT")} title={base.fqn}>↻</button></span>)}
        <input placeholder="DataProcessor.X.Forms.Y / Document.X.Forms.ФормаДокумента" value={fqn} onChange={(event) => setFqn(event.target.value)} style={{ minWidth: 320 }} />
        <button disabled={busy || !fqn.trim()} onClick={() => run(() => mockupsApi.importBase(mockupKey, fqn.trim()), `Імпортовано з EDT: ${fqn.trim()}`)}>Імпорт з EDT</button>
      </div>
    </div>
    <div className="mockup-split">
      <div className="mockup-source">
        <div className="mockup-source-bar">
          <span>Специфікація (YAML)</span>
          <a href="/api/v1/plugins/mockups/language" target="_blank" rel="noreferrer">Довідка формату</a>
          <a href={`#/dev/mockups/test/${item.key}`}>Тестування</a>
          {compiling && <span>компіляція…</span>}
        </div>
        <CodeArea value={draft.spec} onChange={(spec) => setDraft({ ...draft, spec })} />
      </div>
      <div className="mockup-preview">
        {!!problems.length && <ul className="mockup-problems">{problems.map((problem) => <li key={problem}>{problem}</li>)}</ul>}
        {compiled && compiled.forms.length > 1 && <div className="mockup-forms">{compiled.forms.map((form) =>
          <button key={form.id} className={session?.form === form.id ? "on" : ""} onClick={() => setFormId(form.id)}>{form.id}</button>)}</div>}
        <div className="mockup-actions" style={{ marginBottom: 8 }}>
          <label className="mockup-note"><input type="checkbox" checked={marks} onChange={(event) => setMarks(event.target.checked)} /> позначати доопрацювання</label>
          <label className="mockup-note"><input type="checkbox" checked={showRemoved} onChange={(event) => setShowRemoved(event.target.checked)} /> показувати прибране</label>
        </div>
        {session && <FormView key={session.form} session={session} marks={marks} showRemoved={showRemoved} onChange={() => setTick((value) => value + 1)} />}
        {session && <p className="mockup-note">Зелене - нове, жовте - змінене, синє - перенесене, закреслене - прибрати. Вигляд наближений до «Таксі»; кліки працюють (поведінка з мок-шару).</p>}
      </div>
    </div>
    <div className="mockup-actions">
      <button disabled={busy || !dirty} onClick={save}>Зберегти</button>
      {item.status !== "review" && <button disabled={busy || !draft.spec.trim()} onClick={() => setStatus("review")}>На погодження</button>}
      <a href={`/api/v1/plugins/mockups/forms/${item.key}/agent.md`} target="_blank" rel="noreferrer">Для агента</a>
      <span className="spacer" />
      {saved && <span className="mockup-note">{saved}</span>}
      <button onClick={async () => setHistory(history ? null : await mockupsApi.history(mockupKey))}>{history ? "Сховати історію" : "Історія"}</button>
      {!item.archived
        ? <button disabled={busy} onClick={() => run(() => mockupsApi.archive(mockupKey), "У архіві")}>В архів</button>
        : <button disabled={busy} onClick={() => run(() => mockupsApi.restore(mockupKey), "Відновлено")}>Відновити</button>}
    </div>
    <div className="mockup-decision">
      <textarea placeholder="Коментар до рішення" value={comment} onChange={(event) => setComment(event.target.value)} />
      <button disabled={busy || !draft.spec.trim() || !!problems.length} onClick={() => setStatus("approved")} title={problems.length ? "Спершу усуньте проблеми специфікації" : ""}>Погодити</button>
      <button disabled={busy} onClick={() => setStatus("rejected")}>Відхилити</button>
    </div>
    {item.decision?.comment && <p className="mockup-note">Рішення «{item.status_title}» ({WHO[item.decision.by] || item.decision.by}, {when(item.decision.at)}): {item.decision.comment}</p>}
    {history && <div className="mockup-history"><table><tbody>{history.map((row) => <tr key={row.version}>
      <td>v{row.version}</td><td>{when(row.created_at)}</td><td>{WHO[row.author] || row.author}</td><td>{row.note || ""}</td>
      <td><button onClick={() => setDraft((value) => ({ ...value, spec: row.spec || "" }))} title="Підставити специфікацію цієї версії (зберегти - окремо)">Текст</button></td>
    </tr>)}</tbody></table></div>}
  </section>;
}
