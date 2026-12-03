import { type KeyboardEvent, type PointerEvent as ReactPointerEvent, type ReactNode, useEffect, useRef, useState } from "react";
import type { Row } from "../api";
import { bbText } from "./devTasks";
import { fromMentions, leadingQuotes, matchPeople, type Mention, mentionQuery, type Quote, splitQuotes, toMentions } from "./taskChatText";
import { PersonLink } from "./personCard";
import { hours } from "./pluginApi";
import "./taskParts.css";
import { useImageViewer } from "./imageViewer";

/**
 * devportal 0.4.0 (Aftertime 1.24.0): the parts of a task card made like the card of Bitrix24 - the description,
 * the participants, the parameters (at most two of them at once), the chat of the task always at the bottom with a
 * resizable border, and a field to write a message.
 */

/** 1.25.0: ``plugin:<id>`` - a part given by a plugin (extension point ``taskPanels``, e.g. ``plugin:mockups`` - «Макет»). */
/** 1.39.1: ``attachments`` - the attachments of the task, a part of its own with its toggle (a paperclip). */
export type CorePart = "description" | "attachments" | "people" | "params";
export type InfoPart = CorePart | `plugin:${string}`;
export type CardView = { info: InfoPart[]; chat: boolean; split: number };
/** A toggle of a plugin part: the text on the button and the heading of the part. */
export type ExtraPart = { part: InfoPart; label: string; title: string };

export const INFO_TITLES: Record<CorePart, string> = { description: "Опис", attachments: "Вкладення", people: "Учасники", params: "Параметри" };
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
  attachments: <path d="M10.5 4.5 5.2 9.8a1.4 1.4 0 0 0 2 2l5.6-5.6a2.6 2.6 0 0 0-3.7-3.7L3.4 8.2a3.8 3.8 0 0 0 5.4 5.4l4.7-4.7" />,
  people: <><circle cx="6" cy="5.5" r="2.3" /><path d="M1.8 14c.4-2.6 2.1-4 4.2-4s3.8 1.4 4.2 4" /><circle cx="11.4" cy="6" r="1.8" /><path d="M10.8 10.2c1.8-.2 3.2.9 3.6 3.3" /></>,
  params: <><rect x="2" y="3" width="12" height="11" rx="1.5" /><path d="M2 6.5h12M5 1.5v3M11 1.5v3M5 9h2M5 11.5h4" /></>,
  chat: <path d="M2 3.5A1.5 1.5 0 0 1 3.5 2h9A1.5 1.5 0 0 1 14 3.5v6A1.5 1.5 0 0 1 12.5 11H7l-3.5 3v-3h0A1.5 1.5 0 0 1 2 9.5z" />,
  plugin: <><rect x="1.5" y="2" width="13" height="12" rx="1.2" /><path d="M1.5 5h13M3.5 7.5h3.5M3.5 10h3.5M9 7.5h3.5v4H9z" /></>,
};

function Icon({ name }: { name: string }) {
  return <svg viewBox="0 0 16 16" width="15" height="15" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinejoin="round" strokeLinecap="round">{ICONS[name]}</svg>;
}

/** The toggles of the card on top right: three parts of the information, the parts of plugins (1.25.0, with text) and the chat. */
export function CardToggles({ view, onView, extras = [], counts = {} }: { view: CardView; onView: (view: CardView) => void; extras?: ExtraPart[]; counts?: Partial<Record<CorePart, number>> }) {
  const hint = (part: InfoPart, on: boolean) => `${on ? "Сховати" : "Показати"}: ${partTitle(part, extras)}${!on && view.info.length >= 2 ? ` (закриє «${partTitle(view.info[0], extras)}» - одночасно не більше двох)` : ""}`;
  return <span className="task-card-toggles" role="group" aria-label="Розділи задачі">
    {(Object.keys(INFO_TITLES) as CorePart[]).map((part) => {
      const on = view.info.includes(part);
      const count = counts[part];
      return <button key={part} type="button" className={`icon-toggle ${on ? "on" : ""} ${count ? "with-count" : ""}`} aria-pressed={on}
        title={hint(part, on) + (count ? ` (${count})` : "")} aria-label={INFO_TITLES[part] + (count ? ` (${count})` : "")}
        onClick={() => onView({ ...view, info: toggleInfo(view.info, part) })}><Icon name={part} />{count ? <span className="toggle-count">{count}</span> : null}</button>;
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

/**
 * 0.7.0: the messages written in Aftertime (the outbox of the plugin) put into the chat. One already in Bitrix24 gets
 * its green tick on the message Bitrix24 gives; one not there yet (or not yet read back) is shown at the end with
 * a pale blue tick, under the name of the owner of the webhook when it is known.
 */
export function mergeOutbox(comments: Row[], outbox: Row[] = []): Row[] {
  const byId = new Map<number, Row>();
  for (const item of outbox) if (item.status === "synced" && item.b24_id) byId.set(Number(item.b24_id), item);
  const shown = new Set<string>();
  const rows = comments.map((comment) => {
    const item = byId.get(Number(comment.id));
    if (!item) return comment;
    shown.add(item.key);
    return { ...comment, outbox: item };
  });
  const own = rows.find((row) => row.outbox);
  for (const item of outbox) {
    if (shown.has(item.key)) continue;
    rows.push({ id: `outbox-${item.key}`, author: own?.author || "Ви", author_id: own?.author_id, avatar: own?.avatar,
      date: item.created_at, text: item.text, system: false, outbox: item });
  }
  return rows;
}

/** The tick of a message written in Aftertime: pale blue - not yet in Bitrix24 (a click tries again now), green - in Bitrix24. */
export function OutboxTick({ item, onRetry }: { item: Row; onRetry?: (key: string) => void }) {
  const synced = item.status === "synced";
  const hint = synced
    ? `Синхронізовано з Bitrix24${item.synced_at ? ` о ${clock(item.synced_at)}` : ""}`
    : ["Ще не синхронізовано з Bitrix24", item.attempts ? `спроб: ${item.attempts}` : "", item.error || "",
      item.next_at ? `наступна спроба о ${clock(item.next_at)}` : "", onRetry ? "клік - спробувати зараз" : ""].filter(Boolean).join(" · ");
  const mark = <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><path d="M3 8.5 6.5 12 13 4.5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /></svg>;
  if (!synced && onRetry) {
    return <button type="button" className="task-chat-tick pending" title={hint} aria-label={hint} onClick={() => onRetry(item.key)}>{mark}</button>;
  }
  return <span className={`task-chat-tick ${synced ? "synced" : "pending"}`} title={hint} role="img" aria-label={hint}>{mark}</span>;
}

const fileSize = (size: number) => size >= 1048576 ? `${(size / 1048576).toFixed(1)} МБ` : `${Math.max(1, Math.round(size / 1024))} КБ`;

/** 0.9.0 (Aftertime 1.37.0): the files of a chat message, given by Aftertime (GET /plugins/devportal/files/{id}).
 * A picture is shown as a preview (a click opens it whole in a new tab), another file is a link to download. */
export function ChatFiles({ files, href }: { files?: Row[]; href?: (id: number) => string }) {
  const url = href || ((id: number) => `${import.meta.env.VITE_API_URL || "/api/v1"}/plugins/devportal/files/${encodeURIComponent(String(id))}`);
  const pictures = (files || []).filter((file) => file.type === "image");
  const others = (files || []).filter((file) => file.type !== "image");
  // 1.80.0: a picture opens in a window on this page (Ctrl/middle click - a new tab, as before)
  const { onClick, viewer } = useImageViewer(pictures.map((file) => ({ src: url(file.id), name: String(file.name || ""), note: fileSize(Number(file.size) || 0) })));
  if (!files?.length) return null;
  return <>
    {viewer}
    {pictures.length > 0 && <ul className="agent-images sent task-chat-images" aria-label="Картинки повідомлення">
      {pictures.map((file, index) => <li key={file.id}>
        <a href={url(file.id)} target="_blank" rel="noreferrer" onClick={onClick(index)} title={`${file.name} · ${fileSize(Number(file.size) || 0)} - відкрити`}>
          <img src={url(file.id)} alt={String(file.name || "картинка")} loading="lazy"
            width={file.width || undefined} height={file.height || undefined} />
        </a>
      </li>)}
    </ul>}
    {others.length > 0 && <ul className="task-chat-files" aria-label="Файли повідомлення">
      {others.map((file) => <li key={file.id}>
        <a href={url(file.id)} target="_blank" rel="noreferrer" title="Завантажити">📎 {file.name}</a> <span>{fileSize(Number(file.size) || 0)}</span>
      </li>)}
    </ul>}
  </>;
}

/** 0.10.0 (Aftertime 1.39.0): the attachments of the task (UF_TASK_WEBDAV_FILES), synchronized with each reading of the
 * card; Aftertime gives its kept copy (GET /plugins/devportal/tasks/{task}/attachments/{id}); the agent of the task gets
 * the same copies in its task folder. A file Aftertime could not keep shows why. */
export function TaskAttachments({ taskId, items, problem }: { taskId: number | string; items?: Row[]; problem?: string }) {
  if (!items?.length && !problem) return <p className="plugin-note">У задачі немає вкладень.</p>;
  const href = (id: number) => `${import.meta.env.VITE_API_URL || "/api/v1"}/plugins/devportal/tasks/${encodeURIComponent(String(taskId))}/attachments/${encodeURIComponent(String(id))}`;
  const kept = (items || []).filter((item) => item.stored);
  const failed = (items || []).filter((item) => !item.stored);
  return <div className="task-attachments" aria-label="Вкладення задачі">
    <ChatFiles files={kept} href={href} />
    {failed.length > 0 && <ul className="task-chat-files failed">
      {failed.map((item) => <li key={item.id} title={item.error || ""}>⚠ {item.name} <span>{item.error || "не збережено"}</span></li>)}
    </ul>}
    {problem && <p className="plugin-note">{problem}</p>}
  </div>;
}

/** 0.11.0: a quote of a reply in a message: who and when, the text quoted; a click shows the message quoted when it is in the chat. */
function ChatQuote({ quote }: { quote: Quote }) {
  const show = () => {
    const el = quote.message ? document.getElementById(`task-chat-msg-${quote.message}`) : null;
    if (!el) return;
    el.scrollIntoView({ block: "center", behavior: "smooth" });
    el.classList.add("flash");
    window.setTimeout(() => el.classList.remove("flash"), 1600);
  };
  return <blockquote className={`task-chat-quote ${quote.message ? "link" : ""}`} onClick={show}
    title={quote.message ? "Показати повідомлення" : undefined}>
    <b>{quote.author}{quote.date && <small> {quote.date}</small>}</b>
    <span>{bbText(quote.text)}</span>
  </blockquote>;
}

/** The text of a message: the quotes of replies as quotes, the rest as text (mentions - names, as in Bitrix24). */
export function MessageText({ text }: { text: string }) {
  return <>{splitQuotes(text).map((segment, index) => segment.kind === "quote"
    ? <ChatQuote key={index} quote={segment.quote} />
    : segment.text.trim() ? <div key={index} className="dev-task-text">{bbText(segment.text)}</div> : null)}</>;
}

const snippet = (text: string) => {
  const plain = bbText(leadingQuotes(text).body || text).replace(/\s+/g, " ").trim();
  return plain.length > 90 ? `${plain.slice(0, 90)}…` : plain || "[файл]";
};

export type ChatPerson = { id: number; name: string; icon?: string; position?: string };
export type SendOptions = { reply?: Row };

/** The chat of the task: messages oldest first with day separators, system lines as pills; the field to write below.
 * 0.11.0 (as in Bitrix24): «Відповісти» on each message (the answer goes with the quote), «Змінити» on one's own,
 * @ in the field opens the list of people to mention (participants and authors of the chat first, then a search). */
export function TaskChat({ comments, problem, loading, onSend, onRetry, onEdit, onDelete, ownerId, people = [], findPeople }: {
  comments: Row[]; problem?: string; loading: boolean; onSend: (text: string, options?: SendOptions) => Promise<unknown>; onRetry?: (key: string) => void;
  onEdit?: (item: Row, text: string) => Promise<unknown>; onDelete?: (item: Row) => Promise<unknown>; ownerId?: number; people?: ChatPerson[]; findPeople?: (query: string) => Promise<ChatPerson[]>;
}) {
  const list = useRef<HTMLDivElement | null>(null);
  const [text, setText] = useState(""), [sending, setSending] = useState(false), [error, setError] = useState("");
  const [reply, setReply] = useState<Row | null>(null), [editing, setEditing] = useState<{ item: Row; prefix: string; draft: string } | null>(null);
  const [mentions, setMentions] = useState<Mention[]>([]);
  const [suggest, setSuggest] = useState<{ query: string; start: number; index: number } | null>(null);
  const [found, setFound] = useState<ChatPerson[]>([]);
  // 0.12.0: deleting one's own message asks first (in Bitrix24 it cannot be brought back)
  const [removing, setRemoving] = useState<string | number | null>(null), [deleting, setDeleting] = useState(false);
  const remove = (item: Row) => {
    if (!onDelete || deleting) return;
    setDeleting(true);
    setError("");
    onDelete(item).then(() => { if (editing?.item.id === item.id) cancel(); if (reply?.id === item.id) setReply(null); setRemoving(null); })
      .catch((reason) => setError(String(reason?.message || reason))).finally(() => setDeleting(false));
  };
  const area = useRef<HTMLTextAreaElement | null>(null);
  useEffect(() => { const el = list.current; if (el) el.scrollTop = el.scrollHeight; }, [comments.length]);
  // 0.9.0: pictures come after the scroll to the end; a chat that was at its end stays there when one has loaded
  const atEnd = useRef(true);
  const keepEnd = () => { const el = list.current; if (el && atEnd.current) el.scrollTop = el.scrollHeight; };
  const watchEnd = () => { const el = list.current; if (el) atEnd.current = el.scrollHeight - el.scrollTop - el.clientHeight < 40; };
  useEffect(() => { const el = area.current; if (!el) return; el.style.height = "auto"; el.style.height = `${Math.min(el.scrollHeight, 140)}px`; }, [text]);
  // people known to the task: the participants and the authors of the chat
  const known: ChatPerson[] = [...people, ...comments.filter((item) => !item.system && item.author_id)
    .map((item) => ({ id: Number(item.author_id), name: String(item.author || ""), icon: item.avatar }))];
  const query = suggest?.query ?? "";
  useEffect(() => {
    setFound([]);
    if (!suggest || !findPeople || query.trim().length < 2) return;
    let alive = true;
    const timer = window.setTimeout(() => {
      findPeople(query.trim()).then((rows) => { if (alive) setFound(rows || []); }).catch(() => undefined);
    }, 250);
    return () => { alive = false; window.clearTimeout(timer); };
  }, [query, Boolean(suggest), findPeople]); // eslint-disable-line react-hooks/exhaustive-deps
  const choices = suggest ? matchPeople([...known, ...found], query) : [];
  const watchMention = (value: string, caret: number) => {
    const found = mentionQuery(value.slice(0, caret));
    setSuggest(found ? { ...found, index: 0 } : null);
  };
  const choose = (person: ChatPerson) => {
    if (!suggest) return;
    const el = area.current;
    const caret = el ? el.selectionStart : text.length;
    const next = `${text.slice(0, suggest.start)}${person.name} ${text.slice(caret)}`;
    const at = suggest.start + person.name.length + 1;
    setText(next);
    setMentions((items) => [...items.filter((item) => item.name !== person.name), { id: person.id, name: person.name }]);
    setSuggest(null);
    window.requestAnimationFrame(() => { if (el) { el.focus(); el.setSelectionRange(at, at); } });
  };
  const own = (item: Row) => !item.system && !item.deleted && (Boolean(item.outbox) || (Boolean(ownerId) && Number(item.author_id) === ownerId));
  const startReply = (item: Row) => { setEditing(null); setReply(item); area.current?.focus(); };
  const startEdit = (item: Row) => {
    const { prefix, body } = leadingQuotes(String(item.text || ""));
    const plain = fromMentions(body.trim());
    setReply(null);
    setEditing({ item, prefix, draft: text });
    setText(plain.text);
    setMentions(plain.mentions);
    window.requestAnimationFrame(() => { const el = area.current; if (el) { el.focus(); el.setSelectionRange(el.value.length, el.value.length); } });
  };
  const cancel = () => {
    if (editing) { setText(editing.draft); setEditing(null); setMentions([]); }
    setReply(null);
    setSuggest(null);
  };
  const send = () => {
    const value = text.trim();
    if (!value || sending) return;
    const message = toMentions(value, mentions);
    setSending(true);
    setError("");
    const done = editing && onEdit
      ? onEdit(editing.item, `${editing.prefix}${message}`).then(() => { setText(editing.draft); setEditing(null); })
      : onSend(message, reply ? { reply } : undefined).then(() => { setText(""); setReply(null); });
    done.then(() => setMentions([])).catch((reason) => setError(String(reason?.message || reason))).finally(() => setSending(false));
  };
  const key = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (suggest && choices.length) {
      if (event.key === "ArrowDown" || event.key === "ArrowUp") {
        event.preventDefault();
        const step = event.key === "ArrowDown" ? 1 : -1;
        setSuggest({ ...suggest, index: (suggest.index + step + choices.length) % choices.length });
        return;
      }
      if ((event.key === "Enter" || event.key === "Tab") && !event.nativeEvent.isComposing) {
        event.preventDefault();
        choose(choices[Math.min(suggest.index, choices.length - 1)]);
        return;
      }
    }
    if (event.key === "Escape") {
      if (suggest) { event.preventDefault(); setSuggest(null); return; }
      if (reply || editing) { event.preventDefault(); cancel(); return; }
    }
    if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) { event.preventDefault(); send(); }
  };
  let lastDay = "";
  return <section className="task-chat" aria-label="Повідомлення задачі">
    <div className="task-chat-list" ref={list} onScroll={watchEnd} onLoadCapture={keepEnd}>
      {problem && <p className="plugin-note">⚠ {problem}</p>}
      {loading && !comments.length && <p className="plugin-note">Завантаження…</p>}
      {!loading && !comments.length && !problem && <p className="plugin-note">Повідомлень ще немає.</p>}
      {comments.map((item) => {
        const label = dayLabel(item.date);
        const separator = label !== lastDay ? <div className="task-chat-day"><span>{label}</span></div> : null;
        lastDay = label;
        const mine = own(item);
        return <div key={item.id} className="task-chat-item" id={typeof item.id === "number" ? `task-chat-msg-${item.id}` : undefined}>
          {separator}
          {item.system
            ? <div className="task-chat-system"><span>{bbText(item.text)}</span><time>{clock(item.date)}</time></div>
            : <div className={`task-chat-message ${mine ? "mine" : ""} ${editing?.item.id === item.id ? "editing" : ""}`}>
              <PersonLink id={item.author_id} hint={item} className="person-avatar"><Avatar name={item.author || "?"} icon={item.avatar} id={item.author_id} size={32} /></PersonLink>
              <div className="task-chat-bubble">
                <PersonLink id={item.author_id} hint={item} className="person-name"><b style={{ color: `hsl(${hue(item.author_id || item.author)} 60% 62%)` }}>{item.author || `користувач ${item.author_id}`}</b></PersonLink>
                {(item.text || !item.files?.length) && <MessageText text={item.text} />}
                <ChatFiles files={item.files} />
                <time>{item.edited && <span className="task-chat-edited" title="Повідомлення змінено">змінено</span>}{clock(item.date)}{item.outbox && <OutboxTick item={item.outbox} onRetry={onRetry} />}</time>
                {!item.deleted && removing !== item.id && <span className="task-chat-actions" role="group" aria-label="Дії з повідомленням">
                  <button type="button" onClick={() => startReply(item)} title="Відповісти (з цитатою, як у Bitrix24)">↩ Відповісти</button>
                  {mine && onEdit && <button type="button" onClick={() => startEdit(item)} title="Змінити своє повідомлення">✎ Змінити</button>}
                  {mine && onDelete && <button type="button" className="danger" onClick={() => setRemoving(item.id)} title="Видалити своє повідомлення">🗑 Видалити</button>}
                </span>}
                {removing === item.id && <span className="task-chat-confirm" role="alertdialog" aria-label="Підтвердження видалення">
                  <span>{item.outbox?.status === "pending" ? "Не надсилати й прибрати повідомлення?" : "Видалити повідомлення в Bitrix24? Відновити його не можна."}</span>
                  <button type="button" className="danger" disabled={deleting} onClick={() => remove(item)}>{deleting ? "…" : "Видалити"}</button>
                  <button type="button" disabled={deleting} onClick={() => setRemoving(null)}>Скасувати</button>
                </span>}
              </div>
            </div>}
        </div>;
      })}
    </div>
    <form className="task-chat-compose" onSubmit={(event) => { event.preventDefault(); send(); }}>
      {(reply || editing) && <div className={`task-chat-context ${editing ? "edit" : "reply"}`}>
        <span className="task-chat-context-mark" aria-hidden="true">{editing ? "✎" : "↩"}</span>
        <span className="task-chat-context-text">
          <b>{editing ? "Редагування повідомлення" : `Відповідь: ${reply?.author || "повідомлення"}`}</b>
          <span>{snippet(String((editing?.item || reply)?.text || ""))}</span>
        </span>
        <button type="button" className="link" onClick={cancel} title="Скасувати (Esc)" aria-label="Скасувати">✕</button>
      </div>}
      {suggest && choices.length > 0 && <ul className="task-chat-mentions" role="listbox" aria-label="Кого згадати">
        {choices.map((person, index) => <li key={person.id} role="option" aria-selected={index === suggest.index}
          className={index === suggest.index ? "on" : ""} onMouseDown={(event) => { event.preventDefault(); choose(person); }}
          onMouseEnter={() => setSuggest({ ...suggest, index })}>
          <Avatar name={person.name} icon={person.icon} id={person.id} size={24} />
          <span><b>{person.name}</b>{person.position && <small>{person.position}</small>}</span>
        </li>)}
      </ul>}
      {suggest && !choices.length && query.trim().length >= 2 && <p className="task-chat-mentions empty plugin-note">Нікого не знайдено: «{query}»</p>}
      <textarea ref={area} rows={1} value={text} disabled={sending} aria-label="Повідомлення в задачу"
        placeholder={editing ? "Новий текст повідомлення…" : "Повідомлення в чат задачі… (@ - згадати людину)"}
        title="Enter - надіслати, Shift+Enter - новий рядок, @ - згадати людину, Esc - скасувати"
        onChange={(event) => { setText(event.target.value); watchMention(event.target.value, event.target.selectionStart); }}
        onClick={(event) => watchMention(event.currentTarget.value, event.currentTarget.selectionStart)}
        onBlur={() => window.setTimeout(() => setSuggest(null), 150)}
        onKeyDown={key} />
      <button type="submit" className="task-chat-send" disabled={!text.trim() || sending} title={editing ? "Зберегти (Enter)" : "Надіслати (Enter)"} aria-label={editing ? "Зберегти" : "Надіслати"}>
        {editing
          ? <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><path d="M3 8.5 6.5 12 13 4.5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /></svg>
          : <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><path d="M2 8 14 2l-3 12-3-5z M8 9l6-7" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" /></svg>}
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
