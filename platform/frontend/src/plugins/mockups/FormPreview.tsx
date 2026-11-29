import { Fragment, useState, type ReactNode } from "react";
import { flatRows, headerDepth, leafColumns, type FButton, type FColumn, type FForm, type FNode } from "./formModel";

/**
 * A 1C managed form drawn in the web (plugin «Макети інтерфейсу»): the look of the «Таксі» interface - light window,
 * title, command bar, fields with their buttons, groups, pages, tables. It is a picture to agree on, not a working form:
 * tabs, submenus, collapsible groups and checkboxes react to clicks, values are not edited.
 */
export function FormPreview({ form, width }: { form: FForm; width?: number }) {
  return <div className="mf-window" style={width ? { width } : undefined} role="img" aria-label={`Макет форми «${form.title}»`}>
    <div className="mf-titlebar"><span className="mf-title">{form.title || "Форма"}</span><span className="mf-win-buttons" aria-hidden="true">⋮ ▢ ✕</span></div>
    <div className="mf-body"><Items items={form.children} /></div>
  </div>;
}

/** A run of elements one under another: titles of fields share one column, like in 1C. */
function Items({ items }: { items: FNode[] }) {
  return <div className="mf-items">{items.map((item, index) => <Item key={index} item={item} />)}</div>;
}

function Item({ item }: { item: FNode }): ReactNode {
  switch (item.kind) {
    case "commandBar": return <div className="mf-span"><CommandBar buttons={item.buttons} /></div>;
    case "button": return <div className="mf-span"><CommandBar buttons={[item]} /></div>;
    case "input": return <Field title={item.title} align={item.align}><InputBox item={item} /></Field>;
    case "label": return <div className={`mf-span mf-label al-${item.align}`} style={item.color ? { color: colorOf(item.color) } : undefined}>{item.text}</div>;
    case "checkbox": return item.titleRight || !item.title
      ? <div className={`mf-span al-${item.align}`}><Check item={item} /></div>
      : <Field title={item.title} align={item.align}><Check item={{ ...item, title: "" }} /></Field>;
    case "radio": return item.title
      ? <Field title={item.title} align={item.align}><Radio item={item} /></Field>
      : <div className="mf-span"><Radio item={item} /></div>;
    case "columns": return <div className="mf-span mf-columns">{item.children.map((child, index) => <div key={index} className="mf-column">
      {child.kind === "group" ? <Group item={child} /> : <Items items={[child]} />}
    </div>)}</div>;
    case "group": return <div className="mf-span"><Group item={item} /></div>;
    case "line": return <div className="mf-span mf-line">{item.children.map((child, index) => <div key={index} className="mf-line-item"><Items items={[child]} /></div>)}</div>;
    case "pages": return <div className="mf-span"><Pages pages={item.pages} /></div>;
    case "table": return <div className="mf-span"><Table item={item} /></div>;
    default: return <div className="mf-span mf-unknown">{item.type}{item.title ? `: ${item.title}` : ""}</div>;
  }
}

function Field({ title, align, children }: { title: string; align: string; children: ReactNode }) {
  return <>
    <div className="mf-field-title">{title ? `${title}:` : ""}</div>
    <div className={`mf-field-value al-${align}`}>{children}</div>
  </>;
}

function InputBox({ item }: { item: Extract<FNode, { kind: "input" }> }) {
  const { buttons } = item;
  const numeric = item.typeName === "Число";
  return <span className={`mf-input ${item.multiline ? "multiline" : ""} ${item.align === "stretch" ? "stretch" : ""}`}
    style={item.multiline ? { minHeight: 23 + Math.max(0, item.height - 1) * 17 } : undefined} title={item.typeName || undefined}>
    <span className={`mf-input-text ${numeric && !item.multiline ? "num" : ""}`}>{item.value}</span>
    {buttons.spin && <i className="mf-in-btn">⇕</i>}
    {buttons.list && <i className="mf-in-btn">▾</i>}
    {buttons.choice && <i className="mf-in-btn">…</i>}
    {buttons.clear && <i className="mf-in-btn">✕</i>}
    {buttons.open && <i className="mf-in-btn">⧉</i>}
  </span>;
}

function Check({ item }: { item: Extract<FNode, { kind: "checkbox" }> }) {
  const [on, setOn] = useState(item.checked);
  return <button type="button" className={`mf-check ${item.toggle ? "toggle" : ""} ${on ? "on" : ""}`} onClick={() => setOn(!on)} aria-pressed={on}>
    {item.toggle ? <span className="mf-switch"><span /></span> : <span className="mf-box">{on ? "✓" : ""}</span>}
    {item.title && <span>{item.title}</span>}
  </button>;
}

function Radio({ item }: { item: Extract<FNode, { kind: "radio" }> }) {
  const [picked, setPicked] = useState(item.selected);
  if (item.tumbler) return <span className="mf-tumbler">{item.options.map((option, index) =>
    <button type="button" key={index} className={index === picked ? "on" : ""} onClick={() => setPicked(index)}>{option}</button>)}</span>;
  return <span className="mf-radio">{item.options.map((option, index) =>
    <button type="button" key={index} className={index === picked ? "on" : ""} onClick={() => setPicked(index)}><span className="mf-dot" />{option}</button>)}</span>;
}

function CommandBar({ buttons }: { buttons: FButton[] }) {
  const [open, setOpen] = useState<number | null>(null);
  return <div className="mf-commandbar">
    {buttons.map((item, index) => item.separator
      ? <Fragment key={index}><span className="mf-sep" />{(item.items || []).map((inner, innerIndex) => <Btn key={innerIndex} item={inner} />)}</Fragment>
      : item.items
        ? <span key={index} className="mf-submenu">
            <Btn item={item} arrow onClick={() => setOpen(open === index ? null : index)} />
            {open === index && <Menu items={item.items} close={() => setOpen(null)} />}
          </span>
        : <Btn key={index} item={item} />)}
    <span className="mf-more">Ще ▾</span>
  </div>;
}

function Btn({ item, arrow, onClick }: { item: FButton; arrow?: boolean; onClick?: () => void }) {
  return <button type="button" className={`mf-btn ${item.isDefault ? "default" : ""}`} onClick={onClick}>
    {item.picture && <span className="mf-pic" title={`Картинка: ${item.picture}`}>{pictureOf(item.picture)}</span>}
    {item.title}{arrow && <span className="mf-arrow">▾</span>}
  </button>;
}

function Menu({ items, close }: { items: FButton[]; close: () => void }) {
  return <div className="mf-menu" role="menu" onMouseLeave={close}>
    {items.map((item, index) => item.separator
      ? <Fragment key={index}><hr />{(item.items || []).map((inner, innerIndex) => <div key={innerIndex} className="mf-menu-item">{inner.title}</div>)}</Fragment>
      : <div key={index} className="mf-menu-item">{item.title}{item.items?.length ? " ▸" : ""}</div>)}
  </div>;
}

function Group({ item }: { item: Extract<FNode, { kind: "group" }> }) {
  const [open, setOpen] = useState(item.behavior !== "popup");
  if (item.behavior === "popup") return <div className="mf-popup">
    <button type="button" className="mf-btn" onClick={() => setOpen(!open)}>{item.title || "Група"} <span className="mf-arrow">▾</span></button>
    {open && <div className="mf-popup-body"><Items items={item.children} /></div>}
  </div>;
  return <div className={`mf-group look-${item.look}`}>
    {item.title && (item.behavior === "collapsible"
      ? <button type="button" className="mf-group-title collapsible" onClick={() => setOpen(!open)}>{open ? "▾" : "▸"} {item.title}</button>
      : <div className="mf-group-title">{item.title}</div>)}
    {open && <Items items={item.children} />}
  </div>;
}

function Pages({ pages }: { pages: { title: string; children: FNode[] }[] }) {
  const [active, setActive] = useState(0);
  const page = pages[Math.min(active, pages.length - 1)];
  return <div className="mf-pages">
    <div className="mf-tabs" role="tablist">{pages.map((item, index) =>
      <button type="button" role="tab" aria-selected={index === active} key={index} className={index === active ? "on" : ""} onClick={() => setActive(index)}>{item.title || `Сторінка ${index + 1}`}</button>)}</div>
    <div className="mf-page">{page && <Items items={page.children} />}</div>
  </div>;
}

function Table({ item }: { item: Extract<FNode, { kind: "table" }> }) {
  const leaves = leafColumns(item.columns);
  const depth = headerDepth(item.columns);
  const [closed, setClosed] = useState<Set<number>>(new Set());
  const rows = flatRows(item.rows);
  const visible: typeof rows = [];
  let hideBelow = -1;
  for (let index = 0; index < rows.length; index += 1) {
    const entry = rows[index];
    if (hideBelow >= 0 && entry.level > hideBelow) continue;
    hideBelow = closed.has(index) ? entry.level : -1;
    visible.push(entry);
  }
  const headerRows: FColumn[][] = [];
  const fill = (columns: FColumn[], level: number) => {
    (headerRows[level] ||= []).push(...columns);
    columns.forEach((column) => column.children.length && fill(column.children, level + 1));
  };
  fill(item.columns, 0);
  const span = (column: FColumn): number => column.children.length ? column.children.reduce((sum, child) => sum + span(child), 0) : 1;
  const levelOf = (column: FColumn, level: number) => column.children.length ? 1 : depth - level;
  return <div className="mf-table-wrap">
    <div className="mf-table-bar"><span className="mf-btn small">Додати</span><span className="mf-pic">↑</span><span className="mf-pic">↓</span><span className="mf-more">Ще ▾</span></div>
    <table className="mf-table">
      <thead>{headerRows.map((columns, level) => <tr key={level}>{columns.map((column, index) =>
        <th key={index} colSpan={span(column)} rowSpan={levelOf(column, level)} className={`al-${column.align} ${column.children.length ? "group" : ""}`}>{column.title}</th>)}</tr>)}</thead>
      <tbody>
        {visible.map((entry, index) => {
          const indexInAll = rows.indexOf(entry);
          return <tr key={index} className={index === 0 ? "current" : ""}>{leaves.map((column, columnIndex) => {
            const cell = entry.row.cells[column.id] || { value: "", checkbox: false, checked: false };
            return <td key={columnIndex} className={`al-${column.align}`}>
              {item.tree && columnIndex === 0 && <span className="mf-tree" style={{ paddingLeft: entry.level * 16 }}>
                {entry.hasChildren
                  ? <button type="button" onClick={() => setClosed((all) => { const next = new Set(all); if (next.has(indexInAll)) next.delete(indexInAll); else next.add(indexInAll); return next; })}>{closed.has(indexInAll) ? "⊞" : "⊟"}</button>
                  : <i />}
              </span>}
              {cell.checkbox && <span className="mf-box small">{cell.checked ? "✓" : ""}</span>}
              {cell.value}
            </td>;
          })}</tr>;
        })}
        {!visible.length && <tr><td colSpan={Math.max(1, leaves.length)} className="mf-empty-row">&nbsp;</td></tr>}
      </tbody>
    </table>
  </div>;
}

const PICTURES: Record<string, string> = { "Печать": "🖶", "Записать": "💾", "Добавить": "+", "Удалить": "✕", "Найти": "🔍", "Обновить": "⟳", "Назад": "←", "Вперед": "→" };
function pictureOf(name: string): string {
  return PICTURES[name] || "▣";
}

const COLORS: Record<string, string> = { "Зеленый": "#1e8a3c", "Красный": "#c62828", "Синий": "#1565c0", "Серый": "#757575", "Оранжевый": "#ef6c00", "Черный": "#222" };
function colorOf(name: string): string {
  return COLORS[name] || "#4d4d4d";
}
