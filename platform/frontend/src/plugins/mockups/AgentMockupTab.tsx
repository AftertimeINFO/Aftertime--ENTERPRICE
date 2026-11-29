import { useCallback, useEffect, useState } from "react";
import type { TaskPanelProps } from "../extensions";
import { mockupsApi, SPEC_TEMPLATE, when, WHO, type Mockup } from "./MockupsView";
import { useCompiled } from "./SpecEditor";
import { Tester } from "./TestView";
import "./mockups.css";

/**
 * Tab «Макет» in the session of an agent with a task (Aftertime 1.27.0, extension ``taskPanels.agentTab``): the mockup of
 * the task where the work happens - its state and the decision of a person (approve / reject with a comment) on top,
 * below the working mockup, the scenarios of the acceptance plan and the check of the implementation («Тестування»).
 */
export function AgentMockupTab({ task, onError }: TaskPanelProps) {
  const taskId = Number(task?.id || task?.task_id || 0) || null;
  const [items, setItems] = useState<Mockup[] | null>(null);
  const [key, setKey] = useState<string | null>(null);
  const load = useCallback(() => {
    if (!taskId) return;
    mockupsApi.list({ task_id: taskId }).then((rows) => {
      setItems(rows);
      setKey((current) => current && rows.some((row) => row.key === current) ? current : rows[0]?.key ?? null);
    }).catch((error) => onError(String(error.message || error)));
  }, [taskId, onError]);
  useEffect(() => { load(); }, [load]);
  if (!taskId) return <p className="plugin-note">Сесія без задачі Bitrix24 - макетів немає.</p>;
  if (items === null) return <p className="plugin-note">Завантаження макета…</p>;
  const create = async () => {
    try {
      const made = await mockupsApi.create({ title: `Макет до задачі #${taskId}`, task_id: taskId, task_title: task?.title || "", spec: SPEC_TEMPLATE });
      load();
      setKey(made.key);
    } catch (error: any) { onError(String(error.message || error)); }
  };
  if (!items.length) return <div className="agent-mockup">
    <p className="plugin-note">Макету для задачі #{taskId} ще немає. Попросіть агента скласти його (реальна форма з EDT + доопрацювання + сценарії плану приймання) або <button onClick={create}>створіть із зразка</button>.</p>
  </div>;
  return <div className="agent-mockup">
    {items.length > 1 && <div className="mockup-forms">{items.map((item) => <button key={item.key} className={item.key === key ? "on" : ""} onClick={() => setKey(item.key)}>{item.title}</button>)}</div>}
    {key && <Decision key={key} mockupKey={key} onError={onError} onChanged={load} />}
  </div>;
}

function Decision({ mockupKey, onError, onChanged }: { mockupKey: string; onError: (message: string) => void; onChanged: () => void }) {
  const [item, setItem] = useState<Mockup | null>(null);
  const [comment, setComment] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => { mockupsApi.get(mockupKey).then(setItem).catch((error) => onError(String(error.message || error))); }, [mockupKey, onError]);
  const { compiled } = useCompiled(mockupKey, item ? item.spec || "" : undefined, onError, item?.version);
  if (!item) return <p className="plugin-note">Завантаження…</p>;
  const problems = compiled?.problems || [];
  const decide = async (status: string) => {
    setBusy(true);
    try {
      setItem(await mockupsApi.status(mockupKey, { status, comment, expect_version: item.version }));
      setComment("");
      onChanged();
    } catch (error: any) { onError(String(error.message || error)); } finally { setBusy(false); }
  };
  const tests = item.tests;
  return <>
    <section className="mockup-panel agent-mockup-decision" aria-label="Погодження макета">
      <h4>
        <b>{item.title}</b>
        <span className={`mockup-status st-${item.status}`}>{item.status_title}</span>
        <span className="mockup-note">версія {item.version} · {when(item.updated_at)} · {WHO[item.updated_by] || item.updated_by}</span>
        <span className="spacer" />
        <a href={`#/dev/mockups/forms/${item.key}`}>Специфікація</a>
      </h4>
      <p className="mockup-note">
        {tests ? `Сценарії плану приймання: ${tests.passed} з ${tests.total} (${when(tests.at)})` : "Сценарії ще не проганялись - «Прогнати» нижче"}
        {item.verification ? ` · реалізація: ${item.verification.ok ? "відповідає макету" : "є розбіжності"} (${when(item.verification.at)})` : ""}
      </p>
      {item.description && <p className="mockup-note">{item.description}</p>}
      {problems.length > 0 && <ul className="mockup-problems">{problems.map((problem) => <li key={problem}>{problem}</li>)}</ul>}
      {item.decision?.comment && <p className="mockup-note">Рішення «{item.status_title}» ({WHO[item.decision.by] || item.decision.by}, {when(item.decision.at)}): {item.decision.comment}</p>}
      <div className="mockup-decision">
        <textarea placeholder="Коментар до рішення: що виправити або чому погоджено" value={comment} onChange={(event) => setComment(event.target.value)} />
        <button disabled={busy || problems.length > 0 || item.status === "approved"} onClick={() => decide("approved")}
          title={problems.length ? "Спершу усуньте проблеми специфікації" : "Агент починає зміни форм у EDT лише після погодження"}>Погодити</button>
        <button disabled={busy || item.status === "rejected"} onClick={() => decide("rejected")}>Відхилити</button>
      </div>
    </section>
    <Tester key={`${mockupKey}-${item.version}`} mockupKey={mockupKey} onError={onError} />
  </>;
}
