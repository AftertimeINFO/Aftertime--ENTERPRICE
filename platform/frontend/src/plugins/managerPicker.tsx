import { type KeyboardEvent, useEffect, useId, useMemo, useRef, useState } from "react";
import { Avatar } from "./taskCard";

/** devportal 0.15.0 (Aftertime 1.52.0): the choice of managers for the rating by managers. The heads of the
 * departments of Bitrix24 (``GET /structure``); several can be chosen, a top manager brings all the people of the
 * departments below him. Empty - the people of «ID виконавців». */

export type Manager = { id: number; name: string; people: number; departments: { id: number; name: string; full_name: string }[] };

const words = (value: string) => value.toLowerCase().split(/[\s/,.()«»"-]+/).filter(Boolean);
/** A manager matches when every word typed starts a word of his name or of a department he heads. */
export function matchManagers(managers: Manager[], query: string): Manager[] {
  const typed = words(query);
  if (!typed.length) return managers;
  return managers.filter((item) => {
    const own = words(`${item.name} ${item.departments.map((dep) => dep.name).join(" ")}`);
    return typed.every((part) => own.some((word) => word.startsWith(part)));
  });
}

export function ManagerPicker({ value, onChange, load, disabled }: {
  value: Manager[]; onChange: (managers: Manager[]) => void; load: () => Promise<Manager[]>; disabled?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [managers, setManagers] = useState<Manager[] | null>(null);
  const [problem, setProblem] = useState("");
  const [loading, setLoading] = useState(false);
  const [index, setIndex] = useState(0);
  const box = useRef<HTMLDivElement>(null), field = useRef<HTMLInputElement>(null), list = useRef<HTMLUListElement>(null);
  const listId = useId();
  const chosen = useMemo(() => new Set(value.map((item) => item.id)), [value]);

  useEffect(() => { // the structure is read on the first opening (Bitrix24 is asked once an hour)
    if (!open || managers || loading) return;
    setLoading(true);
    setProblem("");
    load().then((rows) => setManagers(rows || [])).catch((error) => setProblem(String(error?.message || error))).finally(() => setLoading(false));
  }, [open, managers, loading, load]);

  useEffect(() => {
    if (!open) return;
    const away = (event: MouseEvent) => { if (box.current && !box.current.contains(event.target as Node)) setOpen(false); };
    document.addEventListener("mousedown", away);
    return () => document.removeEventListener("mousedown", away);
  }, [open]);

  const options = useMemo(() => {
    const found = matchManagers(managers || [], query);
    return [...found.filter((item) => chosen.has(item.id)), ...found.filter((item) => !chosen.has(item.id))];
  }, [managers, query, chosen]);
  useEffect(() => { setIndex(0); }, [query]);
  useEffect(() => { list.current?.querySelector<HTMLElement>(`[data-index="${index}"]`)?.scrollIntoView({ block: "nearest" }); }, [index]);

  function toggle(item: Manager | undefined) {
    if (!item) return;
    onChange(chosen.has(item.id) ? value.filter((one) => one.id !== item.id) : [...value, item]);
  }
  function keys(event: KeyboardEvent) {
    if (event.key === "ArrowDown") { event.preventDefault(); setIndex((at) => Math.min(options.length - 1, at + 1)); }
    else if (event.key === "ArrowUp") { event.preventDefault(); setIndex((at) => Math.max(0, at - 1)); }
    else if (event.key === "Enter" || (event.key === " " && !query)) { event.preventDefault(); toggle(options[index]); }
    else if (event.key === "Escape") { event.preventDefault(); setOpen(false); }
    else if (event.key === "Tab") setOpen(false);
  }
  function show() {
    if (disabled) return;
    setQuery("");
    setOpen(true);
    window.requestAnimationFrame(() => field.current?.focus());
  }

  const title = value.length === 0 ? "Перелік плагіна" : value.length === 1 ? value[0].name || `Керівник ${value[0].id}`
    : `${value[0].name || value[0].id} і ще ${value.length - 1}`;
  return <div className="person-picker manager-picker" ref={box}>
    <button type="button" className="person-picker-button" onClick={() => (open ? setOpen(false) : show())} disabled={disabled}
      aria-haspopup="listbox" aria-expanded={open} title="Керівники: рахуються всі їхні підлеглі (і підлеглі підлеглих)">
      {value.length === 1 ? <Avatar name={value[0].name} id={value[0].id} size={20} /> : <span className="person-picker-all small" aria-hidden="true">⌂</span>}
      <span className="person-picker-name">{title}</span>
      <span className="person-picker-caret" aria-hidden="true">▾</span>
    </button>
    {open && <div className="person-picker-pop">
      <input ref={field} type="search" value={query} onChange={(event) => setQuery(event.target.value)} onKeyDown={keys}
        placeholder="Керівник або відділ…" aria-label="Пошук керівника" role="combobox" aria-expanded="true" aria-controls={listId}
        aria-activedescendant={options[index] ? `${listId}-${options[index].id}` : undefined} autoComplete="off" />
      {value.length > 0 && <div className="manager-picker-actions">
        <span>Вибрано {value.length} · рахуються всі підлеглі</span>
        <button type="button" className="link" onClick={() => onChange([])}>Очистити (перелік плагіна)</button>
      </div>}
      <ul ref={list} id={listId} role="listbox" aria-label="Керівники" aria-multiselectable="true">
        {options.map((item, at) => {
          const on = chosen.has(item.id);
          return <li key={item.id} id={`${listId}-${item.id}`} data-index={at} role="option" aria-selected={on}
            className={`${at === index ? "on" : ""}${on ? " chosen" : ""}`}
            onMouseEnter={() => setIndex(at)} onMouseDown={(event) => event.preventDefault()} onClick={() => toggle(item)}>
            <input type="checkbox" checked={on} readOnly tabIndex={-1} aria-hidden="true" />
            <Avatar name={item.name} id={item.id} size={26} />
            <span><b>{item.name || `Користувач ${item.id}`}</b>
              <small title={item.departments.map((dep) => dep.full_name).join("\n")}>{item.departments.map((dep) => dep.name).join(", ")} · {item.people} ос.</small></span>
          </li>;
        })}
      </ul>
      {loading && <p className="person-picker-note">Структура компанії з Bitrix24…</p>}
      {problem && <p className="person-picker-note problem" role="alert">Структуру не отримано: {problem}</p>}
      {managers && !options.length && <p className="person-picker-note">Нікого не знайдено{query ? `: «${query}»` : ""}</p>}
    </div>}
  </div>;
}
