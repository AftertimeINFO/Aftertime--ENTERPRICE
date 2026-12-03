import { Fragment, type KeyboardEvent, useCallback, useEffect, useMemo, useState } from "react";
import type { Row } from "../api";
import { daysOf, groupWeeks, localDate, periodTotals, rating, ratingByManager, type RankKey, type RankRow, type TeamOf, type TimeDay, type TimeWeek } from "./devTime";
import { hours, type PluginViewProps } from "./pluginApi";
import { PersonPicker } from "./personPicker";
import { type Manager, ManagerPicker } from "./managerPicker";
import type { ChatPerson } from "./taskCard";
import "./devstats.css";

/** «Статистика» of the devportal plugin (0.2.0, Aftertime 1.10.0): team and people, from Bitrix24 and E2E runs.
 * 0.13.0 (Aftertime 1.49.0): the time by day moved here and goes first, grouped by weeks with totals; the choice of
 * a person (the time, the person cards); the rating of the people by time and closed tasks.
 * 0.14.0 (Aftertime 1.50.0): the choice of a person is a drop-down list with a search over the employees of the
 * portal, as in Bitrix24; a person outside «ID виконавців» is counted alone (``user=`` in /time and /stats).
 * 0.15.0 (Aftertime 1.52.0): the rating by managers - managers chosen (``managers=``) bring all the people under them,
 * the rating is grouped by the immediate manager. Only the tasks the owner of the webhook may see are counted. */

// 0.20.0: the order of the types comes with the statistics (the settings «Задачі»); this one - before them
const TYPE_ORDER = ["incident", "bug", "change", "problem", "project", "other"];
const PERIODS = [7, 14, 30, 60, 90];
const WEEKDAY = ["", "пн", "вт", "ср", "чт", "пт", "сб", "нд"];
const STORE = "aftertime.devstats";
const weekLabel = (iso: string) => new Date(iso).toLocaleDateString("uk-UA", { day: "2-digit", month: "2-digit" });
const short = (iso: string) => localDate(iso).toLocaleDateString("uk-UA", { day: "2-digit", month: "2-digit" });
const full = (iso: string) => localDate(iso).toLocaleDateString("uk-UA", { day: "2-digit", month: "2-digit", year: "2-digit" });
const num = (value: number | null | undefined, suffix = "") => value === null || value === undefined ? "—" : `${value}${suffix}`;
const pct = (value: number | null | undefined) => value === null || value === undefined ? "—" : `${Math.round(value * 100)}%`;
const hh = (value: number) => hours((value || 0) * 3600);
const plural = (count: number, one: string, few: string, many: string) => {
  const tail = count % 100, last = count % 10;
  return `${count} ${tail >= 11 && tail <= 14 ? many : last === 1 ? one : last >= 2 && last <= 4 ? few : many}`;
};

type Stored = { days?: number; person?: number | ChatPerson | null; team?: number[]; names?: Record<string, string>; collapsed?: string[]; rank?: RankKey;
  managers?: Manager[]; grouped?: boolean };
const storedManagers = (value: unknown): Manager[] => Array.isArray(value)
  ? value.filter((item) => item && Number(item.id)).map((item) => ({ id: Number(item.id), name: String(item.name || ""), people: Number(item.people) || 0,
    departments: Array.isArray(item.departments) ? item.departments : [] })) : [];
const storedPerson = (value: Stored["person"]): ChatPerson | null => typeof value === "number" ? { id: value, name: "" }
  : value && typeof value === "object" && Number(value.id) ? { id: Number(value.id), name: String(value.name || ""), icon: value.icon, position: value.position } : null;
const idsOf = (raw: unknown) => String(raw ?? "").split(/[\s,;]+/).filter((part) => /^\d+$/.test(part)).map(Number);
const stored = (): Stored => { try { return JSON.parse(localStorage.getItem(STORE) || "{}") || {}; } catch { return {}; } };
const store = (value: Stored) => { try { localStorage.setItem(STORE, JSON.stringify({ ...stored(), ...value })); } catch { /* private mode */ } };

/** One request with its own busy state and problem; ``token`` > 0 asks Bitrix24 again. */
function useRequest(get: PluginViewProps["get"], path: string, token: number, onError: (message: string) => void, timeout?: number) {
  const [data, setData] = useState<Row | null>(null), [busy, setBusy] = useState(false), [problem, setProblem] = useState("");
  const [current, setCurrent] = useState(""); // 0.14.0: the path whose answer ``data`` is (the old one stays until the new)
  useEffect(() => {
    let alive = true;
    setBusy(true);
    setProblem("");
    get<Row>(`${path}${token ? "&refresh=true" : ""}`, timeout)
      .then((value) => { if (alive) { setData(value); setCurrent(path); } })
      .catch((error) => { if (!alive) return; const message = String(error.message || error); setProblem(message); onError(message); })
      .finally(() => { if (alive) setBusy(false); });
    return () => { alive = false; };
  }, [get, path, token, onError, timeout]);
  return { data, busy, problem, current };
}

function Tile({ title, value, note, tone }: { title: string; value: string; note?: string; tone?: "warn" }) {
  return <div className={`stat-tile${tone ? ` ${tone}` : ""}`}><small>{title}</small><b>{value}</b>{note && <span>{note}</span>}</div>;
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

function Problem({ title, problem, openSettings }: { title: string; problem: string; openSettings: () => void }) {
  if (!problem) return null;
  return <div className="plugin-problem" role="alert"><b>{title}</b><span>{problem}</span>{/вебхук/i.test(problem) && <button onClick={openSettings}>Налаштувати плагін</button>}</div>;
}

const activate = (action: () => void) => (event: KeyboardEvent) => {
  if (event.key === "Enter" || event.key === " ") { event.preventDefault(); action(); }
};

/** The time by day of the period, grouped by weeks (newest first) with the totals of each week. */
function TimeByWeeks({ weeks, names, everybody, today }: { weeks: TimeWeek[]; names: Record<string, string>; everybody: boolean; today: string }) {
  const [collapsed, setCollapsed] = useState<Set<string>>(() => new Set(stored().collapsed || []));
  const [open, setOpen] = useState<string | null>(null);
  const keep = (next: Set<string>) => { setCollapsed(next); store({ collapsed: [...next] }); };
  const toggle = (key: string) => { const next = new Set(collapsed); if (next.has(key)) next.delete(key); else next.add(key); keep(next); };
  const maxDay = Math.max(1, ...weeks.flatMap((week) => week.days.map((item) => item.seconds)));
  const maxWeek = Math.max(1, ...weeks.map((week) => week.seconds));
  const allCollapsed = weeks.every((week) => collapsed.has(week.key));
  const dayRow = (item: TimeDay) => {
    const expandable = item.items.length > 0, expanded = open === item.date;
    const toggleDay = () => { if (expandable) setOpen(expanded ? null : item.date); };
    return <Fragment key={item.date}>
      <tr className={`day-row${item.seconds ? "" : " empty"}${item.weekday > 5 ? " weekend" : ""}${item.date === today ? " today" : ""}${expandable ? " clickable" : ""}`}
        onClick={toggleDay} onKeyDown={activate(toggleDay)} tabIndex={expandable ? 0 : -1} aria-expanded={expandable ? expanded : undefined}>
        <td className="date-cell"><span className={`chevron small${expanded ? " open" : ""}${expandable ? "" : " hidden"}`} aria-hidden="true">›</span>
          {full(item.date)} <span className="muted">{WEEKDAY[item.weekday]}</span>{item.date === today && <span className="chip">сьогодні</span>}</td>
        <td className="num"><b>{item.seconds ? hours(item.seconds) : "0:00"}</b>{item.bulk && <span className="bulk" title="Пакетний запис: час кількох днів внесено цією датою"> ⚠</span>}</td>
        <td className="bar-cell"><i style={{ width: `${(item.seconds / maxDay) * 100}%` }} className={item.bulk ? "bulk" : ""} /></td>
        <td className="tasks-cell">{item.items.slice(0, 4).map((entry) => `${entry.task_id} (${hours(entry.seconds)})`).join(", ")}{item.items.length > 4 ? ` … ще ${item.items.length - 4}` : ""}</td>
      </tr>
      {expanded && <tr className="dev-time-items"><td colSpan={4}>
        <table><tbody>{item.items.map((entry, index) => <tr key={index}>
          <td><a href={entry.url} target="_blank" rel="noreferrer">{entry.task_id}</a></td>
          <td>{entry.title}</td>
          {everybody && <td className="muted">{names[String(entry.user_id)] || entry.user_id}</td>}
          <td className="num"><b>{hours(entry.seconds)}</b>{entry.bulk ? " ⚠" : ""}</td>
          <td className="muted">{entry.comment}</td>
        </tr>)}</tbody></table>
      </td></tr>}
    </Fragment>;
  };
  return <>
    <div className="section-actions">
      <button className="link" onClick={() => keep(allCollapsed ? new Set() : new Set(weeks.map((week) => week.key)))}>
        {allCollapsed ? "Розгорнути всі тижні" : "Згорнути всі тижні"}</button>
    </div>
    <table className="dev-table dev-time dev-weeks">
      <thead><tr><th>Дата</th><th className="num">Час</th><th className="bar-cell"><span className="sr-only">Частка</span></th><th>Задачі</th></tr></thead>
      {weeks.map((week) => {
        const shut = collapsed.has(week.key);
        return <tbody key={week.key} className={shut ? "shut" : ""}>
          <tr className="week-row" onClick={() => toggle(week.key)} onKeyDown={activate(() => toggle(week.key))} tabIndex={0} aria-expanded={!shut}>
            <th scope="rowgroup" className="date-cell"><span className={`chevron${shut ? "" : " open"}`} aria-hidden="true">›</span>
              Тиждень {week.number} <span className="muted">{short(week.start)} – {short(week.end)}</span>
              {week.current && <span className="chip accent">поточний</span>}
              {week.partial && !week.current && <span className="chip" title="Частина тижня поза вибраним періодом">неповний</span>}</th>
            <td className="num"><b>{hours(week.seconds)}</b>{week.bulk && <span className="bulk" title="У тижні є пакетні записи"> ⚠</span>}</td>
            <td className="bar-cell"><i className="week" style={{ width: `${(week.seconds / maxWeek) * 100}%` }} /></td>
            <td className="muted">{plural(week.activeDays, "день", "дні", "днів")} з часом · ∅ {hours(week.activeDays ? week.seconds / week.activeDays : 0)} на день · {plural(week.tasks, "задача", "задачі", "задач")}</td>
          </tr>
          {!shut && week.days.map(dayRow)}
        </tbody>;
      })}
    </table>
  </>;
}

/** The rating of the people of the period: hours of their time entries and their closed tasks.
 * 0.15.0: with ``teamOf`` (managers chosen) - the column «Керівник», or the groups by immediate manager with sums. */
function Rating({ people, by, onSort, person, onPerson, teamOf, names, grouped }: { people: Row[]; by: RankKey; onSort: (by: RankKey) => void;
  person: number | null; onPerson: (id: number | null) => void; teamOf?: TeamOf; names: Record<string, string>; grouped: boolean }) {
  const rows = rating(people, by);
  const groups = teamOf && grouped ? ratingByManager(people, by, teamOf, names) : null;
  const maxHours = Math.max(0.01, ...rows.map((row) => row.hours)), maxClosed = Math.max(1, ...rows.map((row) => row.closed));
  const withManager = Boolean(teamOf) && !groups;
  const head = (key: RankKey, title: string) => <th className="num" aria-sort={by === key ? "descending" : "none"}>
    <button className={`sort${by === key ? " active" : ""}`} onClick={() => onSort(key)} title={`Упорядкувати: ${title.toLowerCase()}`}>{title}{by === key ? " ↓" : ""}</button></th>;
  const managerOf = (id: number) => { const head = Number(teamOf?.[String(id)]?.manager_id) || 0; return head ? names[String(head)] || `Користувач ${head}` : "—"; };
  const line = (row: RankRow) => {
    const chosen = person === row.user_id, pick = () => onPerson(chosen ? null : row.user_id);
    return <tr key={row.user_id} className={`clickable${chosen ? " selected" : ""}`} onClick={pick} onKeyDown={activate(pick)} tabIndex={0}
      aria-selected={chosen} title={chosen ? "Показати всіх виконавців" : "Показати лише цього виконавця"}>
      <td className="num"><span className={`place p${row.place}`}>{row.place}</span></td>
      <td>{groups && <span className="indent" aria-hidden="true" />}{row.name || names[String(row.user_id)] || `Користувач ${row.user_id}`}</td>
      {withManager && <td className="muted">{managerOf(row.user_id)}</td>}
      <td className="num"><b>{hh(row.hours)}</b></td>
      <td className="bar-cell"><span className="bar-line"><i style={{ width: `${(row.hours / maxHours) * 100}%` }} /></span><small>{pct(row.share)}</small></td>
      <td className="num"><b>{row.closed}</b><span className="bar-line mini"><i className="closed" style={{ width: `${(row.closed / maxClosed) * 100}%` }} /></span></td>
      <td className="num">{row.per_task === null ? "—" : hh(row.per_task)}</td>
      <td className="num muted">{row.bulk_hours ? hh(row.bulk_hours) : "—"}</td>
    </tr>;
  };
  return <table className={`dev-table dev-rating${groups ? " grouped" : ""}`}>
    <thead><tr><th className="num">Місце</th><th>Виконавець</th>{withManager && <th>Керівник</th>}{head("hours", "Час")}<th className="bar-cell">Частка часу</th>{head("closed", "Закрито задач")}<th className="num">Год на задачу</th><th className="num">З них пакетно</th></tr></thead>
    {groups ? groups.map((group) => <tbody key={group.manager_id}>
      <tr className="manager-row">
        <th scope="rowgroup" className="num"><span className={`place p${group.place}`}>{group.place}</span></th>
        <th scope="rowgroup">Керівник: {group.name} <span className="muted">· {plural(group.rows.length, "особа", "особи", "осіб")}</span></th>
        <td className="num"><b>{hh(group.hours)}</b></td>
        <td className="bar-cell"><small>{pct(group.share)} часу всіх</small></td>
        <td className="num"><b>{group.closed}</b></td>
        <td className="num">{group.closed ? hh(group.hours / group.closed) : "—"}</td>
        <td className="num muted">{group.bulk_hours ? hh(group.bulk_hours) : "—"}</td>
      </tr>
      {group.rows.map(line)}
    </tbody>) : <tbody>{rows.map(line)}</tbody>}
  </table>;
}

export function DevStatsView({ plugin, get, onError, openSettings }: PluginViewProps) {
  const first = useMemo(stored, []);
  const [days, setDays] = useState<number>(() => PERIODS.includes(Number(first.days)) ? Number(first.days) : PERIODS.includes(Number(plugin.settings.days)) ? Number(plugin.settings.days) : 14);
  const [person, setPerson] = useState<ChatPerson | null>(() => storedPerson(first.person));
  const [rank, setRank] = useState<RankKey>(first.rank === "closed" ? "closed" : "hours");
  const [token, setToken] = useState(0);
  // 0.14.0: the people of «ID виконавців» (the setting, else the last answer for the team); a person outside them
  // is asked for alone - ``user=``
  const setting = useMemo(() => idsOf(plugin.settings.user_ids), [plugin.settings.user_ids]);
  const [lastTeam, setLastTeam] = useState<number[]>(() => Array.isArray(first.team) ? first.team.map(Number) : []);
  // 0.15.0: managers chosen - their people instead of «ID виконавців»
  const [managers, setManagers] = useState<Manager[]>(() => storedManagers(first.managers));
  const [grouped, setGrouped] = useState(first.grouped !== false);
  const managerIds = useMemo(() => managers.map((item) => item.id).sort((a, b) => a - b), [managers]);
  const byManagers = managerIds.length > 0;
  const [managersTeam, setManagersTeam] = useState<{ key: string; ids: number[] }>({ key: "", ids: [] });
  const managersKey = managerIds.join(",");
  const teamIds = byManagers ? (managersTeam.key === managersKey ? managersTeam.ids : []) : setting.length ? setting : lastTeam;
  const outside = person !== null && teamIds.length > 0 && !teamIds.includes(person.id);
  const only = outside && person ? `&user=${person.id}` : byManagers ? `&managers=${managersKey}` : "";
  const time = useRequest(get, `/time?days=${days}${only}`, token, onError);
  const stats = useRequest(get, `/stats?days=${days}${only}`, token, onError, 180_000);
  const chooseManagers = useCallback((value: Manager[]) => {
    setManagers(value);
    store({ managers: value });
    setPerson(null); // the person of another team would be asked alone
    store({ person: null });
  }, []);
  const loadManagers = useCallback(() => get<Row>("/structure").then((value) => (value.managers || []) as Manager[]), [get]);
  const keepGrouped = useCallback((value: boolean) => { setGrouped(value); store({ grouped: value }); }, []);
  useEffect(() => { // the people of the managers come with the answer
    const ids = time.data?.users;
    if (byManagers && ids && time.current.includes(`&managers=${managersKey}`)) setManagersTeam({ key: managersKey, ids: (ids as number[]).map(Number) });
  }, [time.data, time.current, byManagers, managersKey]);
  const teamOf: TeamOf | undefined = byManagers && stats.current.includes("&managers=") ? stats.data?.team_of : undefined;
  const choose = useCallback((value: ChatPerson | null) => { setPerson(value); store({ person: value }); }, []);
  const sortBy = useCallback((key: RankKey) => { setRank(key); store({ rank: key }); }, []);
  const findPeople = useCallback((query: string) => get<ChatPerson[]>(`/people?q=${encodeURIComponent(query)}`), [get]);

  const [known, setKnown] = useState<Record<string, string>>(() => (first.names && typeof first.names === "object" ? first.names : {}));
  const names = useMemo(() => {
    const found: Record<string, string> = { ...known, ...(time.data?.names || {}), ...(stats.data?.names || {}) };
    for (const row of (stats.data?.people || []) as Row[]) if (row.name) found[String(row.user_id)] = String(row.name);
    if (person?.name) found[String(person.id)] = person.name;
    return found;
  }, [known, time.data, stats.data, person]);
  useEffect(() => { // the team and its names are remembered: the list of the choice is there while one person is asked
    if (!time.data?.users || time.current.includes("&user=") || time.current.includes("&managers=")) return;
    const ids = (time.data.users as number[]).map(Number);
    setLastTeam(ids);
    const team = Object.fromEntries(ids.map((id) => [String(id), names[String(id)] || ""]).filter(([, name]) => name));
    setKnown((items) => ({ ...items, ...team }));
    store({ team: ids, names: { ...(stored().names || {}), ...team } });
  }, [time.data]); // eslint-disable-line react-hooks/exhaustive-deps
  const people: ChatPerson[] = useMemo(() => teamIds.map((id) => ({ id, name: names[String(id)] || `Користувач ${id}` }))
    .sort((a, b) => a.name.localeCompare(b.name, "uk")), [teamIds, names]);
  const shown = person ? { ...person, name: person.name || names[String(person.id)] || `Користувач ${person.id}` } : null;
  const chosen = person?.id ?? null;
  const pickId = useCallback((id: number | null) => choose(id === null ? null : { id, name: names[String(id)] || "" }), [choose, names]);
  const who = shown ? shown.name : people.length > 1 ? `усі виконавці (${people.length})` : people[0]?.name || "";

  const timeDays = useMemo(() => daysOf(time.data?.days, chosen), [time.data, chosen]);
  const today = useMemo(() => { const now = new Date(); return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`; }, []);
  const weeks = useMemo(() => groupWeeks(timeDays, today), [timeDays, today]);
  const totals = useMemo(() => periodTotals(timeDays), [timeDays]);

  const data = stats.data;
  const team: Row = data?.team || {};
  const types: Row = data?.types || {};
  const statWeeks: string[] = data?.weeks || [];
  const cards = ((data?.people || []) as Row[]).filter((row) => chosen === null || Number(row.user_id) === chosen);
  const busy = time.busy || stats.busy;

  return <div className="plugin-view dev-stats">
    <div className="plugin-toolbar stats-toolbar">
      <label>Період <select value={days} onChange={(event) => { const value = Number(event.target.value); setDays(value); store({ days: value }); }}>
        {PERIODS.map((value) => <option key={value} value={value}>{value} днів</option>)}
      </select></label>
      <div className="stats-field"><span>Керівники</span><ManagerPicker value={managers} onChange={chooseManagers} load={loadManagers} /></div>
      <div className="stats-field"><span>Особа</span><PersonPicker team={people} value={shown} onChange={choose} find={findPeople} /></div>
      {outside && <span className="chip" title={byManagers ? "Особа не підлегла вибраним керівникам: час і статистика рахуються лише для неї" : "Особи немає в «ID виконавців»: час і статистика рахуються лише для неї"}>
        {byManagers ? "не з підлеглих" : "поза переліком"}</span>}
      <button disabled={busy} onClick={() => setToken(Date.now())}>{busy ? "Оновлення…" : "Оновити з Bitrix24"}</button>
      {!byManagers && <button className="link" onClick={openSettings} title="Перелік осіб - налаштування плагіна «ID виконавців»">Змінити перелік осіб</button>}
      <span className="plugin-total" aria-live="polite">
        {time.data && <>час отримано {new Date(time.data.fetched_at).toLocaleTimeString("uk-UA", { hour: "2-digit", minute: "2-digit" })}</>}
        {data && <> · статистику пораховано {new Date(data.computed_at).toLocaleString("uk-UA", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })}</>}
      </span>
    </div>

    <section className="stats-section" aria-busy={time.busy}>
      <h3 className="stats-h">Час за днями {time.data && <span className="muted">{who} · {full(time.data.since)} – {full(time.data.until)}</span>}</h3>
      <Problem title="Час не отримано" problem={time.problem} openSettings={openSettings} />
      {!time.data && time.busy && <p className="plugin-note loading">Завантаження записів часу з Bitrix24…</p>}
      {time.data && <>
        <div className="stat-tiles compact">
          <Tile title="Разом за період" value={hours(totals.seconds)} note={plural(weeks.length, "тиждень", "тижні", "тижнів")} />
          <Tile title="Днів з часом" value={`${totals.activeDays} з ${totals.days}`} />
          <Tile title="Середнє за день з часом" value={hours(totals.average)} />
          <Tile title="Задач з часом" value={String(totals.tasks)} />
          {totals.bulkSeconds > 0 && <Tile tone="warn" title="Пакетні записи ⚠" value={hours(totals.bulkSeconds)} note="дата запису - день внесення" />}
        </div>
        {totals.seconds === 0
          ? <p className="plugin-note empty-note">За період немає записів часу{chosen !== null ? ` (${who})` : ""}.</p>
          : <TimeByWeeks weeks={weeks} names={names} everybody={chosen === null && people.length > 1} today={today} />}
        <p className="plugin-note">⚠ - пакетний запис (понад 4 год одним записом) або день понад 12 год: дата запису - день внесення, а не день роботи. Клік по дню - записи часу; по тижню - згорнути чи розгорнути.</p>
      </>}
    </section>

    <section className="stats-section" aria-busy={stats.busy}>
      <h3 className="stats-h">Рейтинг виконавців {data && <span className="muted">{full(data.since)} – {full(data.until)} · клік по рядку - вибрати особу</span>}</h3>
      <Problem title="Статистику не отримано" problem={stats.problem} openSettings={openSettings} />
      {!data && stats.busy && <p className="plugin-note loading">Статистика рахується (багато запитів до Bitrix24, до 3 хв)…</p>}
      {data && <>
        <div className="rating-controls">
          <div className="segmented" role="group" aria-label="Упорядкувати рейтинг">
            {([["hours", "За часом"], ["closed", "За закритими задачами"]] as [RankKey, string][]).map(([key, title]) =>
              <button key={key} className={rank === key ? "active" : ""} aria-pressed={rank === key} onClick={() => sortBy(key)}>{title}</button>)}
          </div>
          {teamOf && <label className="check"><input type="checkbox" checked={grouped} onChange={(event) => keepGrouped(event.target.checked)} /> Групувати за керівниками</label>}
        </div>
        <Rating people={data.people || []} by={rank} onSort={sortBy} person={chosen} onPerson={pickId} teamOf={teamOf} names={names} grouped={grouped} />
        {outside && !byManagers && <p className="plugin-note">Особа поза переліком «ID виконавців»: у рейтингу й блоці «Команда» - лише вона. Щоб порівняти з командою, додайте її ID ({person?.id}) у налаштуваннях плагіна.</p>}
        {outside && byManagers && <p className="plugin-note">Особа не підлегла вибраним керівникам: у рейтингу й блоці «Команда» - лише вона.</p>}
        {!outside && !byManagers && (data.people || []).length < 2 && <p className="plugin-note">У рейтингу одна особа: додайте ID виконавців через кому в налаштуваннях плагіна або виберіть керівників. <button className="link" onClick={openSettings}>Налаштувати</button></p>}
        {teamOf && <p className="plugin-note">Керівники: {managers.map((item) => item.name || item.id).join(", ")} - рахуються всі підлеглі в їхніх відділах і в усіх відділах нижче (структура Bitrix24). Група - безпосередній керівник особи.</p>}
        <p className="plugin-note">Рахуються лише задачі, які власник вебхука може переглянути в Bitrix24 ({data.tasks_checked ?? 0} задач): робота в закритих для нього задачах у рейтинг не потрапляє.</p>
        <p className="plugin-note">Час - записи часу за період (за датою запису); закриті - задачі, де особа відповідальна, завершені в періоді. Рейтинг не враховує невидиму роботу (рев'ю, допомога, середовище): це орієнтир для планування, а не оцінка людей.</p>
      </>}
    </section>

    {data && <>
      <h3 className="stats-h">Команда <span className="muted">{outside ? "вибрана особа" : byManagers ? `підлеглі: ${managers.map((item) => item.name || item.id).join(", ")}` : "уся команда"} ·{(data.users || []).map((id: number) => names[String(id)] || id).join(", ")} · {full(data.since)} – {full(data.until)}</span></h3>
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
          <WeekBars weeks={statWeeks} series={(Object.keys(types).length ? Object.keys(types) : TYPE_ORDER).map((key) => ({ key, title: types[key] || key, values: team.throughput?.[key] || {} }))} /></section>
        <section><h4>Прогони E2E за тижнями</h4>
          <WeekBars weeks={statWeeks} series={[{ key: "passed", title: "пройдено", values: mapOf(team.e2e_runs, "passed") }, { key: "failed", title: "збої", values: mapOf(team.e2e_runs, "failed") }, { key: "other", title: "інше", values: mapOf(team.e2e_runs, "other") }]} /></section>
        <section><h4>Нові версії DEV, протестовані E2E</h4>
          <WeekBars weeks={statWeeks} series={[{ key: "version", title: "версій", values: team.dev_versions_tested || {} }]} /></section>
        <section><h4>Час виконання за типом (медіана, дн.)</h4>
          <table className="dev-table"><tbody>{(Object.keys(types).length ? Object.keys(types) : TYPE_ORDER).map((key) => <tr key={key}><td>{types[key] || key}</td><td>{num(team.lead_days_by_type?.[key])}</td></tr>)}</tbody></table>
          <h4>Час на стадії (медіана закритих, год)</h4>
          <table className="dev-table"><tbody>{Object.entries(team.stage_hours_median || {}).map(([stage, value]) => <tr key={stage}><td>{stage}</td><td>{num(value as number)}</td></tr>)}</tbody></table>
          <h4>Відкриті зараз за стадіями</h4>
          <table className="dev-table"><tbody>{Object.entries(team.wip_by_stage || {}).map(([stage, value]) => <tr key={stage}><td>{stage}</td><td>{String(value)}</td></tr>)}</tbody></table>
        </section>
      </div>
      <h3 className="stats-h">{chosen === null ? "Виконавці" : `Виконавець: ${who}`}</h3>
      <p className="plugin-note">Для самоаналізу й планування: числа окремої людини не враховують невидиму роботу (рев'ю, допомога, середовище) і спотворюються, щойно стають ціллю (SPACE). Години пакетних записів (понад 4 год одним записом) - окремо: їхня дата не означає дня роботи.</p>
      {cards.map((row: Row) => <section className="person-card" key={row.user_id}>
        <div className="person-head"><b>{row.name || names[String(row.user_id)] || `Користувач ${row.user_id}`}</b>
          <span>{hh(row.hours)} год (пакетно {hh(row.bulk_hours)}) · закрито {row.closed} · медіана {num(row.lead_days, " дн.")} · повернень {row.returns} · відкрито {row.open} (прострочено {row.overdue_open}) · після дедлайну {row.late_closed}</span></div>
        <div className="stats-grid two">
          <WeekBars weeks={statWeeks} unit=" год" series={[{ key: "hours", title: "години", values: row.hours_by_week || {} }]} />
          <table className="dev-table"><thead><tr><th>Тип</th><th>Год</th><th>Закрито</th></tr></thead>
            <tbody>{(Object.keys(types).length ? Object.keys(types) : TYPE_ORDER).map((key) => <tr key={key}><td>{types[key] || key}</td><td>{hh(row.hours_by_type?.[key] || 0)}</td><td>{row.closed_by_type?.[key] || 0}</td></tr>)}</tbody></table>
        </div>
      </section>)}
      {!cards.length && <p className="plugin-note empty-note">Для вибраної особи статистики немає: перерахуйте кнопкою «Оновити з Bitrix24».</p>}
    </>}
  </div>;
}

function mapOf(weeks: Row | undefined, key: string): Record<string, number> {
  return Object.fromEntries(Object.entries(weeks || {}).map(([week, value]) => [week, (value as Row)[key] || 0]));
}
