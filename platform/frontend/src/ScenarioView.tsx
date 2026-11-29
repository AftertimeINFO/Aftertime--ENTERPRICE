import { useEffect, useMemo, useState } from "react";
import { api, type Row } from "./api";
import { SLOW_MS, blockTime, formatDuration, lineTimes, lineTitle, type LineTime } from "./stepTime";

/**
 * The Vanessa scenario of a test, kept in Aftertime (env_ai_dev#28): Aftertime is its source, the bridge writes the
 * .feature to the stand before every run. Blocks follow the scenario's phases; each step shows how it went in the
 * latest report of the test (matched to the report's Vanessa steps by text, in order).
 */
export function ScenarioView({ testId, resultId, runId, script, onError }: { testId: string; resultId: string | null; runId?: string | null; script?: Row | null; onError: (message: string) => void }) {
  const [scenario, setScenario] = useState<Row | null>(null);
  const [missing, setMissing] = useState(false);
  const [steps, setSteps] = useState<Row[]>([]);
  const [editing, setEditing] = useState<number | null>(null);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);

  const load = () => api.testScenario(testId).then((item) => { setScenario(item); setMissing(false); })
    .catch((error) => { setScenario(null); setMissing(String(error).includes("ще немає")); if (!String(error).includes("ще немає")) onError(String(error)); });
  useEffect(() => { setScenario(null); setEditing(null); load(); }, [testId]);  // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    setSteps([]);
    // the report keeps the Allure result in ``data`` (as TestDetail reads it)
    if (resultId) api.reportResult(resultId).then((item) => setSteps(flatten(item.data?.steps || []))).catch(() => {});
  }, [resultId]);

  // env_ai_dev#34: the steps the machine under test reported for the latest Aftertime run of the test;
  // when there are any, a line's status is its own event (exact line of the scenario), not a text match with a report
  const [events, setEvents] = useState<Row | null>(null);
  useEffect(() => {
    setEvents(null);
    if (runId) api.runSteps(runId).then((item) => setEvents(item.steps?.length ? item : null)).catch(() => {});
  }, [runId]);
  const statuses = useMemo(() => (events && scenario && events.scenario_version === scenario.version)
    ? statusesFromEvents(scenario.blocks || [], events.steps)
    : matchSteps(scenario?.blocks || [], steps), [scenario, steps, events]);

  // Aftertime 1.15.0 (B24 26027): how long every line takes - the latest run and the spread over recent runs of this version
  const [durations, setDurations] = useState<Row | null>(null);
  useEffect(() => {
    setDurations(null);
    // this scenario version when it has runs, else the version of the newest run with steps
    if (scenario?.version) api.stepDurations(testId, scenario.version)
      .then((item) => item.runs?.length ? item : api.stepDurations(testId))
      .then(setDurations).catch(() => {});
  }, [testId, scenario?.version, runId]);
  const times = useMemo(() => {
    const blocks = scenario?.blocks || [];
    const lines: Row[] = durations?.lines || [];
    if (!durations || durations.scenario_version === scenario?.version) return lineTimes(blocks, lines as never);
    // another scenario version: a line finds its time by the step text (the same alignment as the report statuses)
    const aligned = matchSteps(blocks, lines.map((item, index) => ({ name: item.text || "", status: String(index) })));
    return aligned.map((index) => (index === undefined ? undefined : lines[Number(index)] as LineTime));
  }, [scenario, durations]);

  // ski_hire/DEV/e2e#12: a Playwright test has no .feature; its scenario is the test of the spec (read-only here)
  if (missing && script?.kind === "playwright") return <PlaywrightScenario script={script} steps={steps} resultId={resultId} />;
  if (missing) return <div className="scenario-empty">
    <p>Сценарію цього тесту в Aftertime ще немає. Імпорт бере поточний .feature стенда як першу версію; далі кроки змінюються тут, а міст пише .feature на стенд перед кожним прогоном.</p>
    <button disabled={busy} onClick={() => { setBusy(true); api.importTestScenario(testId).then(load).catch((error) => onError(String(error))).finally(() => setBusy(false)); }}>Імпортувати сценарій зі стенда</button>
  </div>;
  if (!scenario) return <p className="muted">Завантаження сценарію…</p>;

  const save = (index: number) => {
    const note = window.prompt("Що змінено в кроках (для історії версій)?", "") ?? null;
    if (note === null) return;
    const blocks = structuredClone(scenario.blocks);
    blocks[index].steps = draft.replace(/\r/g, "").split("\n");
    setBusy(true);
    api.saveTestScenario(testId, { base_version: scenario.version, blocks, note }).then((item) => { setScenario(item); setEditing(null); })
      .catch((error) => onError(String(error))).finally(() => setBusy(false));
  };

  let line = 0;
  return <div className="scenario">
    <p className="muted">
      Версія {scenario.version} · {scenario.source === "stand" ? "імпорт зі стенда" : "змінено в Aftertime"} · {new Date(scenario.created_at).toLocaleString("uk-UA")} · файл <code>{scenario.feature}</code>
      {events && events.scenario_version === scenario.version ? " · статуси - з кроків останнього прогону (події машини під тестом)"
        : resultId ? " · статуси - з останнього результату" : " · результату ще немає"}
      {durations?.runs?.length ? ` · час кроків - останній прогін${durations.scenario_version !== scenario.version ? ` версії ${durations.scenario_version} (кроки зіставлено за текстом)` : ""} (наведіть на час: розкид за ${durations.runs.length} прогонів)` : ""}
    </p>
    {scenario.blocks.map((block: Row, index: number) => {
      const first = line;
      line += block.steps.length;
      const own = statuses.slice(first, line);
      const ownTimes = times.slice(first, line);
      const total = blockTime(ownTimes);
      const failed = own.includes("failed") || own.includes("broken");
      return <section key={index} className={`scenario-block${failed ? " failed" : ""}`}>
        <header>
          <b>{block.title}</b>{block.phase && <span className="chip">{block.phase}</span>}
          {total != null && <span className="step-time block" title="Час фази в останньому прогоні (сума кроків)">{formatDuration(total)}</span>}
          {editing !== index && <button disabled={busy || editing !== null} onClick={() => { setEditing(index); setDraft(block.steps.join("\n")); }}>Змінити кроки</button>}
        </header>
        {editing === index
          ? <div className="scenario-edit">
            <textarea spellCheck={false} rows={Math.min(30, block.steps.length + 2)} value={draft} onChange={(event) => setDraft(event.target.value)} />
            <div><button className="primary" disabled={busy} onClick={() => save(index)}>Зберегти нову версію</button><button disabled={busy} onClick={() => setEditing(null)}>Скасувати</button></div>
          </div>
          : <ol className="scenario-steps">{block.steps.map((text: string, offset: number) => {
            const status = own[offset];
            const comment = text.trim().startsWith("#");
            const time: LineTime | undefined = ownTimes[offset];
            return <li key={offset} className={comment ? "comment" : status || ""} title={status ? `Останній результат: ${status}` : undefined}>
              {!comment && <i className={`dot ${status || "none"}`} />}<code>{text.replace(/^ {4}/, "") || " "}</code>
              {time?.last_ms != null && <span className={`step-time${time.last_ms >= SLOW_MS ? " slow" : ""}`} title={lineTitle(time)}>
                {formatDuration(time.last_ms)}{time.passes_last > 1 ? ` ×${time.passes_last}` : ""}</span>}
            </li>;
          })}</ol>}
      </section>;
    })}
    {scenario.history?.length > 1 && <details className="scenario-history"><summary>Історія версій ({scenario.history.length})</summary>
      <ul>{scenario.history.map((item: Row) => <li key={item.version}>v{item.version} · {new Date(item.created_at).toLocaleString("uk-UA")} · {item.source === "stand" ? "стенд" : "Aftertime"}{item.note ? ` · ${item.note}` : ""}</li>)}</ul>
    </details>}
  </div>;
}

/**
 * Scenario of a Playwright (web) test (ski_hire/DEV/e2e#12): the bridge reads the test from its spec with the catalog.
 * The spec is the source, changed in the web application's repository, so here it is read-only: the steps (``S(...)``
 * titles) with how each went in the latest report (matched by title, ``${...}`` of a loop test matches any text) and the code.
 */
function PlaywrightScenario({ script, steps, resultId }: { script: Row; steps: Row[]; resultId: string | null }) {
  const titles: string[] = script.steps || [];
  const statuses = useMemo(() => {
    let from = 0;
    return titles.map((title) => {
      const pattern = new RegExp("^" + title.split(/\$\{[^}]*\}/).map((part) => part.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join(".+?") + "$", "s");
      for (let index = from; index < steps.length; index += 1) {
        if (pattern.test(String(steps[index].name || ""))) { from = index + 1; return String(steps[index].status || ""); }
      }
      return "";
    });
  }, [titles, steps]);
  return <div className="scenario">
    <p className="muted">
      Веб-тест Playwright · файл <code>{script.file}</code>, рядок {script.line} · кроки й код - з репозиторію веб-застосунку (змінюються там, тут лише перегляд)
      {resultId ? " · статуси - з останнього результату" : " · результату ще немає"}
    </p>
    <section className="scenario-block">
      <header><b>{script.title}</b></header>
      <ol className="scenario-steps">{titles.map((title, index) =>
        <li key={index} className={statuses[index]} title={statuses[index] ? `Останній результат: ${statuses[index]}` : undefined}>
          <i className={`dot ${statuses[index] || "none"}`} /><code>{title}</code>
        </li>)}</ol>
    </section>
    <details className="scenario-code" open={!titles.length}><summary>Код тесту</summary><pre>{script.code}</pre></details>
  </div>;
}

/** Status of every scenario line from the step events: the event names its block and step, the latest event wins. */
function statusesFromEvents(blocks: Row[], steps: Row[]): (string | undefined)[] {
  const offsets: number[] = [];
  let total = 0;
  for (const block of blocks) { offsets.push(total); total += (block.steps || []).length; }
  const result: (string | undefined)[] = new Array(total).fill(undefined);
  for (const step of steps) {
    if (step.block_index == null || step.block_index < 0 || step.step_index == null) continue;
    const index = offsets[step.block_index] + step.step_index;
    if (index >= 0 && index < total) result[index] = step.status === "started" ? "running" : step.status;
  }
  return result;
}

function flatten(steps: Row[]): Row[] {
  return steps.flatMap((step) => (step.steps?.length ? flatten(step.steps) : [step]));
}

/**
 * Status of every scenario line: the report's Vanessa steps aligned to the lines by text, in order.
 *
 * The alignment is the longest common subsequence: the body of an unfulfilled «Если ... Тогда» is absent from the
 * report and a loop repeats steps, so a greedy scan would latch onto a later copy of a common step («OK») and lose
 * its place. On a tie a scenario line is skipped rather than a report step, so a step goes to its earliest line.
 */
export function matchSteps(blocks: Row[], steps: Row[]): (string | undefined)[] {
  const lines: string[] = blocks.flatMap((block) => block.steps || []);
  // the report keeps the first 300 characters of a step name (to_allure.py); comments are not steps.
  // On the VM the stand's paths are rewritten (vm-repath.ps1: D:\DEV2\ -> C:\DEV2\): the drive does not count.
  const norm = (text: string) => text.replace(/\b[A-Za-z]:\\DEV2\\/g, "DEV2\\").trim();
  const keys = lines.map((text) => { const key = text.trim().slice(0, 300).trim(); return key && !key.startsWith("#") ? norm(key) : null; });
  const names = steps.map((step) => norm(String(step.name || "")));
  const n = lines.length, m = steps.length, width = m + 1;
  const best = new Int32Array((n + 1) * width);  // best[i][j]: aligned pairs of lines[i:] and steps[j:]
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      best[i * width + j] = keys[i] !== null && keys[i] === names[j]
        ? 1 + best[(i + 1) * width + j + 1]
        : Math.max(best[(i + 1) * width + j], best[i * width + j + 1]);
    }
  }
  const result: (string | undefined)[] = new Array(n).fill(undefined);
  let i = 0, j = 0;
  while (i < n && j < m) {
    if (keys[i] !== null && keys[i] === names[j] && best[i * width + j] === 1 + best[(i + 1) * width + j + 1]) {
      result[i] = steps[j].status; i++; j++;
    } else if (best[(i + 1) * width + j] >= best[i * width + j + 1]) {
      i++;
    } else {
      j++;
    }
  }
  return result;
}
