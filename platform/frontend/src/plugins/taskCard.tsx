import { type KeyboardEvent, type PointerEvent as ReactPointerEvent, type ReactNode, useEffect, useRef, useState } from "react";
import type { Row } from "../api";
import { bbText } from "./devTasks";
import { PersonLink } from "./personCard";
import { hours } from "./pluginApi";
import "./taskParts.css";

/**
 * devportal 0.4.0 (Aftertime 1.24.0): the parts of a task card made like the card of Bitrix24 - the description,
 * the participants, the parameters (at most two of them at once), the chat of the task always at the bottom with a
 * resizable border, and a field to write a message.
 */

/** 1.25.0: ``plugin:<id>`` - a part given by a plugin (extension point ``taskPanels``, e.g. ``plugin:mockups`` - «Макет»). */
export type CorePart = "description" | "people" | "params";
export type InfoPart = CorePart | `plugin:${string}`;
export type CardView = { info: InfoPart[]; chat: boolean; split: number };
/** A toggle of a plugin part: the text on the button and the heading of the part. */
export type ExtraPart = { part: InfoPart; label: string; title: string };

export const INFO_TITLES: Record<CorePart, string> = { description: "Опис", people: "Учасники", params: "Параметри" };
const VIEW = "aftertime.devportal.task-view";
const DEFAULT_VIEW: CardView = { info: ["description"], chat: true, split: 0.45 };

export const isPart = (item: unknown): item is InfoPart => typeof item === "string" && (item in INFO_TITLES || /^plugin:[a-z0-9-]+$/.test(item));

/** The heading of a part: a core one or the title a plugin gave. */
export function partTitle(part: InfoPart, extras: ExtraPart[] = []): string {
  return (INFO_TITLES as Record<string, string>)[part] ?? extras.find((item) => item.part === part)?.title ?? part.replace(/^plugin:/, "");
}

export function storedView(): CardView {
  try {
    const raw = JSON.parse(window.localStorage.getItem(VIEW) || "null");
    if (raw && Array.isArray(raw.info)) return { ...DEFAULT_VIEW, ...raw, info: raw.info.filter(isPart).slice(-2) };
  } catch { /* none kept */ }
  return { ...DEFAULT_VIEW };
}

export function keepView(view: CardView) {
  try { window.localStorage.setItem(VIEW, JSON.stringify(view)); } catch { /* not kept: fine */ }
}

/** Toggles one part of the information: at most two at once - a third one closes the one opened first. */
export function toggleInfo(info: InfoPart[], part: InfoPart): InfoPart[] {
  if (info.includes(part)) return info.filter((item) => item !== part);
  return [...info, part].slice(-2);
}

const ICONS: Record<string, ReactNode> = {
  description: <path d="M4 1.5h5.5L13 5v9.5H4z M9.5 1.5V5H13 M6 8h5M6 10.5h5M6 13h3" />,
  people: <><circle cx="6" cy="5.5" r="2.3" /><path d="M1.8 14c.4-2.6 2.1-4 4.2-4s3.8 1.4 4.2 4" /><circle cx="11.4" cy="6" r="1.8" /><path d="M10.8 10.2c1.8-.2 3.2.9 3.6 3.3" /></>,
  params: <><rect x="2" y="3" width="12" height="11" rx="1.5" /><path d="M2 6.5h12M5 1.5v3M11 1.5v3M5 9h2M5 11.5h4" /></>,
  chat: <path d="M2 3.5A1.5 1.5 0 0 1 3.5 2h9A1.5 1.5 0 0 1 14 3.5v6A1.5 1.5 0 0 1 12.5 11H7l-3.5 3v-3h0A1.5 1.5 0 0 1 2 9.5z" />,
  plugin: <><rect x="1.5" y="2" width="13" height="12" rx="1.2" /><path d="M1.5 5h13M3.5 7.5h3.5M3.5 10h3.5M9 7.5h3.5v4H9z" /></>,
};

function Icon({ name }: { name: string }) {
  return <svg viewBox="0 0 16 16" width="15" height="15" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinejoin="round" strokeLinecap="round">{ICONS[name]}</svg>;
}

/** The toggles of the card on top right: three parts of the information, the parts of plugins (1.25.0, with text) and the chat. */
export function CardToggles({ view, onView, extras = [] }: { view: CardView; onView: (view: CardView) => void; extras?: ExtraPart[] }) {
  const hint = (part: InfoPart, on: boolean) => `${on ? "Сховати" : "Показати"}: ${partTitle(part, extras)}${!on && view.info.length >= 2 ? ` (закриє «${partTitle(view.info[0], extras)}» - одночасно не більше двох)` : ""}`;
  return <span className="task-card-toggles" role="group" aria-label="Розділи задачі">
    {(Object.keys(INFO_TITLES) as CorePart[]).map((part) => {
      const on = view.info.includes(part);
      return <button key={part} type="button" className={`icon-toggle ${on ? "on" : ""}`} aria-pressed={on}
        title={hint(part, on)} aria-label={INFO_TITLES[part]} onClick={() => onView({ ...view, info: toggleInfo(view.info, part) })}><Icon name={part} /></button>;
    })}
    {extras.map((extra) => {
      const on = view.info.includes(extra.part);
      return <button key={extra.part} type="button" className={`icon-toggle with-label ${on ? "on" : ""}`} aria-pressed={on}
        title={hint(extra.part, on)} aria-label={extra.title} onClick={() => onView({ ...view, info: toggleInfo(view.info, extra.part) })}>
        <Icon name="plugin" /><span>{extra.label}</span></button>;
    })}
    <span className="task-card-sep" aria-hidden="true" />
    <button type="button" className={`icon-toggle ${view.chat ? "on" : ""}`} aria-pressed={view.chat} aria-label="Повідомлення"
      title={view.chat ? "Сховати повідомлення" : "Показати повідомлення"} onClick={() => onView({ ...view, chat: !view.chat })}><Icon name="chat" /></button>
  </span>;
}

const initials = (name: string) => name.split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0]).join("").toUpperCase() || "?";
const hue = (key: string | number) => { let sum = 0; for (const char of String(key)) sum = (sum * 31 + char.charCodeAt(0)) % 360; return sum; };

export function Avatar({ name, icon, id, size = 28 }: { name: string; icon?: string; id?: string | number; size?: number }) {
  const [broken, setBroken] = useState(false);
  if (icon && !broken) return <img className="task-avatar" src={icon} alt="" width={size} height={size} onError={() => setBroken(true)} />;
  return <span className="task-avatar letters" style={{ width: size, height: size, background: `hsl(${hue(id ?? name)} 45% 32%)` }} aria-hidden="true">{initials(name)}</span>;
}

function PersonRow({ item }: { item: Row }) {
  return <li><PersonLink id={item.id} hint={item} className="person-avatar"><Avatar name={item.name} icon={item.icon} id={item.id} /></PersonLink>
    <span><PersonLink id={item.id} hint={item}>{item.name}</PersonLink>{item.position && <small>{item.position}</small>}</span></li>;
}

export function PeoplePart({ people }: { people?: Row }) {
  if (!people) return <p className="plugin-note">Завантаження…</p>;
  const groups: [string, Row[]][] = [["Постановник", people.creator ? [people.creator] : []], ["Виконавець", people.responsible ? [people.responsible] : []],
    ["Співвиконавці", people.accomplices || []], ["Спостерігачі", people.auditors || []]];
  return <div className="task-people">{groups.map(([title, rows]) => <section key={title}>
    <h5>{title}</h5>
    {rows.length ? <ul>{rows.map((item) => <PersonRow key={item.id} item={item} />)}</ul> : <p className="plugin-note">—</p>}
  </section>)}</div>;
}

const at = (value?: string | null) => value ? new Date(value).toLocaleString("uk-UA", { day: "2-digit", month: "long", year: "numeric", hour: "2-digit", minute: "2-digit" }) : "";

export function ParamsPart({ info }: { info: Row }) {
  const params: Row = info.params || {};
  const rows: [string, ReactNode][] = [
    ["Статус", info.status_title], ["Стадія", info.stage || "—"],
    ["Кінцевий термін", info.deadline ? <span className={info.overdue ? "late" : ""}>{at(info.deadline)}{info.overdue ? " · прострочено" : ""}</span> : "без терміну"],
    ["Облік часу", info.time_spent_seconds ? hours(info.time_spent_seconds) : "00:00"],
    ["Оцінка часу", params.time_estimate_seconds ? hours(params.time_estimate_seconds) : "—"],
    ["Пріоритет", params.priority || "—"], ["Проєкт", params.project || "—"],
    ["Теги", params.tags?.length ? params.tags.join(", ") : "—"],
    ["Дата створення", at(info.created) || "—"], ["Змінено", at(params.changed) || "—"],
    ...(params.started ? [["Почато", at(params.started)] as [string, ReactNode]] : []),
    ...(params.start_plan || params.end_plan ? [["План", `${at(params.start_plan) || "…"} - ${at(params.end_plan) || "…"}`] as [string, ReactNode]] : []),
    ...(info.closed ? [["Закрито", at(info.closed)] as [string, ReactNode]] : []),
    ["ID", info.id],
  ];
  return <dl className="task-params">{rows.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>;
}

/** «сьогодні», «вчора» or the date - the separators of the chat, as in Bitrix24. */
export function dayLabel(value: string | undefined, now = new Date()): string {
  if (!value) return "";
  const date = new Date(value);
  const start = (moment: Date) => new Date(moment.getFullYear(), moment.getMonth(), moment.getDate()).getTime();
  const days = Math.round((start(now) - start(date)) / 86_400_000);
  if (days === 0) return "сьогодні";
  if (days === 1) return "вчора";
  return date.toLocaleDateString("uk-UA", { day: "numeric", month: "long", ...(date.getFullYear() !== now.getFullYear() ? { year: "numeric" } : {}) });
}

const clock = (value?: string) => value ? new Date(value).toLocaleTimeString("uk-UA", { hour: "2-digit", minute: "2-digit" }) : "";

/** The chat of the task: messages oldest first with day separators, system lines as pills; the field to write below. */
export function TaskChat({ comments, problem, loading, onSend }: { comments: Row[]; problem?: string; loading: boolean; onSend: (text: string) => Promise<unknown> }) {
  const list = useRef<HTMLDivElement | null>(null);
  const [text, setText] = useState(""), [sending, setSending] = useState(false), [error, setError] = useState("");
  const area = useRef<HTMLTextAreaElement | null>(null);
  useEffect(() => { const el = list.current; if (el) el.scrollTop = el.scrollHeight; }, [comments.length]);
  useEffect(() => { const el = area.current; if (!el) return; el.style.height = "auto"; el.style.height = `${Math.min(el.scrollHeight, 140)}px`; }, [text]);
  const send = () => {
    const value = text.trim();
    if (!value || sending) return;
    setSending(true);
    setError("");
    onSend(value).then(() => setText("")).catch((reason) => setError(String(reason?.message || reason))).finally(() => setSending(false));
  };
  let lastDay = "";
  return <section className="task-chat" aria-label="Повідомлення задачі">
    <div className="task-chat-list" ref={list}>
      {problem && <p className="plugin-note">⚠ {problem}</p>}
      {loading && !comments.length && <p className="plugin-note">Завантаження…</p>}
      {!loading && !comments.length && !problem && <p className="plugin-note">Повідомлень ще немає.</p>}
      {comments.map((item) => {
        const label = dayLabel(item.date);
        const separator = label !== lastDay ? <div className="task-chat-day"><span>{label}</span></div> : null;
        lastDay = label;
        return <div key={item.id} className="task-chat-item">
          {separator}
          {item.system
            ? <div className="task-chat-system"><span>{bbText(item.text)}</span><time>{clock(item.date)}</time></div>
            : <div className="task-chat-message">
              <PersonLink id={item.author_id} hint={item} className="person-avatar"><Avatar name={item.author || "?"} icon={item.avatar} id={item.author_id} size={32} /></PersonLink>
              <div className="task-chat-bubble">
                <PersonLink id={item.author_id} hint={item} className="person-name"><b style={{ color: `hsl(${hue(item.author_id || item.author)} 60% 62%)` }}>{item.author || `користувач ${item.author_id}`}</b></PersonLink>
                <div className="dev-task-text">{bbText(item.text)}</div>
                <time>{clock(item.date)}</time>
              </div>
            </div>}
        </div>;
      })}
    </div>
    <form className="task-chat-compose" onSubmit={(event) => { event.preventDefault(); send(); }}>
      <textarea ref={area} rows={1} value={text} disabled={sending} aria-label="Повідомлення в задачу"
        placeholder="Повідомлення в чат задачі…" title="Enter - надіслати, Shift+Enter - новий рядок"
        onChange={(event) => setText(event.target.value)}
        onKeyDown={(event) => { if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) { event.preventDefault(); send(); } }} />
      <button type="submit" className="task-chat-send" disabled={!text.trim() || sending} title="Надіслати (Enter)" aria-label="Надіслати">
        <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><path d="M2 8 14 2l-3 12-3-5z M8 9l6-7" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" /></svg>
      </button>
      {error && <p className="plugin-problem task-chat-error" role="alert"><span>{error}</span></p>}
    </form>
  </section>;
}

/** The border between the information and the chat: drag, arrows up/down, double click - back to the default. */
export function CardSplitter({ split, onSplit }: { split: number; onSplit: (split: number) => void }) {
  const clamp = (value: number) => Math.min(0.85, Math.max(0.15, value));
  const start = (event: ReactPointerEvent<HTMLDivElement>) => {
    event.preventDefault();
    const handle = event.currentTarget;
    const box = handle.parentElement?.getBoundingClientRect();
    if (!box) return;
    handle.setPointerCapture(event.pointerId);
    const move = (next: PointerEvent) => onSplit(clamp((next.clientY - box.top) / box.height));
    const stop = () => { handle.removeEventListener("pointermove", move); handle.removeEventListener("pointerup", stop); };
    handle.addEventListener("pointermove", move);
    handle.addEventListener("pointerup", stop);
  };
  const key = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === "ArrowUp") { event.preventDefault(); onSplit(clamp(split - 0.05)); }
    if (event.key === "ArrowDown") { event.preventDefault(); onSplit(clamp(split + 0.05)); }
  };
  return <div className="task-card-splitter" role="separator" aria-orientation="horizontal" tabIndex={0} aria-label="Межа між відомостями й повідомленнями"
    aria-valuenow={Math.round(split * 100)} title="Перетягніть, щоб змінити висоту (подвійний клік - типова)"
    onPointerDown={start} onKeyDown={key} onDoubleClick={() => onSplit(DEFAULT_VIEW.split)} />;
}
