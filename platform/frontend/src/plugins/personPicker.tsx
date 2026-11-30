import { type KeyboardEvent, type ReactNode, useEffect, useId, useMemo, useRef, useState } from "react";
import { Avatar, type ChatPerson } from "./taskCard";
import { matchPeople } from "./taskChatText";

/** devportal 0.14.0 (Aftertime 1.50.0): the choice of a person as in Bitrix24 - a drop-down list with a search.
 * The people of «ID виконавців» go first (filtered as you type), from two letters - the employees of the portal
 * (``GET /people?q=``, im.search.user.list). ``null`` - all the people of the list. */

type Option = { key: string; person: ChatPerson | null; group: "all" | "team" | "portal" };

export function PersonPicker({ team, value, onChange, find, disabled }: {
  team: ChatPerson[]; value: ChatPerson | null; onChange: (person: ChatPerson | null) => void;
  find: (query: string) => Promise<ChatPerson[]>; disabled?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [found, setFound] = useState<ChatPerson[]>([]);
  const [searching, setSearching] = useState(false);
  const [problem, setProblem] = useState("");
  const [index, setIndex] = useState(0);
  const box = useRef<HTMLDivElement>(null), field = useRef<HTMLInputElement>(null), list = useRef<HTMLUListElement>(null);
  const listId = useId();
  const text = query.trim();

  useEffect(() => { // the search of the portal, 250 ms after the last letter
    setFound([]);
    setProblem("");
    if (!open || text.length < 2) { setSearching(false); return; }
    let alive = true;
    setSearching(true);
    const timer = window.setTimeout(() => {
      find(text).then((rows) => { if (alive) setFound(rows || []); })
        .catch((error) => { if (alive) setProblem(String(error?.message || error)); })
        .finally(() => { if (alive) setSearching(false); });
    }, 250);
    return () => { alive = false; window.clearTimeout(timer); };
  }, [text, open, find]);

  useEffect(() => { // a click outside closes the list
    if (!open) return;
    const away = (event: MouseEvent) => { if (box.current && !box.current.contains(event.target as Node)) close(false); };
    document.addEventListener("mousedown", away);
    return () => document.removeEventListener("mousedown", away);
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  const options = useMemo<Option[]>(() => {
    const ownIds = new Set(team.map((item) => item.id));
    const mine = text ? matchPeople(team, text, 50) : team;
    const portal = found.filter((item) => item.id && !ownIds.has(item.id));
    return [
      ...(text ? [] : [{ key: "all", person: null, group: "all" as const }]),
      ...mine.map((person) => ({ key: `t${person.id}`, person, group: "team" as const })),
      ...portal.map((person) => ({ key: `p${person.id}`, person, group: "portal" as const })),
    ];
  }, [team, found, text]);

  useEffect(() => { setIndex(0); }, [text, found.length]);
  useEffect(() => { list.current?.querySelector<HTMLElement>(`[data-index="${index}"]`)?.scrollIntoView({ block: "nearest" }); }, [index]);

  function show() {
    if (disabled) return;
    setQuery("");
    setOpen(true);
    const at = value ? options.findIndex((item) => item.person?.id === value.id) : 0;
    setIndex(Math.max(0, at));
    window.requestAnimationFrame(() => field.current?.focus());
  }
  function close(focus = true) {
    setOpen(false);
    setQuery("");
    if (focus) window.requestAnimationFrame(() => box.current?.querySelector<HTMLButtonElement>(".person-picker-button")?.focus());
  }
  function pick(option: Option | undefined) {
    if (!option) return;
    onChange(option.person);
    close();
  }
  function keys(event: KeyboardEvent) {
    if (event.key === "ArrowDown") { event.preventDefault(); setIndex((at) => Math.min(options.length - 1, at + 1)); }
    else if (event.key === "ArrowUp") { event.preventDefault(); setIndex((at) => Math.max(0, at - 1)); }
    else if (event.key === "Enter") { event.preventDefault(); pick(options[index]); }
    else if (event.key === "Escape") { event.preventDefault(); close(); }
    else if (event.key === "Tab") close(false);
  }

  const allTitle = `Усі виконавці${team.length ? ` (${team.length})` : ""}`;
  const heading = (option: Option, at: number) => {
    const before = options[at - 1];
    if (option.group === "team" && before?.group !== "team" && text) return <li className="person-picker-head" role="presentation">Перелік виконавців</li>;
    if (option.group === "portal" && before?.group !== "portal") return <li className="person-picker-head" role="presentation">Співробітники порталу</li>;
    return null;
  };

  return <div className="person-picker" ref={box}>
    <button type="button" className="person-picker-button" onClick={() => (open ? close() : show())} disabled={disabled}
      aria-haspopup="listbox" aria-expanded={open} title="Вибрати особу: пошук по співробітниках Bitrix24">
      {value ? <><Avatar name={value.name} icon={value.icon} id={value.id} size={20} /><span className="person-picker-name">{value.name}</span></>
        : <span className="person-picker-name">{allTitle}</span>}
      <span className="person-picker-caret" aria-hidden="true">▾</span>
    </button>
    {open && <div className="person-picker-pop">
      <input ref={field} type="search" value={query} onChange={(event) => setQuery(event.target.value)} onKeyDown={keys}
        placeholder="Пошук співробітника…" aria-label="Пошук співробітника" role="combobox" aria-expanded="true"
        aria-controls={listId} aria-activedescendant={options[index] ? `${listId}-${options[index].key}` : undefined} autoComplete="off" />
      <ul ref={list} id={listId} role="listbox" aria-label="Особа">
        {options.map((option, at) => <FragmentRow key={option.key} head={heading(option, at)}>
          <li id={`${listId}-${option.key}`} data-index={at} role="option" aria-selected={at === index}
            className={`${at === index ? "on" : ""}${(option.person?.id ?? null) === (value?.id ?? null) ? " chosen" : ""}`}
            onMouseEnter={() => setIndex(at)} onMouseDown={(event) => event.preventDefault()} onClick={() => pick(option)}>
            {option.person
              ? <><Avatar name={option.person.name} icon={option.person.icon} id={option.person.id} size={26} />
                <span><b>{option.person.name || `Користувач ${option.person.id}`}</b>{option.person.position && <small>{option.person.position}</small>}</span></>
              : <><span className="person-picker-all" aria-hidden="true">∑</span><span><b>{allTitle}</b><small>уся команда з налаштувань плагіна</small></span></>}
            {(option.person?.id ?? null) === (value?.id ?? null) && <span className="person-picker-tick" aria-hidden="true">✓</span>}
          </li>
        </FragmentRow>)}
      </ul>
      {text.length === 1 && <p className="person-picker-note">Ще одна літера - і пошук по всіх співробітниках порталу</p>}
      {searching && <p className="person-picker-note">Пошук у Bitrix24…</p>}
      {problem && <p className="person-picker-note problem" role="alert">Пошук не вдався: {problem}</p>}
      {!searching && !problem && text.length >= 2 && !options.length && <p className="person-picker-note">Нікого не знайдено: «{text}»</p>}
    </div>}
  </div>;
}

function FragmentRow({ head, children }: { head: ReactNode; children: ReactNode }) {
  return <>{head}{children}</>;
}
