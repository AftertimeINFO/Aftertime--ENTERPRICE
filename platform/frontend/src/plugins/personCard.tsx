import { createContext, type ReactNode, useCallback, useContext, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { Row } from "../api";
import { pluginGet } from "./pluginApi";

/**
 * devportal 0.5.0 (Aftertime 1.26.0): the card of a person of Bitrix24 - a window that slides in from the left over
 * the page of the tab and closes with ✕, Esc or a click beside it. Opened by a click on an author in the chat of a
 * task or on a participant. Read from Bitrix24 (im.user.get, im.department.get); nothing is written.
 */

type Open = (id: number, hint?: Row) => void;
const PersonContext = createContext<Open | null>(null);

/** Gives the components inside a way to open the card of a person; renders the card itself. */
export function PersonCardHost({ children }: { children: ReactNode }) {
  const [person, setPerson] = useState<{ id: number; hint?: Row } | null>(null);
  const anchor = useRef<HTMLSpanElement | null>(null);
  const [root, setRoot] = useState<HTMLElement | null>(null);
  const open = useCallback<Open>((id, hint) => {
    if (!id) return;
    // the window lies over the page of the tab it was opened in (the agent tab or the section), not over the whole window
    setRoot((anchor.current?.closest(".app-tab-page, .dev-section") as HTMLElement | null) || document.body);
    setPerson({ id, hint });
  }, []);
  return <PersonContext.Provider value={open}>
    <span ref={anchor} hidden />
    {children}
    {person && root && createPortal(<PersonCard key={person.id} id={person.id} hint={person.hint} fixed={root === document.body}
      onClose={() => setPerson(null)} />, root)}
  </PersonContext.Provider>;
}

export function usePersonCard(): Open | null {
  return useContext(PersonContext);
}

/** A name (or an avatar) that opens the card of the person; plain text where there is no host. */
export function PersonLink({ id, hint, children, className = "" }: { id?: number; hint?: Row; children: ReactNode; className?: string }) {
  const open = usePersonCard();
  if (!open || !id) return <span className={className}>{children}</span>;
  return <button type="button" className={`person-link ${className}`} title="Картка людини" onClick={(event) => { event.stopPropagation(); open(id, hint); }}>{children}</button>;
}

const STATUS: Record<string, string> = { online: "у мережі", away: "відійшов", dnd: "не турбувати", break: "перерва", offline: "не в мережі" };
const at = (value?: string | null) => value ? new Date(value).toLocaleString("uk-UA", { day: "2-digit", month: "long", hour: "2-digit", minute: "2-digit" }) : "";
const phone = (value: string) => value.replace(/^(\d{3})(\d{2})(\d{3})(\d{2})(\d{2})$/, "+$1 $2 $3 $4 $5");

function PersonCard({ id, hint, fixed, onClose }: { id: number; hint?: Row; fixed: boolean; onClose: () => void }) {
  const [data, setData] = useState<Row | null>(null), [problem, setProblem] = useState("");
  const [shown, setShown] = useState(false);
  const panel = useRef<HTMLElement | null>(null);
  useEffect(() => {
    pluginGet("devportal")<Row>(`/people/${id}`).then(setData).catch((error) => setProblem(String(error.message || error)));
  }, [id]);
  useEffect(() => { const frame = requestAnimationFrame(() => setShown(true)); return () => cancelAnimationFrame(frame); }, []);
  const close = useCallback(() => { setShown(false); window.setTimeout(onClose, 180); }, [onClose]);
  useEffect(() => {
    const key = (event: KeyboardEvent) => { if (event.key === "Escape") close(); };
    window.addEventListener("keydown", key);
    panel.current?.focus();
    return () => window.removeEventListener("keydown", key);
  }, [close]);
  const person: Row = data || { name: hint?.name || hint?.author || "", avatar: hint?.icon || hint?.avatar || "", work_position: hint?.position || "" };
  const phones: [string, string][] = Object.entries(person.phones || {}).filter(([, value]) => value).map(([key, value]) => [key, String(value)]);
  const PHONE_TITLES: Record<string, string> = { personal_mobile: "мобільний", work_phone: "робочий", personal_phone: "особистий", inner_phone: "внутрішній" };
  return <div className={`person-overlay ${shown ? "shown" : ""} ${fixed ? "fixed" : ""}`} onMouseDown={(event) => { if (event.target === event.currentTarget) close(); }}>
    <aside className="person-card" role="dialog" aria-modal="true" aria-label={`Картка: ${person.name || id}`} tabIndex={-1} ref={panel}>
      <header>
        <b>Співробітник</b>
        <span className="spacer" />
        {data?.url && <a className="b24-link" href={data.url} target="_blank" rel="noreferrer" title="Профіль у Bitrix24" aria-label="Профіль у Bitrix24">↗</a>}
        <button className="link close" onClick={close} title="Закрити (Esc)" aria-label="Закрити картку">✕</button>
      </header>
      <div className="person-hero">
        {person.avatar ? <img src={person.avatar} alt="" width={88} height={88} /> : <span className="person-letters" style={{ background: person.color || "#2c5a45" }}>{(person.name || "?").split(/\s+/).map((part: string) => part[0]).slice(0, 2).join("")}</span>}
        <div>
          <h3>{person.name || `Користувач ${id}`}</h3>
          {person.work_position && <p>{person.work_position}</p>}
          {data && <p className={`person-status ${data.status || ""}`}><i aria-hidden="true" />{data.absent ? "відсутній" : STATUS[data.status] || data.status || ""}
            {data.last_activity_date && data.status !== "online" ? ` · був ${at(data.last_activity_date)}` : ""}</p>}
        </div>
      </div>
      {problem && <p className="plugin-problem"><span>{problem}</span></p>}
      {!data && !problem && <p className="plugin-note">Завантаження…</p>}
      {data && <dl className="task-params person-facts">
        {(data.departments || []).map((item: Row) => <div key={item.id}><dt>Підрозділ</dt><dd>{item.full_name || item.name}
          {item.manager && <small> · керівник <PersonLink id={item.manager.id}>{item.manager.name}</PersonLink></small>}</dd></div>)}
        {data.email && <div><dt>Пошта</dt><dd><a href={`mailto:${data.email}`}>{data.email}</a></dd></div>}
        {phones.map(([key, value]) => <div key={key}><dt>Телефон ({PHONE_TITLES[key] || key})</dt><dd><a href={`tel:+${value.replace(/\D/g, "")}`}>{phone(value)}</a></dd></div>)}
        {data.birthday && <div><dt>День народження</dt><dd>{data.birthday.split("-").join(".")}</dd></div>}
        <div><dt>ID у Bitrix24</dt><dd>{id}</dd></div>
      </dl>}
    </aside>
  </div>;
}
