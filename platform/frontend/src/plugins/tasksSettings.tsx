import { useCallback, useEffect, useMemo, useState } from "react";
import type { Row } from "../api";
import { pluginSend, type PluginViewProps } from "./pluginApi";

/**
 * devportal 0.20.0 (Aftertime 1.81.0, вимога користувача 03.12): «Розробка → Налаштування → Задачі» - the settings of the
 * sub-module «Задачі»: the integration module of the task manager (Bitrix24 now), the types of the tasks (a person adds
 * «[BUG]» and the others; they appear in the list and the statistics at once) and the colors of the stages and statuses.
 */
export function TasksSettingsView({ get, onError, openSettings }: PluginViewProps) {
  return <div className="plugin-view tasks-settings">
    <IntegrationPart get={get} onError={onError} openSettings={openSettings} />
    <TypesPart get={get} onError={onError} />
    <ColorsPart get={get} onError={onError} />
  </div>;
}

function IntegrationPart({ get, onError, openSettings }: Pick<PluginViewProps, "get" | "onError" | "openSettings">) {
  const [data, setData] = useState<Row | null>(null);
  useEffect(() => { get<Row>("/integration").then(setData).catch((error) => onError(String(error.message || error))); }, [get, onError]);
  const titles: Row = data?.capability_titles || {};
  return <section className="tasks-settings-part">
    <h3>Модуль інтеграції</h3>
    <p className="plugin-note">Задачі зберігаються в Aftertime; таск-менеджер підключається модулем інтеграції. Якщо модуль недоступний чи його змінено,
      Aftertime працює далі із задачами останньої синхронізації.</p>
    {data && <>
      <p>Активний модуль: <b>{data.title}</b> <span className="muted">({data.active})</span>
        {data.problem ? <span className="late"> · {data.problem}</span> : <span className="ok-text"> · налаштовано</span>}</p>
      <p className="muted">Можливості: {(data.capabilities || []).map((key: string) => titles[key] || key).join(" · ")}</p>
      <p className="muted">Встановлені модулі: {(data.installed || []).map((item: Row) => item.title).join(", ")}. Вибір модуля й вебхук -
        <button className="link" onClick={openSettings}>Плагіни → Задачі Bitrix24</button>.</p>
    </>}
  </section>;
}

type TypeRow = { key: string; title: string; prefixes: string; color: string };

function TypesPart({ get, onError }: Pick<PluginViewProps, "get" | "onError">) {
  const send = useMemo(() => pluginSend("devportal"), []);
  const [data, setData] = useState<Row | null>(null), [rows, setRows] = useState<TypeRow[]>([]);
  const [busy, setBusy] = useState(false), [saved, setSaved] = useState(""), [problem, setProblem] = useState("");
  const take = useCallback((row: Row) => {
    setData(row);
    setRows((row.types || []).map((item: Row) => ({ key: item.key, title: item.title, prefixes: (item.prefixes || []).join(", "), color: item.color })));
  }, []);
  useEffect(() => { get<Row>("/config/types").then(take).catch((error) => onError(String(error.message || error))); }, [get, onError, take]);
  const set = (index: number, patch: Partial<TypeRow>) => setRows(rows.map((row, at) => at === index ? { ...row, ...patch } : row));
  const move = (index: number, step: number) => {
    const next = [...rows];
    const [row] = next.splice(index, 1);
    next.splice(Math.max(0, Math.min(next.length, index + step)), 0, row);
    setRows(next);
  };
  const act = (body: Row, note: string) => {
    setBusy(true); setSaved(""); setProblem("");
    send("/config/types", body, "PUT").then((row: Row) => { take(row); setSaved(note); })
      .catch((error) => setProblem(String(error.message || error))).finally(() => setBusy(false));
  };
  return <section className="tasks-settings-part">
    <h3>Типи задач</h3>
    <p className="plugin-note">Тип визначається префіксом у квадратних дужках на початку назви задачі: «[BUG] Помилка…» - тип з префіксом BUG.
      Порядок тут - порядок груп у списку задач і в статистиці; задачі без відомого префікса - «{data?.other?.title || "Інше"}».</p>
    <table className="dev-table tasks-types">
      <thead><tr><th /><th>Ключ</th><th>Назва</th><th>Префікси (через кому)</th><th>Колір</th><th /></tr></thead>
      <tbody>{rows.map((row, index) => <tr key={index}>
        <td className="tasks-types-move">
          <button type="button" className="link" disabled={index === 0} onClick={() => move(index, -1)} title="Вище">▲</button>
          <button type="button" className="link" disabled={index === rows.length - 1} onClick={() => move(index, 1)} title="Нижче">▼</button>
        </td>
        <td><input value={row.key} onChange={(event) => set(index, { key: event.target.value })} placeholder="bug" size={10} /></td>
        <td><input value={row.title} onChange={(event) => set(index, { title: event.target.value })} placeholder="Помилки" /></td>
        <td><input value={row.prefixes} onChange={(event) => set(index, { prefixes: event.target.value })} placeholder="BUG, BUGS" /></td>
        <td><input type="color" value={row.color} onChange={(event) => set(index, { color: event.target.value })} /></td>
        <td><button type="button" className="link" onClick={() => setRows(rows.filter((_, at) => at !== index))} title="Прибрати тип">✕</button></td>
      </tr>)}</tbody>
    </table>
    <div className="plugin-settings-actions">
      <button type="button" onClick={() => setRows([...rows, { key: "", title: "", prefixes: "", color: "#9fb3ab" }])}>+ Тип</button>
      <button type="button" disabled={busy} onClick={() => act({ types: rows.map((row) => ({ ...row, prefixes: row.prefixes })) }, "Збережено")}>Зберегти</button>
      {data?.custom && <button type="button" disabled={busy} onClick={() => { if (window.confirm("Повернути типи за замовчуванням?")) act({ reset: true }, "Типи за замовчуванням"); }}>За замовчуванням</button>}
      {saved && <span className="saved">{saved}</span>}
    </div>
    {problem && <p className="plugin-problem"><span>{problem}</span></p>}
  </section>;
}

function ColorsPart({ get, onError }: Pick<PluginViewProps, "get" | "onError">) {
  const send = useMemo(() => pluginSend("devportal"), []);
  const [data, setData] = useState<Row | null>(null), [draft, setDraft] = useState<{ statuses: Row; stages: Row }>({ statuses: {}, stages: {} });
  const [busy, setBusy] = useState(false), [saved, setSaved] = useState("");
  const take = useCallback((row: Row) => {
    setData(row);
    const pick = (items: Row[]) => Object.fromEntries((items || []).filter((item) => item.set).map((item) => [item.key, item.color]));
    setDraft({ statuses: pick(row.statuses), stages: pick(row.stages) });
  }, []);
  useEffect(() => { get<Row>("/colors").then(take).catch((error) => onError(String(error.message || error))); }, [get, onError, take]);
  const save = (next = draft) => {
    setBusy(true); setSaved("");
    send("/colors", next, "PUT").then((row: Row) => { take(row); setSaved("Збережено"); })
      .catch((error) => onError(String(error.message || error))).finally(() => setBusy(false));
  };
  const part = (kind: "statuses" | "stages", title: string) => <div className="tasks-colors">
    <h4>{title}</h4>
    {!(data?.[kind] || []).length && <p className="plugin-note">Ще немає: стадії з'являються після першої синхронізації задач.</p>}
    {(data?.[kind] || []).map((item: Row) => {
      const color = draft[kind][item.key] || item.color;
      return <label key={item.key} className="tasks-color">
        <input type="color" value={color} onChange={(event) => setDraft({ ...draft, [kind]: { ...draft[kind], [item.key]: event.target.value } })} />
        <span className="dev-chip" style={{ ["--chip" as string]: color }}>{item.title}</span>
        {draft[kind][item.key] && <button type="button" className="link" title="Колір модуля / автоматичний"
          onClick={() => { const rest = { ...draft[kind] }; delete rest[item.key]; setDraft({ ...draft, [kind]: rest }); }}>скинути</button>}
      </label>;
    })}
  </div>;
  return <section className="tasks-settings-part">
    <h3>Кольори стадій і статусів{data?.title ? ` · модуль ${data.title}` : ""}</h3>
    <p className="plugin-note">Колір стадії - за її назвою (однаковий у всіх проєктах), статусу - за кодом модуля. Не задано - колір модуля чи автоматичний.</p>
    {part("statuses", "Статуси")}
    {part("stages", "Стадії")}
    <div className="plugin-settings-actions">
      <button type="button" disabled={busy} onClick={() => save()}>Зберегти кольори</button>
      {saved && <span className="saved">{saved}</span>}
    </div>
  </section>;
}
