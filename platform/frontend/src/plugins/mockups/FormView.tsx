import { useMemo, useState, type CSSProperties, type MouseEvent, type ReactNode } from "react";
import { FormCanvas, type FormNode, type LeafPart } from "../../forms";
import type { El, MockSession } from "./runtime";

/**
 * A form of a mockup v2 (plugin «Макети інтерфейсу»). 0.7.0 (Aftertime 1.107.0, AftertimeINFO/Aftertime--ENTERPRICE-EDT#4
 * item 5): drawn by the renderer of the core (``FormCanvas``, the layouter of EDT - the same as the form editor of «EDT
 * (веб)»); the mockup puts its live controls into the leaves. Everything goes through the session (runtime.ts):
 * visibility, values, options, rows, conditional appearance, events - so the picture is exactly what the scenarios check.
 * ``marks`` shows what the task changes over the real form.
 */
type Props = { session: MockSession; onChange: () => void; marks?: boolean; showRemoved?: boolean; selected?: string | null; onSelect?: (name: string) => void;
  /** 0.4.0: the element the scenario being played acts on now */
  playing?: string | null };

export const pictureUrl = (name: string) => `/api/v1/plugins/mockups/pictures/${encodeURIComponent(name)}`;
/** ``CommonPicture.X`` -> the picture of the configuration; a standard picture of the platform is not in the project. */
const pictureOf = (ref: string) => (ref.startsWith("CommonPicture.") ? pictureUrl(ref.slice("CommonPicture.".length)) : !ref.includes(".") ? pictureUrl(ref) : undefined);
export const layoutOf = (el: El): Record<string, any> => (el.layout && typeof el.layout === "object" ? el.layout : {});

const GROUPS: Record<string, string> = { group: "UsualGroup", pages: "Pages", page: "Page", popup: "Popup", buttonGroup: "ButtonGroup", columnGroup: "ColumnGroup" };
const FIELDS: Record<string, string> = { input: "InputField", label: "LabelField", checkbox: "CheckBoxField", radio: "RadioButtonField", picture: "PictureField",
  html: "HTMLDocumentField", spreadsheet: "SpreadSheetDocumentField", text: "TextDocumentField", calendar: "CalendarField", progress: "ProgressBarField", track: "TrackBarField" };
const GROUPING: Record<string, string> = { vertical: "Vertical", horizontal: "Horizontal", alwaysHorizontal: "AlwaysHorizontal" };
const LOOKS: Record<string, string> = { weak: "WeakSeparation", usual: "NormalSeparation", strong: "StrongSeparation" };
const MARK_TITLE: Record<string, string> = { added: "нове", modified: "змінене", moved: "перенесене", removed: "прибрати" };

/** A mockup element -> a node of the canvas (kinds and layout in the words of EDT); ``els`` keeps the element by its key. */
export function toNode(el: El, els: Map<string, El>): FormNode {
  const layout: Record<string, any> = { ...layoutOf(el) };
  // the layout of a base before 0.7.0 (the server normalizes it too; a draft compiled by an older API may still have it)
  if (layout.stretch !== undefined && layout.horizontalStretch === undefined) layout.horizontalStretch = !!layout.stretch;
  if (layout.disabled && layout.enabled === undefined) layout.enabled = "false";
  if (el.width && layout.width === undefined) layout.width = Number(el.width);
  if (el.stretch !== undefined && layout.horizontalStretch === undefined) layout.horizontalStretch = !!el.stretch;
  let kind = el.kind, type = el.type as string | undefined;
  if (GROUPS[el.kind]) {
    kind = "group"; type = type || GROUPS[el.kind];
    if (el.kind === "group" || el.kind === "page") layout.group = layout.group || GROUPING[String(el.grouping)] || "Vertical";
    const look = String(el.look || "");
    if (LOOKS[look] && !layout.representation) layout.representation = LOOKS[look];
    if (look === "collapsible" || look === "collapsed") { layout.behavior = "Collapsible"; if (look === "collapsed") layout.collapsed = "true"; }
    if (el.title && look && look !== "none" && layout.showTitle === undefined) layout.showTitle = "true";
  } else if (el.kind === "commandBar") {
    kind = type === "CommandBar" ? "group" : "autoCommandBar";
  } else if (el.kind === "field") {
    type = type || FIELDS[String(el.field || "input")] || "InputField";
  } else if (el.kind === "decoration") {
    type = type || (el.decoration === "picture" ? "Picture" : "Label");
  } else if (el.kind === "button") {
    type = type || "UsualButton";
  }
  els.set(el.name, el);
  return { key: el.name, kind, type, name: el.name, title: el.title ?? "", visible: el.visible === false ? false : undefined,
    dataPath: el.dataPath, command: el.command, layout, children: (el.children || []).map((child) => toNode(child, els)) };
}

/** The tree of the canvas for a form of the session (the root carries the layout of the window). */
export function formTree(form: { id: string; layout?: Record<string, any>; children: El[] }, els: Map<string, El>): FormNode {
  els.clear();
  return { key: `form:${form.id}`, kind: "form", name: form.id, title: "", layout: { group: "Vertical", ...(form.layout || {}) },
    children: form.children.map((el) => toNode(el, els)) };
}

export function FormView(props: Props) {
  const { session } = props;
  const form = session.current;
  const els = useMemo(() => new Map<string, El>(), [form]);
  const root = useMemo<FormNode | null>(() => (form ? formTree(form, els) : null), [form, els]);
  if (!form || !root) return <p className="mockup-note">У макеті немає форм.</p>;
  const title = String(session.mock(form.title) ?? form.id);
  const elOf = (node: FormNode) => els.get(node.key);
  const caption = <>
    <div className="fp-caption mf-caption"><span>{title}</span><span className="fp-wbtns" aria-hidden="true">{session.stack.length ? "← " : ""}⋮ ▭ ✕</span></div>
    {session.message && <div className="mf-message" role="status">{session.message}<button type="button" onClick={() => { session.message = null; props.onChange(); }}>OK</button></div>}
  </>;
  return <div role="region" aria-label={`Форма макета «${title}»`} className="mf-host">
    <FormCanvas root={root} lang="uk" caption={caption} selected={props.selected ?? null} pictureUrl={pictureOf}
      isShown={(node) => { const el = elOf(node); return !el || session.shown(el) || (!!props.showRemoved && el._mark === "removed"); }}
      label={(node) => { const el = elOf(node); return !el ? "" : el.kind === "button" || el.kind === "decoration" ? session.label(el) : String(el.title ?? ""); }}
      onSelect={(key, event) => { if (props.onSelect && event.altKey && els.has(key)) props.onSelect(key); }}
      extra={(node) => { const el = elOf(node); return el ? { className: `${marked(el, props)} ${el._mark === "removed" ? "mk-removed-el" : ""} ${session.disabled(el) ? "disabled" : ""}`, after: <Mark el={el} props={props} /> } : undefined; }}
      tabClass={(page) => { const el = elOf(page); return el ? tabLook(el, props) : ""; }}
      leaf={(node, part) => { const el = elOf(node); return el ? leafOf(el, part, props) : undefined; }}
      overlay={session.pending ? <NumberDialog key={`${session.pending.key}|${session.pending.title}`} {...props} /> : undefined} />
  </div>;
}

/** The live control of an element (the canvas draws its box, title and size); undefined - the drawn one. */
function leafOf(el: El, part: LeafPart, props: Props): ReactNode | undefined {
  const { session } = props;
  switch (part) {
    case "button": case "barButton": return <ButtonEl el={el} bar={part === "barButton"} {...props} />;
    case "popup": return <Popup el={el} {...props} />;
    case "check": {
      const on = !!session.value(el);
      return <button type="button" className={`mf-check ${on ? "on" : ""}`} onClick={(event) => { event.stopPropagation(); session.change(el.name, !on); props.onChange(); }}>
        <span className="mf-box">{on ? "✓" : ""}</span>{el.title ?? ""}</button>;
    }
    case "control": return !el.field || ["input", "label", "radio"].includes(String(el.field)) ? <FieldControl el={el} {...props} /> : undefined;
    case "decoration": {
      if (el.decoration === "picture") return undefined;
      const look = session.appearance(el, { value: session.label(el) }, session.label(el));
      return <span className={`fp-label mf-label ${styleClass(look.styles)}`}>{look.text}{look.badge && <em className="mf-badge">{look.badge}</em>}</span>;
    }
    case "table": return <Table el={el} {...props} />;
    default: return undefined;
  }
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
  return <div className="mf-dialog-back" onClick={(event) => event.stopPropagation()}>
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

function styleClass(styles: string[]): string { return styles.map((style) => `st-${style}`).join(" "); }

/** 0.5.0: conditional appearance of a page colors its tab (e.g. availability of the recommended size). */
function tabLook(page: El, props: Props): string {
  return props.session.appearance(page, {}, String(page.title || page.name)).styles.map((style) => `st-${style}`).join(" ");
}

function click(props: Props, name: string) {
  try { props.session.click(name); } catch (error: any) { props.session.log.push(`⚠ ${error.message}`); }
  props.onChange();
}

function ButtonEl({ el, bar, ...props }: Props & { el: El; bar: boolean }) {
  const { session } = props;
  const lay = layoutOf(el);
  const look = session.appearance(el, {}, session.label(el) || el.name);
  const isDefault = el.default || el.isDefault || lay.defaultButton === "true" || /ПровестиИЗакрыть|ЗаписатьИЗакрыть/.test(String(el.command || ""));
  const style: CSSProperties = {};
  const height = Number(lay.height || 0);
  if (height > 1) style.height = 20 + (height - 1) * 16;
  if (typeof lay.backColor === "string" && !lay.backColor.startsWith("style:")) style.background = lay.backColor;
  if (typeof lay.textColor === "string" && !lay.textColor.startsWith("style:")) style.color = lay.textColor;
  if (lay.bold) style.fontWeight = "bold";
  const rep = String(lay.representation || "Auto");
  const url = lay.picture ? pictureOf(String(lay.picture)) : undefined;
  const onlyPicture = !!lay.picture && (rep === "Picture" || (rep === "Auto" && bar));
  const picture = lay.picture && rep !== "Text" ? (url ? <img className="fp-img" src={url} alt="" onError={(event) => { event.currentTarget.style.display = "none"; }} />
    : <i className="fp-std">▣</i>) : null;
  return <button type="button" className={`fp-button ${bar ? "bar" : ""} ${isDefault ? "def" : ""} ${onlyPicture ? "pic" : ""} ${styleClass(look.styles)}`} style={style}
    disabled={session.disabled(el)} onClick={(event) => { event.stopPropagation(); click(props, el.name); }}
    title={onlyPicture ? `${look.text}${el.command ? ` (команда ${el.command})` : ""}` : el.command ? `Команда ${el.command}` : undefined}>
    {picture}{!onlyPicture && <span>{look.text}</span>}{look.badge && <em className="mf-badge">{look.badge}</em>}
  </button>;
}

function Popup({ el, ...props }: Props & { el: El }) {
  const [open, setOpen] = useState(false);
  return <span className="mf-submenu">
    <button type="button" className="fp-button bar" onClick={(event) => { event.stopPropagation(); setOpen(!open); }}>{el.title || el.name} <span className="mf-arrow">▾</span></button>
    {open && <div className="mf-menu" role="menu" onMouseLeave={() => setOpen(false)}>
      {(el.children || []).length ? visibleChildren(el.children, props).map((item) => <MenuItem key={item.name} el={item} {...props} close={() => setOpen(false)} />)
        : <div className="mf-menu-item muted">(команди додає 1С)</div>}
    </div>}
  </span>;
}

function MenuItem({ el, close, ...props }: Props & { el: El; close: () => void }) {
  if (el.kind === "buttonGroup") return <>{(el.children || []).length > 0 && <hr />}{visibleChildren(el.children, props).map((item) => <MenuItem key={item.name} el={item} close={close} {...props} />)}</>;
  return <div className="mf-menu-item" onClick={(event) => { event.stopPropagation(); close(); click(props, el.name); }}>{props.session.label(el) || el.name}</div>;
}

/** The control of a field without its title (the canvas draws the title where the .form puts it). */
function FieldControl({ el, ...props }: Props & { el: El }) {
  const { session } = props;
  const value = session.value(el);
  const lay = layoutOf(el);
  if (el.field === "radio") {
    const options = session.options(el);
    const pick = (next: any) => { try { session.change(el.name, next); } catch (error: any) { session.log.push(`⚠ ${error.message}`); } props.onChange(); };
    const look = el.look || "radio";
    return <span className={`mf-${look === "chips" ? "chips" : look === "tumbler" ? "tumbler" : "radio"}`}>{options.map((option) =>
      <button type="button" key={String(option.value)} className={`${option.value === value ? "on" : ""} ${option.style ? `st-${option.style}` : ""}`} onClick={(event) => { event.stopPropagation(); pick(option.value); }}>
        {look === "radio" && <span className="mf-dot" />}{look === "chips" && <span className="mf-chip-dot" />}{option.title}{option.badge && look !== "chips" && <em className="mf-badge">{option.badge}</em>}
      </button>)}</span>;
  }
  const look = session.appearance(el, { value }, value == null ? "" : String(value));
  if (el.field === "label") return <span className={`fp-labelvalue mf-label ${styleClass(look.styles)}`}>{look.text}</span>;
  const disabled = session.disabled(el);
  const readOnly = lay.readOnly === "true" || lay.readOnly === true;
  const editable = !!el.bind && !disabled && !readOnly;
  const numeric = typeof value === "number";
  const height = Number(lay.height || 0);
  const multi = lay.multiLine === "true" || height > 1;
  const style: CSSProperties = multi ? { height: 20 + Math.max(1, height - 1) * 26 } : {};
  if (typeof lay.backColor === "string" && !lay.backColor.startsWith("style:")) style.background = lay.backColor;
  if (typeof lay.textColor === "string" && !lay.textColor.startsWith("style:")) style.color = lay.textColor;
  return <span className={`fp-input mf-input-live ${multi ? "multi" : ""} ${readOnly ? "ro" : ""} ${styleClass(look.styles)}`} style={style}>
    {editable
      ? <input className={`mf-input-text ${numeric ? "num" : ""}`} value={value ?? ""} onClick={(event: MouseEvent) => event.stopPropagation()}
        onChange={(event) => { session.change(el.name, event.target.value); props.onChange(); }} />
      : <span className={`mf-input-text ${numeric ? "num" : ""}`}>{numeric ? String(value).replace(".", ",") : look.text}</span>}
  </span>;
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
      return <button type="button" key={index} className={`mf-tile ${styleClass([...head.styles, ...cell.styles])}`} onClick={(event) => { event.stopPropagation(); clickCell(index, main.name); }}>
        <b>{head.text}</b><span>{cell.text}</span>{cell.badge && <em className="mf-badge">{cell.badge}</em>}
      </button>;
    })}{!rows.length && <span className="mockup-note">немає даних</span>}</div>;
  }
  return <div className={`fp-tablebox mf-table-wrap ${look === "matrix" ? "matrix" : ""}`}>
    {look !== "matrix" && <div className="fp-bar"><span className="fp-button bar">Додати</span><span className="fp-button bar more">Ще ▾</span></div>}
    <table className="fp-table mf-table">
      <thead><tr>{columns.map((column) => <th key={column.name} className={column.align ? `al-${column.align}` : ""}>{String(session.mock(column.title ?? column.name) ?? "")}</th>)}</tr></thead>
      <tbody>
        {rows.map((row, index) => <tr key={index}>{columns.map((column) => {
          const cell = session.cell(el, row, index, column);
          return <td key={column.name} className={`${styleClass(cell.styles)} ${column.align ? `al-${column.align}` : ""}`} onClick={(event) => { event.stopPropagation(); clickCell(index, column.name); }}>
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
