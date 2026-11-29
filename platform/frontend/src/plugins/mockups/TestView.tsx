import { useCallback, useEffect, useRef, useState } from "react";
import type { PluginViewProps } from "../pluginApi";
import { EventLog, FormView } from "./FormView";
import { mockupsApi, when, WHO, type Mockup } from "./MockupsView";
import { MockSession, runAll, type Scenario, type ScenarioResult, type Step, type StepResult } from "./runtime";
import { useCompiled } from "./SpecEditor";
import "./mockups.css";

/**
 * Tab «Тестування» (mockups 0.2.0): the mockup as a working form - click, type, switch; the scenarios of the acceptance
 * plan run on the same runtime with the result of every step; after the implementation - the check of the real form
 * from EDT against the expected one, and a draft of the Vanessa feature for the E2E.
 */
export function MockupTestView({ onError, state }: PluginViewProps) {
  const [items, setItems] = useState<Mockup[] | null>(null);
  const [selected, setSelected] = useState<string | null>(() => (state?.id as string) || (state?.mockup as string) || null);
  useEffect(() => { mockupsApi.list().then((rows) => setItems(rows.filter((row) => (row.format ?? 1) >= 2))).catch((error) => onError(String(error.message || error))); }, [onError]);
  useEffect(() => { const key = state?.id || state?.mockup; if (key) setSelected(String(key)); }, [state?.id, state?.mockup, state?.at]);
  useEffect(() => { if (!selected && items?.length) setSelected(items[0].key); }, [items, selected]);
  return <div className="mockups">
    <aside className="mockups-list" aria-label="Макети для тестування">
      {items === null && <p className="plugin-note">Завантаження…</p>}
      {items?.length === 0 && <p className="plugin-note">Макетів v2 немає: створіть у «Макети» («+ Макет» або «Приклад»).</p>}
      {items?.map((item) => <button key={item.key} className={`mockup-item ${item.key === selected ? "active" : ""}`} onClick={() => setSelected(item.key)}>
        <b>{item.title}</b>
        <span className={`mockup-status st-${item.status}`}>{item.status_title}</span>
        <small>{item.tests ? `сценарії: ${item.tests.passed} з ${item.tests.total} (${when(item.tests.at)})` : "сценарії ще не проганялись"}</small>
        {item.verification && <small>реалізація: {item.verification.ok ? "відповідає" : "є розбіжності"} ({when(item.verification.at)})</small>}
      </button>)}
    </aside>
    {selected ? <Tester key={selected} mockupKey={selected} onError={onError} /> : <p className="plugin-note">Оберіть макет.</p>}
  </div>;
}

export function Tester({ mockupKey, onError }: { mockupKey: string; onError: (message: string) => void }) {
  const [item, setItem] = useState<Mockup | null>(null);
  const [run, setRun] = useState(0);
  const [, setTick] = useState(0);
  const [results, setResults] = useState<ScenarioResult[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [marks, setMarks] = useState(false);
  // 0.4.0: a scenario is played on the visible form step by step (▶), «Прогнати» checks all of them at once
  const [session, setSession] = useState<MockSession | null>(null);
  const [playing, setPlaying] = useState<{ index: number; step: number; target: string | null } | null>(null);
  const [speed, setSpeed] = useState(700);
  const stopRef = useRef(false);
  const speedRef = useRef(speed);
  speedRef.current = speed;
  useEffect(() => { mockupsApi.get(mockupKey).then(setItem).catch((error) => onError(String(error.message || error))); }, [mockupKey, onError]);
  const { compiled } = useCompiled(mockupKey, item ? item.spec || "" : undefined, onError, item?.version);
  useEffect(() => { stopRef.current = true; setPlaying(null); setSession(compiled ? new MockSession(compiled) : null); }, [compiled, run]);
  useEffect(() => () => { stopRef.current = true; }, []);
  const refresh = useCallback(() => setTick((value) => value + 1), []);
  useEffect(() => {  // the element the step acts on is brought into sight
    if (!playing?.target) return;
    const node = document.querySelector(`.mockup-test [data-name="${CSS.escape(playing.target)}"]`);
    node?.scrollIntoView({ block: "nearest", inline: "nearest", behavior: "smooth" });
  }, [playing?.target, playing?.step]);
  if (!item) return <p className="plugin-note">Завантаження…</p>;
  const play = async (index: number, scenario: Scenario) => {
    if (!compiled) return;
    stopRef.current = false;
    const live = new MockSession(compiled);
    live.log.push(`▶ Сценарій «${scenario.name}»`);
    setSession(live);
    const steps: StepResult[] = [];
    let failed: string | undefined;
    const wait = (factor: number) => new Promise((resolve) => setTimeout(resolve, speedRef.current * factor));
    for (const [stepIndex, step] of (scenario.steps || []).entries()) {
      if (stopRef.current) { failed = "зупинено"; break; }
      setPlaying({ index, step: stepIndex, target: targetOf(step) });
      live.log.push(`Крок ${stepIndex + 1}: ${describe(step)}`);
      refresh();
      await wait(0.6);
      if (stopRef.current) { failed = "зупинено"; break; }
      try { live.step(step); steps.push({ index: stepIndex, step, ok: true }); }
      catch (error: any) {
        steps.push({ index: stepIndex, step, ok: false, error: error.message });
        live.log.push(`⚠ ${error.message}`);
        failed = `крок ${stepIndex + 1}: ${error.message}`;
        refresh();
        break;
      }
      refresh();
      await wait(0.6);
    }
    if (!failed && live.errors.length) failed = `помилки виразів: ${live.errors.join("; ")}`;
    live.log.push(failed ? `✗ ${failed}` : "✓ Сценарій пройдено");
    setResults((all) => { const next = [...(all || scenarios.map(() => undefined as any))]; next[index] = { name: scenario.name, ok: !failed, steps, error: failed }; return next; });
    setPlaying(null);
    refresh();
  };
  const scenarios = compiled?.spec.scenarios || [];
  const runAndSave = async () => {
    if (!compiled) return;
    stopRef.current = true;
    const all = runAll(compiled);
    setResults(all);
    setBusy(true);
    try { setItem(await mockupsApi.saveTests(mockupKey, all.map((result) => ({ name: result.name, ok: result.ok, error: result.error, steps: result.steps.length })))); }
    catch (error: any) { onError(String(error.message || error)); } finally { setBusy(false); }
  };
  const verify = async () => {
    setBusy(true);
    try { setItem(await mockupsApi.verify(mockupKey)); } catch (error: any) { onError(String(error.message || error)); } finally { setBusy(false); }
  };
  // a scenario played alone (▶) leaves the others without a result: count only those that ran
  const ran = (results || []).filter(Boolean);
  const passed = ran.filter((result) => result.ok).length;
  return <section className="mockup-test">
    <div className="mockup-preview">
      {compiled && compiled.problems.length > 0 && <ul className="mockup-problems">{compiled.problems.map((problem) => <li key={problem}>{problem}</li>)}</ul>}
      {compiled && <div className="mockup-forms">
        {compiled.forms.map((form) => <button key={form.id} className={session?.form === form.id ? "on" : ""} onClick={() => { if (session) { session.form = form.id; session.stack = []; refresh(); } }}>{form.id}</button>)}
        <button onClick={() => setRun((value) => value + 1)} title="Почати з початкового стану">Скинути</button>
        <label className="mockup-note" title="Швидкість програвання сценарію (▶)">швидкість <select value={speed} onChange={(event) => setSpeed(Number(event.target.value))}>
          <option value={1400}>повільно</option><option value={700}>звичайно</option><option value={250}>швидко</option></select></label>
        {playing && <button onClick={() => { stopRef.current = true; }} title="Зупинити програвання">■ Зупинити</button>}
        <label className="mockup-note"><input type="checkbox" checked={marks} onChange={(event) => setMarks(event.target.checked)} /> позначати доопрацювання</label>
      </div>}
      {session && <FormView key={`${run}-${session.form}`} session={session} marks={marks} onChange={refresh} playing={playing?.target} />}
    </div>
    <div className="mockup-test-side">
      <div className="mockup-panel">
        <h4>Сценарії плану приймання <span className="spacer" />
          {ran.length > 0 && <span className={passed === ran.length ? "ok" : "fail"} title={ran.length < scenarios.length ? `прогнано ${ran.length} з ${scenarios.length}` : undefined}>{passed} з {ran.length}</span>}
          <button disabled={!compiled || busy || !scenarios.length || !!playing} onClick={runAndSave} title="Перевірити всі сценарії одразу (без показу на формі) й зберегти результат; ▶ біля сценарію - програти його на формі крок за кроком">Прогнати</button>
        </h4>
        {!scenarios.length && <p className="mockup-note">У специфікації немає scenarios.</p>}
        {scenarios.map((scenario, index) => {
          const result = results?.[index];
          const now = playing?.index === index;
          return <details key={index} className={`scenario ${now ? "playing" : ""}`} open={now || (!!result && !result.ok)}>
            <summary>
              <span className={now ? "wait" : result ? (result.ok ? "ok" : "fail") : "wait"}>{now ? "▷" : result ? (result.ok ? "✓" : "✗") : "○"}</span>
              <span>{scenario.name}</span>
              <button style={{ marginLeft: "auto" }} disabled={!compiled || (!!playing && !now)}
                title={now ? "Зупинити" : "Програти на формі крок за кроком"}
                onClick={(event) => { event.preventDefault(); if (now) stopRef.current = true; else void play(index, scenario); }}>{now ? "■" : "▶"}</button>
            </summary>
            <ol>{(scenario.steps || []).map((step, stepIndex) => {
              const stepResult = now ? undefined : result?.steps[stepIndex];
              const cls = now ? (stepIndex === playing!.step ? "now" : stepIndex < playing!.step ? "done" : "") : stepResult && !stepResult.ok ? "fail" : "";
              return <li key={stepIndex} className={cls}>{describe(step)}{stepResult && !stepResult.ok && <div>{stepResult.error}</div>}</li>;
            })}</ol>
          </details>;
        })}
        {item.tests && <p className="mockup-note">Збережено: {item.tests.passed} з {item.tests.total}, {when(item.tests.at)}, {WHO[item.tests.by] || item.tests.by}</p>}
      </div>
      <div className="mockup-panel">
        <h4>Журнал і стан</h4>
        {session && <EventLog session={session} />}
        {session && session.errors.length > 0 && <ul className="mockup-problems">{session.errors.map((error) => <li key={error}>{error}</li>)}</ul>}
        {session && <pre className="mockup-note" style={{ whiteSpace: "pre-wrap", margin: "6px 0 0" }}>state: {JSON.stringify(session.state)}</pre>}
      </div>
      <div className="mockup-panel">
        <h4>Перевірка реалізації <span className="spacer" /><button disabled={busy} onClick={verify} title="Прочитати форми з EDT і звірити з очікуваними">Перевірити в EDT</button></h4>
        <p className="mockup-note">Після розробки й оновлення EDT: справжня форма проти очікуваної (база + доопрацювання) за іменами елементів.</p>
        {item.verification?.forms?.map((form: any) => <div key={form.id}>
          <b>{form.id}</b> {form.error ? <span className="fail">{form.error}</span>
            : <span className={form.report?.ok ? "verify-row ok" : "verify-row fail"}>{form.report?.ok ? "відповідає" : `розбіжностей: ${form.report?.failed} з ${form.report?.checked}`}</span>}
          <ul style={{ margin: "2px 0 6px", paddingLeft: 18 }}>{(form.report?.rows || []).map((row: any) => <li key={row.name} className={`verify-row ${row.ok ? "ok" : "fail"}`}>{row.ok ? "✓" : "✗"} {row.name} ({row.mark}){row.problems.length ? `: ${row.problems.join("; ")}` : ""}</li>)}</ul>
        </div>)}
        {item.verification && <p className="mockup-note">{when(item.verification.at)}, {WHO[item.verification.by] || item.verification.by}</p>}
        <a href={`/api/v1/plugins/mockups/forms/${item.key}/feature`} target="_blank" rel="noreferrer">Чернетка Vanessa (.feature)</a>
      </div>
    </div>
  </section>;
}

/** The element a step acts on (highlighted while the scenario is played). */
function targetOf(step: Step): string | null {
  if (step.click !== undefined) return typeof step.click === "object" ? String(step.click.table) : String(step.click);
  if (step.select) return String(step.select.element);
  if (step.input) return String(step.input.element);
  return null;
}

function describe(step: Record<string, any>): string {
  if (step.open !== undefined) return `відкрити форму ${step.open}`;
  if (step.click !== undefined) return typeof step.click === "object" ? `клітинка ${step.click.table} [${step.click.row}, ${step.click.col}]` : `натиснути ${step.click}`;
  if (step.select) return `вибрати ${step.select.element} = ${step.select.value}`;
  if (step.input) return `ввести ${step.input.element} = ${step.input.value}`;
  if (step.set) return `стан ${JSON.stringify(step.set)}`;
  if (step.expect !== undefined) return `перевірити: ${step.expect}${step.note ? ` (${step.note})` : ""}`;
  return JSON.stringify(step);
}
