import { Fragment, useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { api, type Row } from "./api";
import { formatDuration } from "./reports";
import { LaunchPanel } from "./LaunchPanel";
import { TestDetail } from "./ReportsView";
import { ScenarioView } from "./ScenarioView";
import { AgentsPanel } from "./AgentsPanel";
import { isActive, runStatusLabel, standLabel } from "./e2eRun";
import {
  STATUS_VIEW, VERSION_KIND_LABEL, filterTests, levelAfterClick, versionSlots, matchesVersionKind, nextSort, versionOptionLabel, percent, relativeTime, routeHash, sortTests, suitesOf,
  type SortState, type TestFilters, type TestSort, type VersionKind, type VersionLevel, type VersionPick,
} from "./testsCatalog";
import { EmptyState, StatusBadge, Trend } from "./ui";
import { TestCells, TestGroupPicker, TestTree } from "./TestTree";
import { flattenTree, levelOf } from "./testGroups";

type Props = {
  selectedId: string | null;
  tab: string | null;
  onSelect: (id: string | null) => void;
  onTab: (tab: string) => void;
  onOpenProcess: (binding: string, replayRunId?: string) => void;
  onOpenLaunch: (launchId: string) => void;
  onError: (message: string) => void;
  /** A click on a test opens it in a tab of its own (env_ai_dev#8) instead of the card under the list. */
  onOpenTest?: (id: string, title: string) => void;
  /** Only the card of ``selectedId``: the page of a test tab. */
  single?: boolean;
  onCloseSingle?: () => void;
};

const SORTS: [TestSort, string][] = [["attention", "Спершу проблемні"], ["name", "За назвою"], ["recent", "Нещодавні"],
  ["passed", "Нещодавно успішні"], ["duration", "Найдовші"], ["trend", "Більше збоїв за останні 10"], ["stability", "Найменш стабільні"], ["tree", "Власний порядок (дерево)"]];
const SORT_STORE = "aftertime.tests-sort";
// env_ai_dev#36: tree or flat list, and the groups the viewer folded
const VIEW_STORE = "aftertime.tests-view";
const CLOSED_STORE = "aftertime.tests-closed-groups";

function loadStored<T>(key: string, fallback: T, check: (value: unknown) => boolean): T {
  try {
    const stored = JSON.parse(window.localStorage.getItem(key) || "null");
    if (check(stored)) return stored as T;
  } catch { /* no storage: the default */ }
  return fallback;
}

function store(key: string, value: unknown) {
  try { window.localStorage.setItem(key, JSON.stringify(value)); } catch { /* not kept: fine */ }
}

/** A test the stand can run: it is in the stand catalog (a test made by hand only after the stand gets it). */
const runnable = (test: Row | undefined | null) => !!test && !!test.active && !(test.manual && !(test.suites || []).length);

function loadSort(): SortState {
  try {
    const stored = JSON.parse(window.localStorage.getItem(SORT_STORE) || "null");
    if (stored && SORTS.some(([value]) => value === stored.sort)) return { sort: stored.sort, reversed: !!stored.reversed };
  } catch { /* no storage: the default order */ }
  return { sort: "attention", reversed: false };
}

/** A column header that sorts the table by its data; a second click turns the order around (env_ai_dev#24). */
function SortHeader({ label, sort, state, onSort }: { label: string; sort: TestSort; state: SortState; onSort: (sort: TestSort) => void }) {
  const on = state.sort === sort;
  return <span role="columnheader" aria-sort={on ? (state.reversed ? "descending" : "ascending") : "none"}>
    <button className={`sort-head ${on ? "on" : ""}`} title={on ? "Змінити напрям сортування" : `Сортувати: ${label.toLowerCase()}`} onClick={() => onSort(sort)}>
      {label}<i aria-hidden="true">{on ? (state.reversed ? "▲" : "▼") : "↕"}</i>
    </button>
  </span>;
}

const LEVEL_STORE = "aftertime.tests-version-level";

function loadVersionLevel(): VersionLevel {
  try {
    const stored = Number(window.localStorage.getItem(LEVEL_STORE));
    if (stored === 2 || stored === 3 || stored === 4) return stored;
  } catch { /* no storage: the default */ }
  return 3;
}

const GROUP_TITLE: Record<VersionPick["group"], string> = { chosen: "Вибрана версія", latest: "Остання протестована" };

/**
 * One version in the header (env_ai_dev#29): the version and four blocks. Every block is a toggle filter of the
 * table (aria-pressed); the pressed one is blue. Only one block of all groups filters at a time.
 */
/**
 * The version as four equal slots (env_ai_dev#29). The last two are buttons: a number turns into * - builds from
 * that part on are summed up together - and * brings the number back. Major and minor stay fixed.
 */
function VersionCode({ version, onLevel }: { version: string; onLevel: (level: VersionLevel) => void }) {
  const slots = versionSlots(version);
  return <span className="tv-code" role="group" aria-label={`Версія ${version}; частини 3 і 4 перемикають групування`}>
    {slots.map((part, slot) => <Fragment key={slot}>
      {slot > 0 && <span className="tv-dot" aria-hidden="true">.</span>}
      {slot < 2
        ? <span className="tv-seg fixed">{part}</span>
        : <button type="button" className={`tv-seg ${part === "*" ? "star" : ""}`}
          title={part === "*" ? "Показати цю частину версії окремо" : "Об'єднати збірки з цієї частини версії (*)"}
          aria-label={part === "*" ? `Частина ${slot + 1}: усі; показати окремо` : `Частина ${slot + 1}: ${part}; об'єднати`}
          onClick={() => onLevel(levelAfterClick(slot, part))}>{part}</button>}
    </Fragment>)}
  </span>;
}

function VersionGroup({ group, summary, title, note, picker, pick, onPick, onLevel }: {
  group: VersionPick["group"]; summary: Row; title?: string; note?: string; picker?: ReactNode;
  pick: VersionPick | null; onPick: (pick: VersionPick | null) => void; onLevel: (level: VersionLevel) => void;
}) {
  const executed = Number(summary.executed) || 0;
  const tests = Number(summary.tests) || 0;
  const share = (value: number, of: number) => (of ? `${Math.round((value * 100) / of)}%` : "—");
  const block = (kind: VersionKind, value: string | number, note: string, hint: string, extra?: ReactNode) => {
    const on = pick?.group === group && pick.kind === kind;
    return <button type="button" className={`tv-cell ${kind} ${on ? "on" : ""}`} aria-pressed={on}
      title={`${hint}. ${on ? "Зняти фільтр" : "Показати в таблиці лише ці тести"}`}
      onClick={() => onPick(on ? null : { group, kind })}>
      <span className="tv-label">{VERSION_KIND_LABEL[kind]}</span>
      <strong>{value}</strong>
      <small>{note}</small>
      {extra}
    </button>;
  };
  return <section className={`tv-group ${group}`} aria-label={`${title || GROUP_TITLE[group]}: версія ${summary.version}`}>
    <div className="tv-head">
      <span className="tv-label">{title || GROUP_TITLE[group]}</span>
      <span className="tv-version-line"><VersionCode version={summary.version} onLevel={onLevel} />{picker}</span>
      <small>{note || `${relativeTime(summary.at)} · запусків: ${summary.launches}`}</small>
      {(summary.members || []).length > 1 && <small className="tv-members" title={`Збірки в групі: ${summary.members.join(", ")}`}>
        збірки: {summary.members.join(", ")}</small>}
    </div>
    {block("executed", `${summary.percent}%`, `${executed} з ${tests} тестів`, "Активні тести, що мають результат на цій версії",
      <span className="tv-bar" aria-hidden="true"><i style={{ width: `${Math.min(100, Number(summary.percent) || 0)}%` }} /></span>)}
    {block("passed", summary.passed, `${share(Number(summary.passed) || 0, executed)} виконаних`, "Останній результат на цій версії - пройдено")}
    {block("failed", summary.failed, `${share(Number(summary.failed) || 0, executed)} виконаних${summary.other ? ` · інші: ${summary.other}` : ""}`,
      "Останній результат на цій версії - збій")}
    {block("missing", summary.missing ?? tests - executed, `${share(Number(summary.missing ?? tests - executed) || 0, tests)} набору`,
      "Активні тести без жодного результату на цій версії")}
  </section>;
}

/**
 * Left: a version picked in the list, the best one (most passed tests) by default; right: the last tested one
 * (env_ai_dev#29). Every line of the list carries the result of its version in short.
 */
function VersionSummary({ summary, chosen, onChoose, pick, onPick, level, onLevel }: {
  summary: Row | null; chosen: Row | null; onChoose: (version: string | null) => void;
  pick: VersionPick | null; onPick: (pick: VersionPick | null) => void;
  level: VersionLevel; onLevel: (level: VersionLevel) => void;
}) {
  if (!summary) return null;
  if (!summary.version) return <div className="tests-version muted">Протестованої версії ще немає</div>;
  const versions: Row[] = summary.versions || [];
  const best: Row | null = summary.best?.version ? summary.best : null;
  const left = chosen || best;
  // the parts of the version switch grouping, so the list opens from its own ▾ next to them; the native select
  // (keyboard, screen readers) lies over the ▾, transparent
  const picker = versions.length > 1 && left ? <span className="tv-picker" title="Вибрати іншу версію">
    <i aria-hidden="true">▾</i>
    <select aria-label="Версія для порівняння" value={left.version}
      onChange={(event) => onChoose(event.target.value === best?.version ? null : event.target.value)}>
      {versions.map((item) => <option key={item.version} value={item.version}>
        {versionOptionLabel(item, { best: item.version === best?.version, latest: item.version === summary.version })}
      </option>)}
    </select>
  </span> : undefined;
  const isBest = left?.version === best?.version;
  return <div className="tests-version" data-level={level}>
    {left && <VersionGroup group="chosen" summary={left} picker={picker} pick={pick} onPick={onPick} onLevel={onLevel}
      title={isBest ? "Найбільше успішних" : "Вибрана версія"}
      note={left.version === summary.version ? `збігається з останньою · ${relativeTime(left.at)}` : undefined} />}
    <VersionGroup group="latest" summary={summary} pick={pick} onPick={onPick} onLevel={onLevel} />
  </div>;
}

/** The whole end-to-end test suite: browse, filter, look into a test, run what is needed. */
export function TestsView({ selectedId, tab, onSelect, onTab, onOpenProcess, onOpenLaunch, onError, onOpenTest, single, onCloseSingle }: Props) {
  const [tests, setTests] = useState<Row[] | null>(null);
  const [retired, setRetired] = useState(false);
  const [filters, setFilters] = useState<TestFilters>({ query: "", suite: "", statuses: [], flakyOnly: false });
  const [order, setOrder] = useState<SortState>(loadSort);
  useEffect(() => { try { window.localStorage.setItem(SORT_STORE, JSON.stringify(order)); } catch { /* not kept: fine */ } }, [order]);
  const sortBy = (sort: TestSort) => setOrder((current) => nextSort(current, sort));
  const [chosen, setChosen] = useState<string[]>([]);
  const [stand, setStand] = useState<{ online: boolean; busy: boolean }>({ online: false, busy: false });
  const [notice, setNotice] = useState("");
  const [version, setVersion] = useState<Row | null>(null);
  // env_ai_dev#29: a block of a version group filters the table; Esc takes the filter off
  const [versionPick, setVersionPick] = useState<VersionPick | null>(null);
  // the version of the left group; null - the best one
  const [chosenVersion, setChosenVersion] = useState<string | null>(null);
  // how versions are grouped (1.75.0.* by default), kept for the viewer; another level resets the choice and the filter
  const [versionLevel, setVersionLevel] = useState<VersionLevel>(loadVersionLevel);
  const changeLevel = (level: VersionLevel) => {
    setVersionLevel(level);
    setChosenVersion(null);
    setVersionPick(null);
    try { window.localStorage.setItem(LEVEL_STORE, String(level)); } catch { /* not kept: fine */ }
  };
  const chosenSummary: Row | null = chosenVersion ? (version?.versions || []).find((item: Row) => item.version === chosenVersion) || null : null;
  useEffect(() => {
    if (!versionPick) return;
    const off = (event: globalThis.KeyboardEvent) => { if (event.key === "Escape") setVersionPick(null); };
    window.addEventListener("keydown", off);
    return () => window.removeEventListener("keydown", off);
  }, [versionPick]);
  const list = useRef<HTMLDivElement | null>(null);
  // env_ai_dev#36: with tabs of tests the list never shows a side card; a test from the address opens its tab
  const sideCard = !onOpenTest && !!selectedId;
  useEffect(() => {
    if (single || !onOpenTest || !selectedId) return;
    onOpenTest(selectedId, "");
    onSelect(null);
  }, [single, onOpenTest, selectedId, onSelect]);
  const [groups, setGroups] = useState<Row[]>([]);
  const [mode, setMode] = useState<"tree" | "list">(() => loadStored(VIEW_STORE, "tree", (value) => value === "tree" || value === "list"));
  useEffect(() => store(VIEW_STORE, mode), [mode]);
  const [closed, setClosed] = useState<Set<string>>(() => new Set(loadStored<string[]>(CLOSED_STORE, [], Array.isArray)));
  const toggleGroup = (id: string) => setClosed((current) => {
    const next = new Set(current);
    if (next.has(id)) next.delete(id); else next.add(id);
    store(CLOSED_STORE, [...next]);
    return next;
  });
  // env_ai_dev#39: one click folds every group of the level when any of them is open, otherwise unfolds them all
  const toggleLevel = (id: string) => setClosed((current) => {
    const level = levelOf(groups, id);
    const next = new Set(current);
    if (level.some((groupId) => !current.has(groupId))) level.forEach((groupId) => next.add(groupId));
    else level.forEach((groupId) => next.delete(groupId));
    store(CLOSED_STORE, [...next]);
    return next;
  });
  const [creating, setCreating] = useState<{ kind: "group" | "test"; parent: string | null } | null>(null);

  const load = useCallback(async () => {
    try {
      const [items, center, runs, tree] = await Promise.all([api.tests(retired), api.centerState(), api.centerRuns(), api.testGroups()]);
      setTests(items);
      setGroups(tree);
      setStand({ online: !!center.online, busy: runs.some(isActive) });
    } catch (error) {
      onError(String(error));
    }
    // env_ai_dev#29: a missing summary must not break the list
    api.resultsVersion(versionLevel).then(setVersion, () => setVersion(null));
  }, [retired, onError, versionLevel]);
  useEffect(() => {
    load();
    const timer = window.setInterval(load, 30_000);
    return () => window.clearInterval(timer);
  }, [load]);

  const pickedGroup: Row | null = versionPick ? (versionPick.group === "chosen" ? chosenSummary || version?.best : version) || null : null;
  const visible = useMemo(() => {
    const shown = filterTests(tests || [], filters);
    const picked = pickedGroup && versionPick
      ? shown.filter((test) => matchesVersionKind(test, pickedGroup.statuses || {}, versionPick.kind)) : shown;
    return sortTests(picked, order.sort, order.reversed);
  }, [tests, filters, order, pickedGroup, versionPick]);
  const counts = useMemo(() => {
    const result: Record<string, number> = {};
    for (const test of tests || []) result[test.status] = (result[test.status] || 0) + 1;
    return result;
  }, [tests]);
  const suites = useMemo(() => suitesOf(tests || []), [tests]);
  const filtered = !!(filters.query.trim() || filters.suite || filters.statuses.length || filters.flakyOnly || versionPick);
  const treeRows = useMemo(() => flattenTree(groups, tests || [], visible, closed, filtered), [groups, tests, visible, closed, filtered]);
  // the order of the rows on screen: arrows walk it
  const onScreen = useMemo(() => mode === "tree" ? treeRows.flatMap((row) => row.kind === "test" ? [row.test] : []) : visible, [mode, treeRows, visible]);
  const byId = useMemo(() => new Map((tests || []).map((test) => [test.id, test])), [tests]);
  const toRun = chosen.filter((id) => runnable(byId.get(id)));

  const run = async (cases: string[], title: string) => {
    try {
      await api.startCenterRun({ cases: cases.filter((id) => runnable(byId.get(id))), title });
      setNotice(`«${title}» поставлено в чергу стенда`);
      setChosen([]);
      onTab("launch");
    } catch (error) {
      onError(String(error));
    }
  };
  const runBlocked = !stand.online ? "Міст до стенда не на зв'язку" : stand.busy ? "На стенді вже йде запуск з Aftertime" : "";

  const moveSelection = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
    event.preventDefault();
    const index = onScreen.findIndex((test) => test.id === selectedId);
    const next = onScreen[Math.max(0, Math.min(onScreen.length - 1, index + (event.key === "ArrowDown" ? 1 : -1)))];
    if (next) {
      onSelect(next.id);
      list.current?.querySelector<HTMLElement>(`[data-test="${CSS.escape(next.id)}"]`)?.scrollIntoView({ block: "nearest" });
    }
  };
  const toggleStatus = (status: string) => setFilters((current) => ({
    ...current, statuses: current.statuses.includes(status) ? current.statuses.filter((item) => item !== status) : [...current.statuses, status],
  }));
  const allChosen = visible.length > 0 && visible.every((test) => chosen.includes(test.id));

  if (single && selectedId) return <div className="ux tests-view single">
    {notice && <div className="ux-notice" role="status">{notice}<button className="link" onClick={() => setNotice("")}>закрити</button></div>}
    {runBlocked && <p className="muted">{runBlocked}</p>}
    <TestCard id={selectedId} runBlocked={runBlocked} onClose={() => onCloseSingle?.()} onRun={async (cases, title) => {
      try { await api.startCenterRun({ cases, title }); setNotice(`«${title}» поставлено в чергу стенда`); load(); } catch (error) { onError(String(error)); }
    }} onOpenProcess={onOpenProcess} onError={onError} onChanged={load} />
  </div>;

  return <div className="ux tests-view">
    <header className="ux-header">
      <div>
        <h2>Тести</h2>
        <p>{tests ? `${tests.length} тестів у наборі · ${suites.length} наборів` : "Завантаження…"}{runBlocked ? ` · ${runBlocked}` : ""}</p>
      </div>
      <VersionSummary summary={version} chosen={chosenSummary} onChoose={setChosenVersion} pick={versionPick} onPick={setVersionPick}
        level={versionLevel} onLevel={changeLevel} />
      <nav className="ux-tabs" role="tablist">
        <button role="tab" aria-selected={tab !== "launch" && tab !== "agents"} className={tab !== "launch" && tab !== "agents" ? "active" : ""} onClick={() => onTab("list")}>Перелік</button>
        <button role="tab" aria-selected={tab === "launch"} className={tab === "launch" ? "active" : ""} onClick={() => onTab("launch")}>Запуск і черга</button>
        <button role="tab" aria-selected={tab === "agents"} className={tab === "agents" ? "active" : ""} onClick={() => onTab("agents")}>Агенти</button>
      </nav>
    </header>
    {notice &&<div className="ux-notice" role="status">{notice}<button className="link" onClick={() => setNotice("")}>закрити</button></div>}

    {tab === "agents" ? <AgentsPanel onError={onError} /> : tab === "launch" ? <LaunchPanel onError={onError} onOpenLaunch={onOpenLaunch} onReplayProcess={(binding, runId) => onOpenProcess(binding, runId)} /> : <>
      <div className={`tests-body ${sideCard ? "with-detail" : ""}`}>
        <div className="tests-main">
          <div className="ux-toolbar">
            <input type="search" aria-label="Пошук тестів" placeholder="Пошук: назва, ідентифікатор, текст помилки" value={filters.query}
              onChange={(event) => setFilters({ ...filters, query: event.target.value })} />
            <select aria-label="Набір" value={filters.suite} onChange={(event) => setFilters({ ...filters, suite: event.target.value })}>
              <option value="">Усі набори</option>
              {suites.map((suite) => <option key={suite.id} value={suite.id}>{suite.id} — {suite.title}</option>)}
            </select>
            <select aria-label="Сортування" value={order.sort} onChange={(event) => setOrder({ sort: event.target.value as TestSort, reversed: false })}>
              {SORTS.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>
            <div className="ux-chips" role="group" aria-label="Статус">
              {Object.keys(STATUS_VIEW).filter((status) => counts[status]).map((status) =>
                <button key={status} aria-pressed={filters.statuses.includes(status)} className={`chip ${status} ${filters.statuses.includes(status) ? "on" : ""}`} onClick={() => toggleStatus(status)}>
                  {STATUS_VIEW[status].icon} {STATUS_VIEW[status].label} <b>{counts[status]}</b>
                </button>)}
              <button aria-pressed={filters.flakyOnly} className={`chip flaky ${filters.flakyOnly ? "on" : ""}`} onClick={() => setFilters({ ...filters, flakyOnly: !filters.flakyOnly })}>
                ≈ Нестабільні <b>{(tests || []).filter((test) => test.flaky).length}</b>
              </button>
            </div>
            {versionPick && pickedGroup && <button className="chip version-pick on" aria-label="Зняти фільтр за версією"
              title="Зняти фільтр (Esc)" onClick={() => setVersionPick(null)}>
              {pickedGroup.version} · {VERSION_KIND_LABEL[versionPick.kind]} <b>{visible.length}</b> ✕
            </button>}
            <label className="ux-check"><input type="checkbox" checked={retired} onChange={(event) => setRetired(event.target.checked)} /> вилучені з набору</label>
            <span className="ux-spacer" />
            <span className="ux-seg" role="group" aria-label="Вигляд переліку">
              <button aria-pressed={mode === "tree"} className={mode === "tree" ? "on" : ""} onClick={() => setMode("tree")} title="Тести в групах">🗂 Деревом</button>
              <button aria-pressed={mode === "list"} className={mode === "list" ? "on" : ""} onClick={() => setMode("list")} title="Усі тести одним списком">☰ Списком</button>
            </span>
            <button onClick={() => { setMode("tree"); setCreating({ kind: "group", parent: null }); }} title="Нова група на верхньому рівні">+ Група</button>
            <button onClick={() => { setMode("tree"); setCreating({ kind: "test", parent: null }); }} title="Новий тест (без групи); сценарій пишеться в його картці">+ Тест</button>
            <button className="primary" disabled={!toRun.length || !!runBlocked}
              title={runBlocked || (toRun.length < chosen.length ? "Тести, створені вручну, стенд запустить, коли вони з'являться в його каталозі" : undefined)}
              onClick={() => run(toRun, `${toRun.length} тест(ів) з Aftertime`)}>▶ Запустити вибрані ({toRun.length})</button>
          </div>

        <div className="tests-table" ref={list} tabIndex={0} onKeyDown={moveSelection} aria-label="Перелік тестів; стрілки вгору й вниз перемикають тест">
          <div className="tests-row head" role="row">
            <span className="row-lead"><i className="row-kind" aria-hidden="true" /><input type="checkbox" aria-label="Вибрати всі показані" checked={allChosen}
              onChange={() => setChosen(allChosen ? [] : visible.map((test) => test.id))} /></span>
            <SortHeader label="Статус" sort="attention" state={order} onSort={sortBy} />
            <SortHeader label="Тест" sort="name" state={order} onSort={sortBy} />
            <SortHeader label="Останній успішний" sort="passed" state={order} onSort={sortBy} />
            <SortHeader label="Останній запуск" sort="recent" state={order} onSort={sortBy} />
            <SortHeader label="Останні 10" sort="trend" state={order} onSort={sortBy} />
            <SortHeader label="Стабільність" sort="stability" state={order} onSort={sortBy} />
          </div>
          {tests === null ? <EmptyState title="Завантаження тестів…" />
            : mode === "tree" ? <>
              {filtered && !visible.length && <EmptyState title="Немає тестів за цими умовами">Змініть пошук або фільтри.</EmptyState>}
              <TestTree groups={groups} rows={treeRows} selectedId={selectedId} chosen={chosen} setChosen={setChosen}
                ordered={order.sort === "tree" && !order.reversed} creating={creating} onCreating={setCreating} onToggle={toggleGroup} onToggleLevel={toggleLevel}
                onOpen={(test) => onOpenTest ? onOpenTest(test.id, test.title) : onSelect(test.id === selectedId ? null : test.id)}
                onChanged={load} onError={onError} />
            </>
            : !visible.length ? <EmptyState title="Немає тестів за цими умовами">Змініть пошук або фільтри.</EmptyState>
            : visible.map((test) => <div key={test.id} data-test={test.id} role="row"
              className={`tests-row ${test.id === selectedId ? "selected" : ""} ${test.active ? "" : "retired"}`}
              onClick={() => onOpenTest ? onOpenTest(test.id, test.title) : onSelect(test.id === selectedId ? null : test.id)}>
              <TestCells test={test} chosen={chosen.includes(test.id)}
                onChoose={() => setChosen((current) => current.includes(test.id) ? current.filter((id) => id !== test.id) : [...current, test.id])} />
            </div>)}
        </div>
        </div>
        {sideCard && selectedId && <TestCard id={selectedId} runBlocked={runBlocked} onClose={() => onSelect(null)} onRun={run}
          onOpenProcess={onOpenProcess} onError={onError} onChanged={load} />}
      </div>
    </>}
  </div>;
}

function TestCard({ id, runBlocked, onClose, onRun, onOpenProcess, onError, onChanged }: {
  id: string; runBlocked: string; onClose: () => void; onRun: (cases: string[], title: string) => void;
  onOpenProcess: (binding: string, replayRunId?: string) => void; onError: (message: string) => void;
  onChanged?: () => void;
}) {
  const [test, setTest] = useState<Row | null>(null);
  // env_ai_dev#36: a test that is gone (removed, a stale link) - the card says so instead of loading for ever
  const [failed, setFailed] = useState<string | null>(null);
  // env_ai_dev#32: deleting a test asks for confirmation (and an optional reason) in the card itself
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleteReason, setDeleteReason] = useState("");
  const [busy, setBusy] = useState(false);
  const reload = useCallback(() => api.test(id).then(setTest).catch((error) => onError(String(error))), [id, onError]);
  const remove = async () => {
    setBusy(true);
    try { await api.deleteLabTest(id, deleteReason); setConfirmDelete(false); setDeleteReason(""); await reload(); onChanged?.(); }
    catch (error) { onError(String(error)); } finally { setBusy(false); }
  };
  const restore = async () => {
    setBusy(true);
    try { await api.restoreLabTest(id); await reload(); onChanged?.(); }
    catch (error) { onError(String(error)); } finally { setBusy(false); }
  };
  // env_ai_dev#28: the scenario (Vanessa steps kept in Aftertime) is what the card opens with
  const [view, setView] = useState<"scenario" | "result" | "history" | "runs">("scenario");
  const [resultId, setResultId] = useState<string | null>(null);
  useEffect(() => {
    setTest(null);
    setFailed(null);
    setView("scenario");
    // env_ai_dev#25: a live result (test ended, report of its suite run not imported yet) has no report steps
    api.test(id).then((item) => { setTest(item); setResultId((item.history || []).find((entry: Row) => !entry.live)?.id || null); }).catch((error) => setFailed(String(error)));
  }, [id, onError]);

  if (failed) return <aside className="test-card" aria-label="Тест не відкрито">
    <header><span className="test-card-warn" aria-hidden="true">⚠</span><div><h3>{/404|не знайдено/i.test(failed) ? "Тест не знайдено" : "Тест не відкрився"}</h3><small>{id}</small></div>
      <button className="icon" aria-label="Закрити картку тесту" onClick={onClose}>✕</button></header>
    <EmptyState title={/404|не знайдено/i.test(failed) ? "Такого тесту в Aftertime немає" : "Сервер не віддав тест"}>
      {/404|не знайдено/i.test(failed) ? "Його видалено або посилання застаріло. " : `${failed}. `}
      <button className="link" onClick={onClose}>Закрити картку</button>
    </EmptyState>
  </aside>;
  if (!test) return <aside className="test-card"><EmptyState title="Завантаження…" /></aside>;
  return <aside className="test-card" aria-label={`Тест ${test.title}`}>
    <header>
      <StatusBadge status={test.status} />
      <div>
        <h3>{test.title}</h3>
        <small>{test.id} · {(test.suites || []).map((suite: Row) => `${suite.id} — ${suite.title}`).join("; ")}</small>
      </div>
      <button className="icon" aria-label="Закрити картку тесту" onClick={onClose}>✕</button>
    </header>
    <div className="test-card-actions">
      <button className="primary" disabled={!!runBlocked || !runnable(test)}
        title={runBlocked || (!test.active ? "Тест вилучено з набору" : !runnable(test) ? "Тест створено в Aftertime: стенд запустить його, коли він з'явиться в каталозі стенда" : undefined)}
        onClick={() => onRun([test.id], test.title)}>▶ Запустити тест</button>
      {test.binding && <button onClick={() => onOpenProcess(test.binding)}>Відкрити процес BPMN</button>}
      <button title="Кроки, які стенд виконує перед цим тестом" onClick={() => { window.location.hash = routeHash("prep", test.id); }}>Підготовка перед тестом</button>
      {test.deleted_at
        ? <button disabled={busy} onClick={restore} title="Повернути тест у набір">↺ Відновити тест</button>
        : <button className="danger-action" disabled={busy || confirmDelete} onClick={() => setConfirmDelete(true)}
          title="Прибрати тест з набору: стенд його не запускає, у підсумках він не рахується; історія результатів лишається">🗑 Видалити тест</button>}
      <TestGroupPicker test={test} onError={onError} onChanged={() => { reload(); onChanged?.(); }} />
    </div>
    {test.deleted_at && <p className="test-deleted" role="status">Тест видалено {new Date(test.deleted_at).toLocaleString("uk-UA")}
      {test.deleted_reason ? ` — ${test.deleted_reason}` : ""}. Стенд його не запускає, у підсумках він не рахується; історію збережено.</p>}
    {confirmDelete && !test.deleted_at && <div className="test-delete-confirm" role="dialog" aria-label="Підтвердження видалення тесту">
      <p>Видалити тест <b>{test.title}</b> з набору? Стенд перестане його запускати, підсумки рахуватимуться без нього.
        Історія результатів і сценарій лишаться; тест можна відновити.</p>
      <input value={deleteReason} onChange={(event) => setDeleteReason(event.target.value)} placeholder="Причина (необов'язково)" maxLength={500} />
      <div className="test-card-actions">
        <button className="danger-action" disabled={busy} onClick={remove}>Так, видалити</button>
        <button disabled={busy} onClick={() => { setConfirmDelete(false); setDeleteReason(""); }}>Скасувати</button>
      </div>
    </div>}
    <dl className="test-facts">
      <div><dt>Останній запуск</dt><dd>{relativeTime(test.last?.start)}</dd></div>
      <div><dt>Тривалість</dt><dd>{test.last ? formatDuration(test.last.duration_ms) : "—"}</dd></div>
      <div><dt>Стабільність</dt><dd>{percent(test.pass_rate)} з {test.runs} {test.flaky ? "· нестабільний" : ""}</dd></div>
      <div><dt>Останні 10</dt><dd><Trend statuses={test.trend} /></dd></div>
    </dl>
    {test.last?.message && test.status !== "passed" && <pre className="test-failure">{test.last.message}</pre>}
    <nav className="ux-tabs small" role="tablist">
      <button role="tab" aria-selected={view === "scenario"} className={view === "scenario" ? "active" : ""} onClick={() => setView("scenario")}>Сценарій</button>
      <button role="tab" aria-selected={view === "result"} className={view === "result" ? "active" : ""} onClick={() => setView("result")}>Кроки результату</button>
      <button role="tab" aria-selected={view === "history"} className={view === "history" ? "active" : ""} onClick={() => setView("history")}>Історія ({test.history.length})</button>
      <button role="tab" aria-selected={view === "runs"} className={view === "runs" ? "active" : ""} onClick={() => setView("runs")}>Прогони з Aftertime ({test.aftertime_runs?.length || 0})</button>
    </nav>
    {view === "scenario" && <ScenarioView testId={test.id} resultId={resultId} runId={(test.aftertime_runs || []).find((run: Row) => run.kind === "binding")?.id || null} script={test.script} onError={onError} />}
    {view === "result" && (resultId ? <TestDetail id={resultId} onSelect={setResultId} onOpenProcess={(binding) => onOpenProcess(binding)} onError={onError} onArchived={() => {}} />
      : <EmptyState title="Тест ще не запускався">Запустіть його, щоб побачити кроки й вкладення.</EmptyState>)}
    {view === "history" && (test.history.length ? <table className="ux-table">
      <thead><tr><th>Коли</th><th>Статус</th><th>Тривалість</th><th>Запуск</th><th>Повідомлення</th></tr></thead>
      <tbody>{test.history.map((item: Row) => <tr key={item.id} className={item.id === resultId ? "selected" : ""} onClick={() => { if (item.live) { setView("runs"); return; } setResultId(item.id); setView("result"); }}>
        <td>{item.start ? new Date(item.start).toLocaleString("uk-UA") : "—"}</td>
        <td><StatusBadge status={item.status} /></td>
        <td>{formatDuration(item.duration_ms)}</td>
        <td>{item.launch}</td>
        <td className="clip" title={item.message || ""}>{item.message || ""}</td>
      </tr>)}</tbody>
    </table> : <EmptyState title="Історії ще немає" />)}
    {view === "runs" && (test.aftertime_runs?.length ? <table className="ux-table">
      <thead><tr><th>Коли</th><th>Як запущено</th><th>Стан</th><th>Конфігурація</th><th>Відео</th><th /></tr></thead>
      <tbody>{test.aftertime_runs.map((item: Row) => <tr key={item.id}>
        <td>{new Date(item.created_at).toLocaleString("uk-UA")}</td>
        <td>{item.kind === "binding" ? `процес ${item.binding}` : item.target?.title || "набір"}</td>
        <td>{runStatusLabel(item)}</td>
        <td>{item.stand?.version ? (item.stand.changed ? `${item.stand.version} → ${item.stand.end?.version}` : item.stand.version) : "—"}</td>
        <td>{item.recording === "ready" ? "є" : item.recording === "packing" ? "пакується" : "—"}</td>
        <td className="run-actions"><RunActions item={item} runs={test.aftertime_runs} binding={test.binding} onOpenProcess={onOpenProcess} /></td>
      </tr>)}</tbody>
    </table> : <EmptyState title="З Aftertime цей тест ще не запускали" />)}
  </aside>;
}

/**
 * Ways from a run of the test to its process (env_ai_dev#24): a run of the process replays itself; a run of
 * suites replays the run this test got inside it (when the bridge recorded one), and opens the process
 * of the test in any case, where the results of the test from the reports are painted on the diagram.
 */
function RunActions({ item, runs, binding, onOpenProcess }: {
  item: Row; runs: Row[]; binding?: string | null; onOpenProcess: (binding: string, replayRunId?: string) => void;
}) {
  if (isActive(item)) return null;
  const replay = item.kind === "binding" ? item
    : runs.find((other) => other.kind === "binding" && other.parent_id === item.id && (!binding || other.binding === binding) && !isActive(other));
  const target = replay?.binding || binding;
  if (!target) return <span className="muted" title="Тест не прив'язаний до процесу BPMN">—</span>;
  return <>
    {replay && <button onClick={() => onOpenProcess(replay.binding, replay.id)}>▶ Програти</button>}
    {item.kind !== "binding" && <button title="Відкрити процес тесту на схемі BPMN" onClick={() => onOpenProcess(target)}>◇ Схема BPMN</button>}
  </>;
}
