import { useCallback, useEffect, useState } from "react";
import type { Row } from "../api";
import type { PluginViewProps } from "./pluginApi";

/** «Статистика» of the devportal plugin (0.2.0, Aftertime 1.10.0): team and people, from Bitrix24 and E2E runs. */

const TYPE_ORDER = ["incident", "change", "problem", "project", "other"];
const weekLabel = (iso: string) => new Date(iso).toLocaleDateString("uk-UA", { day: "2-digit", month: "2-digit" });
const num = (value: number | null | undefined, suffix = "") => value === null || value === undefined ? "—" : `${value}${suffix}`;
const pct = (value: number | null | undefined) => value === null || value === undefined ? "—" : `${Math.round(value * 100)}%`;
const hh = (value: number) => `${Math.floor(value)}:${String(Math.round((value % 1) * 60)).padStart(2, "0")}`;

function Tile({ title, value, note }: { title: string; value: string; note?: string }) {
  return <div className="stat-tile"><small>{title}</small><b>{value}</b>{note && <span>{note}</span>}</div>;
}

/** Stacked bars by week: one segment per series. */
function WeekBars({ weeks, series, unit = "" }: { weeks: string[]; series: { key: string; title: string; values: Record<string, number> }[]; unit?: string }) {
  const totals = weeks.map((week) => series.reduce((sum, item) => sum + (item.values[week] || 0), 0));
  const max = Math.max(1, ...totals);
  return <div className="week-bars">
    {weeks.map((week, index) => <div className="week-bar" key={week} title={`${weekLabel(week)}: ${series.map((item) => `${item.title} ${item.values[week] || 0}${unit}`).join(", ")}`}>
      <div className="week-stack">{series.map((item) => item.values[week] ? <i key={item.key} className={`seg seg-${item.key}`} style={{ height: `${(item.values[week] / max) * 100}%` }} /> : null)}</div>
      <b>{Math.round(totals[index] * 10) / 10}{unit}</b><small>{weekLabel(week)}</small>
    </div>)}
    <div className="week-legend">{series.map((item) => <span key={item.key}><i className={`seg seg-${item.key}`} />{item.title}</span>)}</div>
  </div>;
}

export function DevStatsView({ get, onError, openSettings }: PluginViewProps) {
  const [days, setDays] = useState(30), [data, setData] = useState<Row | null>(null), [busy, setBusy] = useState(false), [problem, setProblem] = useState("");
  const load = useCallback((refresh: boolean) => {
    setBusy(true);
    setProblem("");
    get<Row>(`/stats?days=${days}${refresh ? "&refresh=true" : ""}`, 180_000).then(setData)
      .catch((error) => { setProblem(String(error.message || error)); onError(String(error.message || error)); }).finally(() => setBusy(false));
  }, [get, days, onError]);
  useEffect(() => { load(false); }, [load]);
  const team: Row = data?.team || {};
  const types: Row = data?.types || {};
  const weeks: string[] = data?.weeks || [];
  return <div className="plugin-view dev-stats">
    <div className="plugin-toolbar">
      <label>Період <select value={days} onChange={(event) => setDays(Number(event.target.value))}>
        {[14, 30, 60, 90].map((value) => <option key={value} value={value}>{value} днів</option>)}
      </select></label>
      <button disabled={busy} onClick={() => load(true)}>{busy ? "Рахую…" : "Перерахувати з Bitrix24"}</button>
      {data && <span className="plugin-total">Пораховано {new Date(data.computed_at).toLocaleString("uk-UA")} · задач перевірено {data.tasks_checked}</span>}
    </div>
    {problem && <div className="plugin-problem"><b>Дані не отримано</b><span>{problem}</span>{/вебхук/i.test(problem) && <button onClick={openSettings}>Налаштувати плагін</button>}</div>}
    {data && <>
      <h3 className="stats-h">Команда <span className="muted">задачі виконавців {(data.users || []).join(", ")} · {data.since} – {data.until}</span></h3>
      <div className="stat-tiles">
        <Tile title="Закрито задач" value={num(team.closed)} note={`створено ${num(team.opened)} · відкрито зараз ${num(team.open_now)}`} />
        <Tile title="Час виконання (медіана)" value={num(team.lead_days, " дн.")} note="від створення до закриття" />
        <Tile title="Відновлення після інциденту" value={num(team.incident_restore_days, " дн.")} note="медіана закритих інцидентів" />
        <Tile title="Інцидентів на зміну" value={num(team.incident_per_change)} note={`${num(team.incidents_opened)} інцидентів / ${num(team.changes_closed)} змін`} />
        <Tile title="Повернення на доопрацювання" value={num(team.returns)} note={`закритих з поверненням ${pct(team.closed_with_return_share)}`} />
        <Tile title="Закрито після дедлайну" value={pct(team.late_closed_share)} />
        <Tile title="Нових версій DEV у E2E" value={num(team.dev_versions)} note="перший прогін кожної версії стенда" />
      </div>
      <div className="stats-grid">
        <section><h4>Закриті задачі за тижнями</h4>
          <WeekBars weeks={weeks} series={TYPE_ORDER.map((key) => ({ key, title: types[key] || key, values: team.throughput?.[key] || {} }))} /></section>
        <section><h4>Прогони E2E за тижнями</h4>
          <WeekBars weeks={weeks} series={[{ key: "passed", title: "пройдено", values: mapOf(team.e2e_runs, "passed") }, { key: "failed", title: "збої", values: mapOf(team.e2e_runs, "failed") }, { key: "other", title: "інше", values: mapOf(team.e2e_runs, "other") }]} /></section>
        <section><h4>Нові версії DEV, протестовані E2E</h4>
          <WeekBars weeks={weeks} series={[{ key: "version", title: "версій", values: team.dev_versions_tested || {} }]} /></section>
        <section><h4>Час виконання за типом (медіана, дн.)</h4>
          <table className="dev-table"><tbody>{TYPE_ORDER.map((key) => <tr key={key}><td>{types[key] || key}</td><td>{num(team.lead_days_by_type?.[key])}</td></tr>)}</tbody></table>
          <h4>Час на стадії (медіана закритих, год)</h4>
          <table className="dev-table"><tbody>{Object.entries(team.stage_hours_median || {}).map(([stage, value]) => <tr key={stage}><td>{stage}</td><td>{num(value as number)}</td></tr>)}</tbody></table>
          <h4>Відкриті зараз за стадіями</h4>
          <table className="dev-table"><tbody>{Object.entries(team.wip_by_stage || {}).map(([stage, value]) => <tr key={stage}><td>{stage}</td><td>{String(value)}</td></tr>)}</tbody></table>
        </section>
      </div>
      <h3 className="stats-h">Виконавці</h3>
      <p className="plugin-note">Для самоаналізу й планування, не для порівняння людей: числа окремої людини не враховують невидиму роботу (рев'ю, допомога, середовище) і спотворюються, щойно стають ціллю (SPACE). Години пакетних записів (понад 4 год одним записом) - окремо: їхня дата не означає дня роботи.</p>
      {(data.people || []).map((person: Row) => <section className="person-card" key={person.user_id}>
        <div className="person-head"><b>{person.name || `Користувач ${person.user_id}`}</b>
          <span>{hh(person.hours)} год (пакетно {hh(person.bulk_hours)}) · закрито {person.closed} · медіана {num(person.lead_days, " дн.")} · повернень {person.returns} · відкрито {person.open} (прострочено {person.overdue_open}) · після дедлайну {person.late_closed}</span></div>
        <div className="stats-grid two">
          <WeekBars weeks={weeks} unit=" год" series={[{ key: "hours", title: "години", values: person.hours_by_week || {} }]} />
          <table className="dev-table"><thead><tr><th>Тип</th><th>Год</th><th>Закрито</th></tr></thead>
            <tbody>{TYPE_ORDER.map((key) => <tr key={key}><td>{types[key] || key}</td><td>{hh(person.hours_by_type?.[key] || 0)}</td><td>{person.closed_by_type?.[key] || 0}</td></tr>)}</tbody></table>
        </div>
      </section>)}
    </>}
  </div>;
}

function mapOf(weeks: Row | undefined, key: string): Record<string, number> {
  return Object.fromEntries(Object.entries(weeks || {}).map(([week, value]) => [week, (value as Row)[key] || 0]));
}
