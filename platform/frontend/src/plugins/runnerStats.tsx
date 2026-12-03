import { useEffect, useRef, useState } from "react";
import type { Row } from "../api";
import { pluginGet } from "./pluginApi";
import { costCode, setCostCurrency, usd as money } from "./agentTranscript";

/** 1.76.0: the window «Статистика ранера» - runners, queue, the limits of the Claude accounts and how much of them is
 * used, turns / cost / tokens for 5 h - 30 days per model, and the coefficients of the cost (the price table of the API
 * and how many turns Claude Code priced exactly by it). Opened by a small button next to «Ліміти Claude». */

const PERIODS: Record<string, string> = { "5h": "5 год", "24h": "24 год", "7d": "7 днів", "30d": "30 днів" };
// 1.77.0: in the currency of the settings (the rate to the dollar)
const usd = (value: number) => money(value, (value || 0) >= 100 ? 0 : 2);
const rate = (value: number) => `$${value < 1 ? value.toFixed(2) : value.toFixed(value % 1 ? 2 : 0)}`;
const tokens = (value: number) => value >= 1e6 ? `${(value / 1e6).toFixed(1)} млн` : value >= 1e3 ? `${Math.round(value / 1e3)} тис.` : String(value || 0);
const at = (value?: string | null) => value ? new Date(value).toLocaleString("uk-UA", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }) : "—";

export function RunnerStatsButton({ compact = false }: { compact?: boolean }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(false);
  const show = () => { setOpen(true); dialog.current?.showModal(); };
  const close = () => { dialog.current?.close(); };
  return <>
    <button className={`runner-stats-open ${compact ? "compact" : ""}`} onClick={show} title="Статистика ранера: ліміти, використання, вартість і коефіцієнти" aria-label="Статистика ранера">
      <svg viewBox="0 0 16 16" width="13" height="13" aria-hidden="true"><path d="M2 14V9M6 14V5M10 14V7M14 14V2" stroke="currentColor" strokeWidth="2" strokeLinecap="round" /></svg>
      {!compact && <span>Статистика</span>}
    </button>
    <dialog ref={dialog} className="runner-stats-dialog" onClose={() => setOpen(false)} onClick={(event) => { if (event.target === dialog.current) close(); }}>
      {open && <RunnerStats onClose={close} />}
    </dialog>
  </>;
}

function RunnerStats({ onClose }: { onClose: () => void }) {
  const [data, setData] = useState<Row | null>(null), [problem, setProblem] = useState(""), [period, setPeriod] = useState("24h");
  const [refresh, setRefresh] = useState(0);
  useEffect(() => {
    let alive = true;
    setProblem("");
    pluginGet("agents")<Row>("/stats").then((row) => { if (alive) { setCostCurrency(row?.currency); setData(row); } }).catch((error) => { if (alive) setProblem(String(error?.message || error)); });
    return () => { alive = false; };
  }, [refresh]);
  const usage: Row | undefined = (data?.usage || []).find((item: Row) => item.period === period);
  const used = new Set<string>((data?.usage || []).flatMap((item: Row) => item.models.map((model: Row) => model.model)));
  return <div className="runner-stats">
    <header>
      <h3>Статистика ранера</h3>
      <span className="spacer" />
      <button className="link" onClick={() => setRefresh(Date.now())} title="Оновити" aria-label="Оновити">↻</button>
      <button className="link" onClick={onClose} title="Закрити" aria-label="Закрити">✕</button>
    </header>
    {problem && <p className="plugin-problem"><span>{problem}</span></p>}
    {!data && !problem && <p className="plugin-note">Завантаження…</p>}
    {data && <>
      <section>
        <h4>Ранери й черга</h4>
        <table className="runner-stats-table">
          <thead><tr><th>Ранер</th><th>Стан</th><th>Хост / користувач</th><th>Claude</th><th>Версії</th><th>Слоти</th></tr></thead>
          <tbody>{(data.runners || []).map((item: Row) => <tr key={item.runner}>
            <td>{item.runner}</td>
            <td className={item.online ? "ok" : "bad"}>{item.online ? "на зв'язку" : "не на зв'язку"}<br /><small>{at(item.seen_at)}</small></td>
            <td>{item.host || "—"}<br /><small>{item.os_user || ""}</small></td>
            <td>{item.claude_login ? `${item.claude_email || "вхід є"}` : "немає входу"}<br /><small>{[item.claude_auth, item.claude_plan].filter(Boolean).join(" · ")}</small></td>
            <td>{item.bundled_cli || "—"}<br /><small>SDK {item.sdk_version || "—"} · Python {item.python || "—"}</small></td>
            <td>{(item.active || []).length} / {item.slots ?? "—"}</td>
          </tr>)}</tbody>
        </table>
        <p className="plugin-note">У черзі {data.queue?.queued || 0} · працює {data.queue?.running || 0} · одночасно до {data.queue?.max_parallel || "—"}</p>
      </section>
      <section>
        <h4>Ліміти облікових записів Claude</h4>
        {!(data.limits || []).length && <p className="plugin-note">Claude Code ще не повідомляв про ліміти.</p>}
        {(data.limits || []).map((item: Row) => <div key={item.connection} className="runner-stats-limit">
          <b>{item.title}</b>
          {item.blocked_until && <span className="bad"> · вичерпано до {at(item.blocked_until)}</span>}
          <div className="runner-stats-windows">{(item.windows || []).map((window: Row) => {
            const share = typeof window.utilization === "number" ? Math.round(window.utilization * 100) : null;
            const state = window.status === "rejected" ? "rejected" : window.status === "allowed_warning" ? "warning" : window.unknown ? "unknown" : "ok";
            return <div key={window.window} className={`runner-stats-window ${state}`}>
              <span>{window.title}</span>
              <span className="runner-stats-bar" aria-hidden="true"><i style={{ width: `${Math.min(100, share ?? 0)}%` }} /></span>
              <span>{share !== null ? `${share}%` : window.unknown ? "немає даних" : state === "rejected" ? "вичерпано" : "у межах"}</span>
              <small>{window.resets_at ? `скидання ${at(window.resets_at)}` : ""}</small>
            </div>;
          })}</div>
          <small className="muted">дані від {at(item.updated_at)}; Claude Code повідомляє відсоток лише біля межі вікна</small>
        </div>)}
      </section>
      <section>
        <h4>Використання</h4>
        <div className="plugin-chips">{Object.entries(PERIODS).map(([key, title]) => <button key={key} className={period === key ? "active" : ""} onClick={() => setPeriod(key)}>{title}</button>)}</div>
        {usage && <>
          <p className="runner-stats-total">Вартість за період <b>{usd(usage.actual)}</b>
            <small> = пакети {usd(usage.package)} + оплата за токени {usd(Math.max(0, usage.actual - usage.package))}</small></p>
          <p className="runner-stats-total">Ходів <b>{usage.turns}</b> · Claude Code нарахував за цінами API <b>{usd(usage.cost)}</b> · за таблицею цін <b>{usd(usage.estimate)}</b></p>
          <table className="runner-stats-table">
            <thead><tr><th>Підключення</th><th>Пакет</th><th>Частка пакету</th><th>Ходів</th><th>За цінами API</th><th>Вартість</th></tr></thead>
            <tbody>{(usage.connections || []).map((item: Row) => <tr key={item.connection}>
              <td>{item.title}<br /><small>{item.subscription ? "підписка: токени оплачує пакет" : "оплата за токени"}</small></td>
              <td>{item.package_price != null ? `$${item.package_price} / ${item.package_period === "year" ? "рік" : "місяць"}` : item.no_package ? <span className="bad">не задано</span> : "—"}</td>
              <td>{item.package_price != null ? usd(item.package) : "—"}</td>
              <td>{item.turns}</td><td>{usd(item.cost)}</td><td><b>{usd(item.actual)}</b></td>
            </tr>)}</tbody>
          </table>
          {(usage.connections || []).some((item: Row) => item.no_package) && <p className="plugin-note warn">Для підписки не задано вартість пакету: «Налаштування агентів → Підключення → Вартість пакету».</p>}
          <table className="runner-stats-table">
            <thead><tr><th>Модель</th><th>Ходів</th><th>За таблицею</th><th>Нараховано</th><th>Розрахунок</th><th>Ввід</th><th>Вивід</th><th>Читання кешу</th><th>Запис кешу</th></tr></thead>
            <tbody>{usage.models.map((item: Row) => <tr key={item.model}>
              <td>{item.model}</td><td>{item.turns}</td>
              <td title="Ходи, де сума Claude Code збіглася з розрахунком за таблицею (до 1%)">{item.priced ? `${item.matched} з ${item.turns}` : "немає цін"}</td>
              <td>{usd(item.cost)}</td><td>{item.priced ? usd(item.estimate) : "—"}</td>
              <td>{tokens(item.input)}</td><td>{tokens(item.output)}</td><td>{tokens(item.cache_read)}</td><td>{tokens(item.cache_write)}</td>
            </tr>)}</tbody>
          </table>
          {usage.cost > usage.estimate * 1.05 && <p className="plugin-note warn">Нараховано більше, ніж за таблицею: ходи не за таблицею - субагенти на інших моделях або хід, якому зараховано накопичений підсумок відновленої розмови.</p>}
        </>}
      </section>
      <section>
        <h4>Коефіцієнти вартості</h4>
        <p className="plugin-note">{data.prices?.note}</p>
        <table className="runner-stats-table prices">
          <thead><tr><th>Модель</th><th>Ввід</th><th>Вивід</th><th>Читання кешу</th><th>Запис кешу 5 хв</th><th>Запис кешу 1 год</th></tr></thead>
          <tbody>{(data.prices?.rows || []).map((item: Row) => <tr key={item.model} className={used.has(item.model) ? "used" : ""}>
            <td>{item.model}{used.has(item.model) ? " ●" : ""}</td><td>{rate(item.input)}</td><td>{rate(item.output)}</td><td>{rate(item.cache_read)}</td>
            <td>{rate(item.cache_write_5m)}</td><td>{rate(item.cache_write_1h)}</td>
          </tr>)}</tbody>
        </table>
        <p className="plugin-note">{data.prices?.source}, у доларах; ● - моделі, що працювали за 30 днів. Запис кешу: {data.prices?.cache_write_5m}× ціни вводу на 5 хв, {data.prices?.cache_write_1h}× на 1 год.</p>
        <p className="plugin-note">Вартість показано в {costCode()}{costCode() !== "USD" ? ` за курсом ${data.currency?.rate} за 1 $` : ""} - «Розробка → Плагіни → Агенти ШІ → Валюта вартості, Курс». Пакет частка: ціна × дні періоду / днів у місяці (30.44) чи році.</p>
      </section>
    </>}
  </div>;
}
