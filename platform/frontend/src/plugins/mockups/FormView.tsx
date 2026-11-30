import { useState, type CSSProperties, type MouseEvent, type ReactNode } from "react";
import type { El, MockSession } from "./runtime";

/**
 * A form of a mockup v2 drawn in the look of 1C «Таксі» (plugin «Макети інтерфейсу», mockups 0.2.0).
 * Everything goes through the session (runtime.ts): visibility, values, options, rows, conditional appearance, events -
 * so the picture is exactly what the scenarios check. ``marks`` shows what the task changes over the real form.
 */
type Props = { session: MockSession; onChange: () => void; marks?: boolean; showRemoved?: boolean; selected?: string | null; onSelect?: (name: string) => void;
  /** 0.4.0: the element the scenario being played acts on now */
  playing?: string | null };

/** 0.4.0: layout of the real form (.form of EDT): width/height in characters/lines, stretch, title place, colors, picture. */
type Layout = { width?: number; height?: number; stretch?: boolean; titleLocation?: string; disabled?: boolean; readOnly?: boolean;
  representation?: string; showTitle?: boolean; picture?: string; backColor?: string; textColor?: string; titleTextColor?: string;
  borderColor?: string; bold?: boolean; fontSize?: number; align?: string };
const CHAR = 8;   // px of one character of width in 1C «Таксі» (font 10 pt)
const LINE = 24;  // px of one line of height
export const layoutOf = (el: El): Layout => (el.layout && typeof el.layout === "object" ? el.layout : {}) as Layout;
const color = (value?: string) => (value && !value.startsWith("style:") ? value : undefined);
export const pictureUrl = (name: string) => `/api/v1/plugins/mockups/pictures/${encodeURIComponent(name)}`;

/** Flex of an element inside a horizontal group: a stretched one takes the free width, the rest - by content or width. */
function rowStyle(el: El): CSSProperties {
  const lay = layoutOf(el);
  const width = Number(el.width) || lay.width;
  if (lay.stretch) return { flex: "1 1 0", minWidth: width ? Math.min(width * CHAR, 160) : 0 };
  // a usual group of 1C stretches with the window («Таксі»): its width is the least one, not a fixed one
  if (el.kind === "group" || el.kind === "pages") return { flex: "1 1 auto", ...(width ? { minWidth: Math.min(width * CHAR, 400) } : {}) };
  return { flex: "0 1 auto", ...(width ? { minWidth: Math.min(width * CHAR, 400) } : {}) };
}

const MARK_TITLE: Record<string, string> = { added: "нове", modified: "змінене", moved: "перенесене", removed: "прибрати" };

export function FormView(props: Props) {
  const { session } = props;
  const form = session.current;
  if (!form) return <p className="mockup-note">У макеті немає форм.</p>;
  const title = String(session.mock(form.title) ?? form.id);
  return <div className="mf-window" role="region" aria-label={`Форма макета «${title}»`}>
    <div className="mf-titlebar">
      <span className="mf-title">{title}</span>
      <span className="mf-win-buttons" aria-hidden="true">{session.stack.length ? "← " : ""}⋮ ▢ ✕</span>
    </div>
    {session.message && <div className="mf-message" role="status">{session.message}<button type="button" onClick={() => { session.message = null; props.onChange(); }}>OK</button></div>}
    <div className="mf-body"><Stack items={form.children} {...props} /></div>
    {session.pending && <NumberDialog key={`${session.pending.key}|${session.pending.title}`} {...props} />}
  </div>;
}

/** 0.5.0: the standard number input of 1C (ПоказатьВводЧисла) over the form: title, number, OK / Скасувати. */
function NumberDialog({ session, onChange }: Props) {
  const ask = session.pending!;
  const [text, setText] = useState(ask.value ? String(ask.value) : "");
  const [error, setError] = useState<string | null>(null);
  const answer = (value: any) => {
    try { session.answer(value); setError(null); onChange(); }
    catch (err: any) { setError(err.message); }
  };
  return <div className="mf-dialog-back">
    <div className="mf-dialog" role="dialog" aria-label={ask.title}>
      <div className="mf-titlebar"><span className="mf-title">{ask.title || "Введіть число"}</span><span className="mf-win-buttons" aria-hidden="true">✕</span></div>
      <div className="mf-dialog-body">
        <input className="mf-dialog-input" type="text" inputMode="decimal" autoFocus value={text}
          onChange={(event) => setText(event.target.value)}
          onKeyDown={(event) => { if (event.key === "Enter") answer(text); if (event.key === "Escape") answer(null); }} />
        {error && <div className="mf-dialog-error">{error}</div>}
        <div className="mf-dialog-buttons">
          <button type="button" className="mf-btn default" onClick={() => answer(text)}>OK</button>
          <button type="button" className="mf-btn" onClick={() => answer(null)}>Скасувати</button>
        </div>
      </div>
    </div>
  </div>;
}

function marked(el: El, props: Props): string {
  const parts: string[] = [];
  if (props.marks && el._mark && el._mark !== "base") parts.push(`mk mk-${el._mark}`);
  if (props.selected && props.selected === el.name) parts.push("mk-selected");
  if (props.playing && props.playing === el.name) parts.push("mk-playing");
  return parts.join(" ");
}

function Mark({ el, props }: { el: El; props: Props }) {
  if (!props.marks || !el._mark || el._mark === "base") return null;
  const was = el._was ? Object.entries(el._was).map(([key, value]) => `${key}: ${value ?? "—"}`).join(", ") : "";
  return <span className={`mk-chip mk-chip-${el._mark}`} title={`${MARK_TITLE[el._mark]}: ${el.name}${was ? ` (було ${was})` : ""}`}>{el._mark === "added" ? "+" : el._mark === "removed" ? "−" : el._mark === "moved" ? "↷" : "~"}</span>;
}

function visibleChildren(items: El[] | undefined, props: Props): El[] {
  return (items || []).filter((item) => props.session.shown(item) || (props.showRemoved && item._mark === "removed"));
}

/** Elements one under another: titles of fields share a column. */
function Stack({ items, ...props }: Props & { items: El[] | undefined }) {
  return <div className="mf-items">{visibleChildren(items, props).map((item) => <Item key={item.name} el={item} {...props} />)}</div>;
}

function Item({ el, ...props }: Props & { el: El }): ReactNode {
  const { session } = props;
  const cls = `${marked(el, props)} ${el._mark === "removed" ? "mk-removed-el" : ""}`;
  const select = (event: MouseEvent) => { if (props.onSelect && event.altKey) { event.stopPropagation(); props.onSelect(el.name); } };
  const wrap = (node: ReactNode, span = true) => <div className={`${span ? "mf-span" : ""} ${cls}`} onClickCapture={select} data-name={el.name}>{node}<Mark el={el} props={props} /></div>;
  switch (el.kind) {
    case "commandBar": return wrap(<div className="mf-commandbar">{visibleChildren(el.children, props).map((item) => <BarItem key={item.name} el={item} {...props} />)}<span className="mf-more">Ще ▾</span></div>);
    case "button": case "popup": case "buttonGroup": return <div className={`mf-span ${marked(el, props)}`} data-name={el.name}><div className={`mf-commandbar plain ${layoutOf(el).stretch ? "stretch" : ""}`}><BarItem el={el} {...props} /></div></div>;
    case "group": return wrap(<Group el={el} {...props} />);
    case "pages": return wrap(<Pages el={el} {...props} />);
    case "page": return wrap(<Stack items={el.children} {...props} />);
    case "table": return wrap(<Table el={el} {...props} />);
    case "decoration": {
      const look = session.appearance(el, { value: session.label(el) }, session.label(el));
      return wrap(<div className={`mf-label ${styleClass(look.styles)}`}>{look.text}{look.badge && <em className="mf-badge">{look.badge}</em>}</div>);
    }
    case "field": return <Field el={el} cls={cls} {...props} />;
    default: return wrap(<div className="mf-unknown">{el.kind} {el.name}{el.title ? `: ${el.title}` : ""}</div>);
  }
}

function styleClass(styles: string[]): string { return styles.map((style) => `st-${style}`).join(" "); }

function BarItem({ el, ...props }: Props & { el: El }) {
  const { session } = props;
  const [open, setOpen] = useState(false);
  if (!session.shown(el) && !(props.showRemoved && el._mark === "removed")) return null;
  const cls = marked(el, props);
  if (el.kind === "buttonGroup") return <>{visibleChildren(el.children, props).length > 0 && <span className="mf-sep" />}{visibleChildren(el.children, props).map((item) => <BarItem key={item.name} el={item} {...props} />)}</>;
  if (el.kind === "popup") return <span className={`mf-submenu ${cls}`}>
    <button type="button" className="mf-btn" onClick={() => setOpen(!open)}>{el.title || el.name} <span className="mf-arrow">▾</span></button>
    <Mark el={el} props={props} />
    {open && <div className="mf-menu" role="menu" onMouseLeave={() => setOpen(false)}>
      {(el.children || []).length ? visibleChildren(el.children, props).map((item) => <MenuItem key={item.name} el={item} {...props} close={() => setOpen(false)} />)
        : <div className="mf-menu-item muted">(команди додає 1С)</div>}
    </div>}
  </span>;
  return <span className={`${cls} ${layoutOf(el).stretch ? "mf-stretch" : ""}`} data-name={el.name}><ButtonEl el={el} {...props} /><Mark el={el} props={props} /></span>;
}

function MenuItem({ el, close, ...props }: Props & { el: El; close: () => void }) {
  if (el.kind === "buttonGroup") return <>{(el.children || []).length > 0 && <hr />}{visibleChildren(el.children, props).map((item) => <MenuItem key={item.name} el={item} close={close} {...props} />)}</>;
  return <div className="mf-menu-item" onClick={() => { close(); click(props, el.name); }}>{props.session.label(el) || el.name}</div>;
}

function click(props: Props, name: string) {
  try { props.session.click(name); } catch (error: any) { props.session.log.push(`⚠ ${error.message}`); }
  props.onChange();
}

function ButtonEl({ el, ...props }: Props & { el: El }) {
  const { session } = props;
  const lay = layoutOf(el);
  const look = session.appearance(el, {}, session.label(el) || el.name);
  const isDefault = el.default || el.isDefault || /ПровестиИЗакрыть|ЗаписатьИЗакрыть/.test(String(el.command || ""));
  const style: CSSProperties = {};
  if (lay.height && lay.height > 1) style.height = lay.height * LINE;
  if (lay.stretch) style.width = "100%";
  else if (Number(el.width) || lay.width) style.minWidth = (Number(el.width) || lay.width || 0) * CHAR;
  if (color(lay.backColor)) style.background = color(lay.backColor);
  if (color(lay.textColor)) style.color = color(lay.textColor);
  if (lay.bold) style.fontWeight = "bold";
  const onlyPicture = !!lay.picture && lay.representation === "Picture";
  const picture = lay.picture && lay.representation !== "Text"
    ? <img className="mf-btn-pic" src={pictureUrl(lay.picture)} alt="" onError={(event) => { event.currentTarget.style.display = "none"; }} /> : null;
  return <button type="button" className={`mf-btn ${isDefault ? "default" : ""} ${lay.height && lay.height > 1 ? "tall" : ""} ${onlyPicture ? "pic-only" : ""} ${styleClass(look.styles)}`} style={style}
    disabled={session.disabled(el)} onClick={() => click(props, el.name)} title={onlyPicture ? `${look.text}${el.command ? ` (команда ${el.command})` : ""}` : el.command ? `Команда ${el.command}` : undefined}>
    {picture}{!onlyPicture && look.text}{look.badge && <em className="mf-badge">{look.badge}</em>}
  </button>;
}

function Group({ el, ...props }: Props & { el: El }) {
  const [open, setOpen] = useState(el.look !== "collapsed");
  const horizontal = el.grouping === "horizontal" || el.grouping === "alwaysHorizontal";
  const items = visibleChildren(el.children, props);
  const title = el.title && el.look && el.look !== "none" ? (el.look === "collapsible" || el.look === "collapsed"
    ? <button type="button" className="mf-group-title collapsible" onClick={() => setOpen(!open)}>{open ? "▾" : "▸"} {el.title}</button>
    : <div className="mf-group-title">{el.title}</div>) : null;
  const lay = layoutOf(el);
  // the width of the mockup itself is fixed; the one of the real form (layout) is the least width, the group stretches
  const style: CSSProperties = el.width ? { width: `${Number(el.width) * CHAR}px`, minWidth: `${Number(el.width) * CHAR}px` }
    : lay.width ? { minWidth: `${Math.min(lay.width * CHAR, 400)}px` } : {};
  if (color(lay.backColor)) style.background = color(lay.backColor);
  const separated = lay.representation === "NormalSeparation" || lay.representation === "StrongSeparation" ? "look-strong" : "";
  return <div className={`mf-group look-${el.look || "none"} ${separated} ${lay.disabled ? "mf-dis" : ""}`} style={style}>
    {title}
    {open && (horizontal
      ? <div className={`mf-row ${el.grouping === "alwaysHorizontal" ? "always" : ""}`}>{items.map((item) => <div key={item.name} className="mf-row-item" style={rowStyle(item)}><Stack items={[item]} {...props} /></div>)}</div>
      : <Stack items={el.children} {...props} />)}
  </div>;
}

/** 0.5.0: conditional appearance of a page colors its tab (e.g. availability of the recommended size). */
function tabLook(page: El, props: Props): string {
  return props.session.appearance(page, {}, String(page.title || page.name)).styles.map((style) => `st-${style}`).join(" ");
}

function Pages({ el, ...props }: Props & { el: El }) {
  const pages = visibleChildren(el.children, props);
  const [active, setActive] = useState(0);
  const page = pages[Math.min(active, pages.length - 1)];
  return <div className="mf-pages">
    <div className="mf-tabs" role="tablist">{pages.map((item, index) => <button type="button" role="tab" aria-selected={index === active} key={item.name}
      className={`${index === active ? "on" : ""} ${marked(item, props)} ${tabLook(item, props)}`} onClick={() => setActive(index)}>{item.title || item.name}<Mark el={item} props={props} /></button>)}</div>
    <div className="mf-page">{page && <Stack items={page.children} {...props} />}</div>
  </div>;
}

function Field({ el, cls, ...props }: Props & { el: El; cls: string }) {
  const { session } = props;
  const value = session.value(el);
  const lay = layoutOf(el);
  const title = el.title ?? "";
  // 0.4.0: as in 1C - no title when the title place is «None», the title above the field when «Top»
  const titled = (node: ReactNode) => lay.titleLocation === "None" || (lay.titleLocation === "Top" && !title)
    ? <div className={`mf-span mf-field-value ${cls}`} data-name={el.name}>{node}<Mark el={el} props={props} /></div>
    : lay.titleLocation === "Top"
      ? <div className={`mf-span ${cls}`} data-name={el.name}><div className="mf-field-title">{title}</div><div className="mf-field-value">{node}<Mark el={el} props={props} /></div></div>
      : <>
        <div className={`mf-field-title ${cls}`}>{title ? `${title}:` : ""}</div>
        <div className={`mf-field-value ${cls}`} data-name={el.name}>{node}<Mark el={el} props={props} /></div>
      </>;
  if (el.field === "radio") {
    const options = session.options(el);
    const pick = (next: any) => { try { session.change(el.name, next); } catch (error: any) { session.log.push(`⚠ ${error.message}`); } props.onChange(); };
    const look = el.look || "radio";
    const node = <span className={`mf-${look === "chips" ? "chips" : look === "tumbler" ? "tumbler" : "radio"}`}>{options.map((option) =>
      <button type="button" key={String(option.value)} className={`${option.value === value ? "on" : ""} ${option.style ? `st-${option.style}` : ""}`} onClick={() => pick(option.value)}>
        {look === "radio" && <span className="mf-dot" />}{look === "chips" && <span className="mf-chip-dot" />}{option.title}{option.badge && look !== "chips" && <em className="mf-badge">{option.badge}</em>}
      </button>)}</span>;
    return look === "chips" ? <div className={`mf-span ${cls}`} data-name={el.name}>{node}<Mark el={el} props={props} /></div> : titled(node);
  }
  if (el.field === "checkbox") {
    const on = !!value;
    return <div className={`mf-span ${cls}`} data-name={el.name}><button type="button" className={`mf-check ${on ? "on" : ""}`} onClick={() => { session.change(el.name, !on); props.onChange(); }}>
      <span className="mf-box">{on ? "✓" : ""}</span>{title}</button><Mark el={el} props={props} /></div>;
  }
  const look = session.appearance(el, { value }, value == null ? "" : String(value));
  if (el.field === "label") return titled(<span className={`mf-label ${styleClass(look.styles)}`}>{look.text}</span>);
  const editable = !!el.bind && !lay.disabled && !lay.readOnly;
  const width = Number(el.width) || lay.width;
  const style: CSSProperties = width && !(el.stretch || lay.stretch) ? { minWidth: `${width * CHAR}px` } : {};
  if (color(lay.backColor)) style.background = color(lay.backColor);
  if (color(lay.textColor)) style.color = color(lay.textColor);
  const numeric = typeof value === "number";
  return titled(<span className={`mf-input ${el.stretch || lay.stretch || lay.titleLocation === "None" ? "stretch" : ""} ${lay.disabled ? "dis" : ""} ${lay.readOnly ? "ro" : ""} ${styleClass(look.styles)}`} style={style}>
    {editable
      ? <input className={`mf-input-text ${numeric ? "num" : ""}`} value={value ?? ""} onChange={(event) => { session.change(el.name, event.target.value); props.onChange(); }} />
      : <span className={`mf-input-text ${numeric ? "num" : ""}`}>{numeric ? String(value).replace(".", ",") : look.text}</span>}
  </span>);
}

function Table({ el, ...props }: Props & { el: El }) {
  const { session } = props;
  const rows = session.rows(el);
  const columns = session.columns(el);
  const look = el.look || "grid";
  const clickCell = (index: number, col: string) => { try { session.cellClick(el.name, index, col); } catch (error: any) { session.log.push(`⚠ ${error.message}`); } props.onChange(); };
  if (look === "tiles" || look === "cards") {
    const [caption, main] = [columns[0], columns[columns.length - 1]];
    return <div className={`mf-${look}`}>{rows.map((row, index) => {
      const cell = session.cell(el, row, index, main);
      const head = session.cell(el, row, index, caption);
      return <button type="button" key={index} className={`mf-tile ${styleClass([...head.styles, ...cell.styles])}`} onClick={() => clickCell(index, main.name)}>
        <b>{head.text}</b><span>{cell.text}</span>{cell.badge && <em className="mf-badge">{cell.badge}</em>}
      </button>;
    })}{!rows.length && <span className="mockup-note">немає даних</span>}</div>;
  }
  return <div className={`mf-table-wrap ${look === "matrix" ? "matrix" : ""}`}>
    {look !== "matrix" && <div className="mf-table-bar"><span className="mf-btn small">Додати</span><span className="mf-more">Ще ▾</span></div>}
    <table className="mf-table">
      <thead><tr>{columns.map((column) => <th key={column.name} className={column.align ? `al-${column.align}` : ""}>{String(session.mock(column.title ?? column.name) ?? "")}</th>)}</tr></thead>
      <tbody>
        {rows.map((row, index) => <tr key={index}>{columns.map((column) => {
          const cell = session.cell(el, row, index, column);
          return <td key={column.name} className={`${styleClass(cell.styles)} ${column.align ? `al-${column.align}` : ""}`} onClick={() => clickCell(index, column.name)}>
            {cell.text}{cell.badge && <em className="mf-badge">{cell.badge}</em>}
          </td>;
        })}</tr>)}
        {!rows.length && <tr><td colSpan={Math.max(1, columns.length)} className="mf-empty-row">&nbsp;</td></tr>}
      </tbody>
    </table>
  </div>;
}

/** Event log of a session (what a person or a scenario did). */
export function EventLog({ session }: { session: MockSession }) {
  return <ol className="mockup-log">{session.log.slice(-40).map((line, index) => <li key={index} className={line.startsWith("⚠") ? "warn" : ""}>{line}</li>)}</ol>;
}

