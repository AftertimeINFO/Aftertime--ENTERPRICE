import { useEffect, useMemo, useState } from "react";
import type { TaskPanelProps } from "../extensions";
import { FormPreview } from "./FormPreview";
import { FormView } from "./FormView";
import { mockupsApi, SPEC_TEMPLATE, useParsed, type Mockup } from "./MockupsView";
import { MockSession } from "./runtime";
import { useCompiled } from "./SpecEditor";
import "./mockups.css";

/** Panel «Макети» in the card of a Bitrix24 task (extension point ``taskPanels``): the mockups of the task, the first drawn. */
export function TaskMockups({ task, onError, openPlugin }: TaskPanelProps) {
  const taskId = Number(task?.id || task?.task_id || 0) || null;
  const [items, setItems] = useState<Mockup[] | null>(null);
  const [first, setFirst] = useState<Mockup | null>(null);
  useEffect(() => {
    if (!taskId) return;
    mockupsApi.list({ task_id: taskId }).then(async (rows) => {
      setItems(rows);
      setFirst(rows.length ? await mockupsApi.get(rows[0].key) : null);
    }).catch((error) => onError(String(error.message || error)));
  }, [taskId, onError]);
  if (!taskId) return null;
  const open = (key: string, view = "forms") => {
    if (openPlugin) openPlugin("mockups", view, { mockup: key, id: key });
    else window.location.hash = `#/dev/mockups/${view}/${encodeURIComponent(key)}`;
  };
  const create = async () => {
    try {
      const made = await mockupsApi.create({ title: `Макет до задачі #${taskId}`, task_id: taskId, task_title: task?.title || "", spec: SPEC_TEMPLATE });
      open(made.key);
    } catch (error: any) { onError(String(error.message || error)); }
  };
  return <section className="task-mockups" aria-label="Макети задачі">
    {items && items.length > 1 && <p className="mockup-note">Макетів задачі: {items.length}</p>}
    {items && !items.length && <p className="mockup-note">Макету для задачі ще немає. <button onClick={create}>Створити макет</button> або попросіть агента задачі скласти його (реальна форма з EDT + доопрацювання + сценарії плану приймання).</p>}
    {items?.map((item) => <div key={item.key} className="mockup-actions">
      <button className="mockup-item" onClick={() => open(item.key)}>
        <b>{item.title}</b><span className={`mockup-status st-${item.status}`}>{item.status_title}</span>
        {item.tests && <small>сценарії {item.tests.passed} з {item.tests.total}</small>}
        {item.verification && <small>реалізація: {item.verification.ok ? "відповідає" : "є розбіжності"}</small>}
      </button>
      {(item.format ?? 1) >= 2 && <button onClick={() => open(item.key, "test")}>Тестування</button>}
    </div>)}
    {first && ((first.format ?? 1) >= 2 ? <PreviewV2 mockup={first} onError={onError} /> : first.text ? <Preview text={first.text} /> : null)}
  </section>;
}

function Preview({ text }: { text: string }) {
  const parsed = useParsed(text);
  return parsed.form ? <div className="mockup-preview" style={{ marginTop: 8 }}><FormPreview form={parsed.form} /></div> : null;
}

function PreviewV2({ mockup, onError }: { mockup: Mockup; onError: (message: string) => void }) {
  const { compiled } = useCompiled(mockup.key, mockup.spec || "", onError, mockup.version);
  const session = useMemo(() => compiled ? new MockSession(compiled) : null, [compiled]);
  const [, setTick] = useState(0);
  return session ? <div className="mockup-preview" style={{ marginTop: 8 }}><FormView session={session} marks onChange={() => setTick((value) => value + 1)} /></div> : null;
}
