import { useMemo, useState, type CSSProperties, type MouseEvent, type ReactNode } from "react";
import { L, ROW, ROW_STEP, TABLE_ROW, isRow, makeShown, makeSizes, placeOf, titleOf, yes, type FormNode } from "./formLayout";

/**
 * A managed form of 1C as the WYSIWYG of the form editor of EDT shows it («Taxi») - the one renderer of Aftertime
 * (1.107.0, AftertimeINFO/Aftertime--ENTERPRICE-EDT#4 item 5): the form editor of «EDT (веб)» draws the form with it as it
 * is, the plugin «Макети інтерфейсу» draws a mockup with it and puts its live controls into the leaves (``leaf``).
 *
 * The canvas owns the structure and the sizes (groups, rows, pages, command bars, the layouter of EDT in formLayout.ts);
 * a leaf (the control of a field, a button, a label, a table) may be replaced by the caller; ``extra`` adds classes
 * and a badge to the box of an element (the marks of a mockup). From EDT (веб) 0.3.1: an invisible element (no <visible>
 * in the file) is not shown, no window title without «showTitle», no command bar when «commandBarLocation» is None,
 * pictures of the commands on the buttons, weak separation as a dashed line.
 */
export type LeafPart = "button" | "barButton" | "popup" | "control" | "check" | "decoration" | "table" | "other";
export type FormCanvasProps = {
  root: FormNode;
  lang?: string;
  /** draw invisible elements too (pale) */
  showHidden?: boolean;
  selected?: string | null;
  onSelect?: (key: string, event: MouseEvent) => void;
  /** the URL of a picture of the configuration (``CommonPicture.X`` / ``StdPicture.X``); none - a placeholder */
  pictureUrl?: (ref: string) => string | undefined;
  /** the own visibility of an element (default - ``visible`` of the form) */
  isShown?: (node: FormNode) => boolean;
  /** the text of an element (default - its title) */
  label?: (node: FormNode) => string;
  /** a live leaf instead of the drawn one; undefined - the drawn one */
  leaf?: (node: FormNode, part: LeafPart) => ReactNode | undefined;
  extra?: (node: FormNode) => { className?: string; after?: ReactNode } | undefined;
  tabClass?: (page: FormNode) => string;
  /** an own caption of the window (a mockup); default - as EDT shows it («showTitle») */
  caption?: ReactNode;
  /** over the body (a message, a dialog) */
  overlay?: ReactNode;
  className?: string;
};

export function FormCanvas(props: FormCanvasProps) {
  const { root, selected = null, lang = "ru", showHidden = false, pictureUrl, leaf, extra, tabClass } = props;
  const [pageOf, setPageOf] = useState<Record<string, string>>({});
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});
  const label = props.label || ((node: FormNode) => titleOf(node, lang));
  const own = props.isShown || ((node: FormNode) => showHidden || node.visible !== false);
  const shown = makeShown(own);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const sizes = useMemo(() => makeSizes(shown, lang, label), [root, lang, showHidden, props.isShown, props.label]);
  const containsSelected = (node: FormNode): boolean => node.key === selected || (node.children || []).some(containsSelected);
  const place = (node: FormNode, row: boolean): CSSProperties => placeOf(sizes(node), row);

  const select = (node: FormNode) => (event: MouseEvent) => {
    if (!props.onSelect) return;
    event.stopPropagation();
    props.onSelect(node.key, event);
  };
  const box = (node: FormNode, content: ReactNode, cls: string, style: CSSProperties) => {
    const more = extra?.(node);
    return <div key={node.key} data-key={node.key} data-name={node.name} style={style}
      className={`fp-el ${cls} ${selected === node.key ? "sel" : ""} ${node.visible === false ? "invisible" : ""} ${L(node).enabled === "false" ? "disabled" : ""} ${more?.className || ""}`}
      onClick={select(node)} title={`${node.name}${node.dataPath ? ` · ${node.dataPath}` : ""}`}>
      {content}{more?.after}
    </div>;
  };

  const colors = (node: FormNode): CSSProperties => {
    const layout = L(node);
    const color = (value: unknown) => (typeof value === "string" && !value.startsWith("style:") ? value : undefined);
    return { ...(color(layout.textColor) ? { color: color(layout.textColor) } : {}), ...(color(layout.backColor) ? { background: color(layout.backColor) } : {}),
      ...(layout.bold ? { fontWeight: 700 } : {}), ...(layout.fontSize ? { fontSize: `${Number(layout.fontSize)}pt` } : {}) };
  };

  const picture = (node: FormNode) => {
    const ref = String(L(node).picture || "");
    if (!ref) return null;
    const url = pictureUrl?.(ref);
    return url ? <img className="fp-img" src={url} alt="" onError={(event) => { event.currentTarget.style.display = "none"; }} /> : <i className="fp-std" title={ref}>▣</i>;
  };

  // a group / the form: its children in a row or a column
  const kids = (node: FormNode) => {
    const group = String(L(node).group || "Horizontal");
    const row = isRow(node);
    const list = (node.children || []).filter(shown);
    const spacing = String(L(node).verticalSpacing || "");
    return <div className={`fp-kids ${row ? "row" : "col"} ${group === "HorizontalIfPossible" ? "wrap" : ""} ${spacing ? `vs-${spacing}` : ""}`}>
      {list.map((child, index) => render(child, row, index))}
    </div>;
  };

  const button = (node: FormNode, row: boolean, inBar = false) => {
    const live = leaf?.(node, inBar ? "barButton" : "button");
    const style = inBar ? {} : place(node, row);
    if (live !== undefined) return box(node, live, inBar ? "fp-inline" : "fp-btn", style);
    const layout = L(node);
    const title = label(node) || (inBar ? node.name : "");
    const type = node.type || "CommandBarButton";
    if (type === "Hyperlink" || type === "CommandBarHyperlink") return box(node, <a className="fp-link" style={colors(node)}>{title}</a>, "fp-inline", style);
    const rep = String(layout.representation || "Auto");
    const pic = picture(node);
    const onlyPicture = rep === "Picture" || (rep === "Auto" && !!pic && inBar);
    const height = Number(layout.height || 0);
    return box(node, <span className={`fp-button ${type === "CommandBarButton" || inBar ? "bar" : ""} ${yes(layout.defaultButton) ? "def" : ""} ${onlyPicture ? "pic" : ""}`}
      style={{ ...colors(node), ...(height > 1 ? { height: ROW + (height - 1) * ROW_STEP } : {}) }}>
      {pic && rep !== "Text" && pic}{!onlyPicture && <span>{title}</span>}
    </span>, "fp-btn", style);
  };

  const popup = (node: FormNode, row: boolean, inBar: boolean) => {
    const live = leaf?.(node, "popup");
    if (live !== undefined) return box(node, live, "fp-inline", inBar ? {} : place(node, row));
    return box(node, <span className={`fp-button ${inBar ? "bar" : ""}`}>{picture(node)}{label(node) || node.name} ▾</span>, inBar ? "fp-inline" : "fp-btn", inBar ? {} : place(node, row));
  };

  const commandBar = (node: FormNode, row: boolean) => box(node, <div className="fp-bar">
    {(node.children || []).filter(shown).map((child) => child.kind === "button" ? button(child, true, true)
      : child.kind === "group" && child.type === "Popup" ? popup(child, true, true)
      : child.kind === "group" ? box(child, <span className="fp-bar-group">{(child.children || []).filter(shown).map((item) => item.kind === "button" ? button(item, true, true)
        : item.kind === "group" && item.type === "Popup" ? popup(item, true, true) : render(item, true, 0))}</span>, "fp-inline", {})
      : render(child, true, 0))}
    {node.kind === "autoCommandBar" && <span className="fp-button bar more">Ще ▾</span>}
  </div>, "fp-barbox", row ? { flex: "1 1 auto" } : { alignSelf: "stretch" });

  const field = (node: FormNode, row: boolean) => {
    const layout = L(node);
    const title = label(node);
    const where = String(layout.titleLocation || "Auto");
    const type = node.type || "InputField";
    const titled = where !== "None" && !!title;
    let control: ReactNode = leaf?.(node, type === "CheckBoxField" ? "check" : "control");
    if (type === "CheckBoxField") {
      if (control !== undefined) return box(node, <div className="fp-field fp-checkrow" style={colors(node)}>{control}</div>, "", place(node, row));
      const kind = String(layout.checkBoxType || "Auto");
      control = kind === "Switcher" || kind === "Tumbler" ? <i className="fp-switch" /> : <i className="fp-box" />;
      if (where === "Auto" || where === "Right") return box(node, <label className="fp-field fp-checkrow" style={colors(node)}>{control}{titled && <span>{title}</span>}</label>, "", place(node, row));
    } else if (control !== undefined) {
      // a live control (a mockup) in the place of the drawn one
    } else if (type === "LabelField") {
      control = <span className={`fp-labelvalue ${yes(layout.hyperlink) ? "fp-link" : ""}`}>{node.dataPath ? node.dataPath.split(".").pop() : ""}</span>;
    } else if (type === "RadioButtonField") {
      control = <span className="fp-radios"><label><i className="fp-radio on" />Варіант 1</label><label><i className="fp-radio" />Варіант 2</label></span>;
    } else if (type === "InputField") {
      const height = Number(layout.height || 0);
      const multi = yes(layout.multiLine) || height > 1;
      const marks = [yes(layout.dropListButton) && "▾", yes(layout.choiceButton) && "…", yes(layout.clearButton) && "×", yes(layout.openButton) && "⧉",
        yes(layout.spinButton) && "⇕"].filter(Boolean);
      control = <span className={`fp-input ${multi ? "multi" : ""}`} style={{ ...(multi ? { height: ROW + Math.max(1, height - 1) * TABLE_ROW } : {}),
        ...(layout.backColor && !String(layout.backColor).startsWith("style:") ? { background: String(layout.backColor) } : {}) }}>
        {yes(layout.passwordMode) ? "••••" : ""}
        {marks.length > 0 && <span className="fp-btns">{marks.map((mark, index) => <b key={index}>{mark}</b>)}</span>}
      </span>;
    } else {
      control = <span className="fp-other">{type.replace(/Field$/, "")}</span>;
    }
    return box(node, <div className={`fp-field ${where === "Top" ? "top" : ""}`} style={colors(node)}>
      {titled && where !== "Right" && where !== "Bottom" && <span className="fp-title" style={layout.titleTextColor ? { color: String(layout.titleTextColor) } : undefined}>{title}:</span>}
      {control}
      {titled && (where === "Right" || where === "Bottom") && <span className="fp-title">{title}</span>}
    </div>, "", place(node, row));
  };

  const table = (node: FormNode, row: boolean) => {
    const live = leaf?.(node, "table");
    if (live !== undefined) return box(node, live, "", place(node, row));
    const columns: FormNode[] = [];
    const collect = (items: FormNode[]) => items.forEach((item) => item.kind === "field" ? (shown(item) && columns.push(item)) : item.kind === "group" && collect(item.children || []));
    collect((node.children || []).filter((child) => child.kind !== "autoCommandBar"));
    const bar = (node.children || []).find((child) => child.kind === "autoCommandBar");
    const rows = Number(L(node).heightInTableRows || 0) || Math.max(3, Number(L(node).height || 0) || 3);
    return box(node, <div className="fp-tablebox">
      {label(node) && L(node).titleLocation && L(node).titleLocation !== "None" && <span className="fp-title">{label(node)}</span>}
      {bar && L(node).commandBarLocation !== "None" && commandBar(bar, false)}
      <table className="fp-table"><thead><tr>{columns.length ? columns.map((column) =>
        <th key={column.key} data-key={column.key} className={selected === column.key ? "sel" : ""} onClick={select(column)}>
          {label(column) || column.name}</th>) : <th>{node.name}</th>}</tr></thead>
        <tbody>{Array.from({ length: Math.min(rows, 12) }, (_, index) => <tr key={index}>{(columns.length ? columns : [node]).map((column) => <td key={column.key}>&nbsp;</td>)}</tr>)}</tbody>
      </table>
    </div>, "", place(node, row));
  };

  const group = (node: FormNode, row: boolean, index: number) => {
    const layout = L(node);
    const type = node.type || "UsualGroup";
    if (type === "Pages") {
      const pages = (node.children || []).filter(shown);
      const current = pageOf[node.key] && pages.some((page) => page.key === pageOf[node.key]) ? pageOf[node.key]
        : pages.find(containsSelected)?.key || pages[0]?.key;
      const hideTabs = layout.pagesRepresentation === "None";
      return box(node, <div className="fp-pages">
        {!hideTabs && <div className="fp-tabs" role="tablist">{pages.map((page) => <span key={page.key} role="tab" aria-selected={page.key === current} data-name={page.name}
          className={`fp-tab ${page.key === current ? "on" : ""} ${selected === page.key ? "sel" : ""} ${extra?.(page)?.className || ""} ${tabClass?.(page) || ""}`}
          onClick={(event) => { event.stopPropagation(); setPageOf((all) => ({ ...all, [node.key]: page.key })); props.onSelect?.(page.key, event); }}>
          {label(page) || page.name}{extra?.(page)?.after}</span>)}</div>}
        <div className={`fp-page ${hideTabs ? "plain" : ""}`}>{pages.filter((page) => page.key === current).map((page) => <div key={page.key}>{kids(page)}</div>)}</div>
      </div>, "", place(node, row));
    }
    if (type === "CommandBar" || type === "ButtonGroup") return commandBar(node, row);
    if (type === "Popup") return popup(node, row, false);
    const title = label(node);
    const showTitle = yes(layout.showTitle) && !!title;
    const rep = String(layout.representation || "None");
    const sep = rep === "WeakSeparation" && row && index > 0 ? "sep-left" : "";
    const collapsible = layout.behavior === "Collapsible";
    const closed = collapsible && (collapsed[node.key] ?? yes(layout.collapsed));
    return box(node, <div className={`fp-group rep-${rep}`} style={colors(node)}>
      {showTitle && <div className={`fp-group-title ${collapsible ? "collapsible" : ""}`}
        onClick={collapsible ? (event) => { event.stopPropagation(); setCollapsed((all) => ({ ...all, [node.key]: !closed })); } : undefined}>
        {collapsible ? (closed ? "› " : "⌄ ") : ""}{title}</div>}
      {!closed && kids(node)}
    </div>, sep, place(node, row));
  };

  function render(node: FormNode, row: boolean, index: number): ReactNode {
    switch (node.kind) {
      case "autoCommandBar": return commandBar(node, row);
      case "button": return button(node, row);
      case "field": return field(node, row);
      case "table": return table(node, row);
      case "group": return group(node, row, index);
      case "decoration": {
        const live = leaf?.(node, "decoration");
        if (live !== undefined) return box(node, live, node.type === "Picture" ? "fp-inline" : "", place(node, row));
        const title = label(node);
        if (node.type === "Picture") return box(node, picture(node) || <span className="fp-picture">▣</span>, "fp-inline", place(node, row));
        return box(node, <span className={`fp-label ${yes(L(node).hyperlink) ? "fp-link" : ""}`} style={colors(node)}>{title || node.name}</span>, "", place(node, row));
      }
      default: {
        const live = leaf?.(node, "other");
        return box(node, live !== undefined ? live : <span className="fp-other">{node.name}</span>, "", {});
      }
    }
  }

  const layout = L(root);
  // the command bar of the form is not shown when its location is None (or the form has no command bar at all)
  const children = (root.children || []).filter((child) => shown(child) && !(child.kind === "autoCommandBar" && layout.commandBarLocation === "None"));
  const rootView: FormNode = { ...root, children };
  // the window is never narrower than the least width of its content (EDT scrolls the form then, it does not cut it)
  const least = Math.ceil(sizes(root).min) + 34;
  return <div className={`fp-window ${props.className || ""}`} style={{ minWidth: Math.max(760, least) }} onClick={(event) => props.onSelect?.(root.key, event)}>
    {props.caption !== undefined ? props.caption
      : yes(layout.showTitle) ? <div className={`fp-caption ${selected === root.key ? "sel" : ""}`}><span>{label(root) || "Форма"}</span><span className="fp-wbtns">⋮ ▭ ✕</span></div>
        : <div className={`fp-caption empty ${selected === root.key ? "sel" : ""}`} />}
    <div className="fp-body">{kids(rootView)}</div>
    {props.overlay}
  </div>;
}
