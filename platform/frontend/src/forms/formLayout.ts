/**
 * The layouter of a managed form of 1C as the WYSIWYG of the form editor of EDT does it («Taxi») - shared by the plugin
 * «EDT (веб)» and «Макети інтерфейсу» (Aftertime 1.107.0, AftertimeINFO/Aftertime--ENTERPRICE-EDT#4 item 5; moved from
 * FormPreview of «EDT (веб)» 0.3.2-0.5.0).
 *
 * The rules come from the bytecode of the layouter of EDT (com._1c.g5.v8.dt.form.layout: HippoThemeTaxi,
 * InputFieldCalculationStrategy, LogFormAdditionalInfoProvider, LogicGroupTransformationStrategy, LogicGridLayouter) and
 * were checked on DataProcessor.РабочееМестоОператораПрокатаГорнолыжногоСнаряжения.Form.ФормаВыдачиВПрокат:
 * - 1 character = 10 px (Taxi: average character width 10); spacing between columns 10 px, between lines 6 px (Single);
 *   the height of an edit row 20 px, of a button 20 px + 16 px per additional line; form margin 12 px;
 * - an input field: its data length in characters (by the type: a reference 15, a number by its precision, a string by its
 *   length, a date 7…) + 10 px + 21 px per button (2 for a reference / date, 1 for a number / string); with «auto max width»
 *   it grows up to 410 px; it stretches by default unless it is a date, a number, a boolean or a short string;
 * - a button: its text + paddings (+ picture) or «width» x 10 px; it never shrinks below that when stretched;
 * - a usual group: its natural width is the width of its content, at least its «width» x 10 px; it stretches when any
 *   element inside it stretches (at any depth), unless «horizontalStretch» says otherwise;
 * - the free width of a row is shared in proportion to the natural widths, within the minimum and the maximum of each item.
 *
 * The node is the tree of ``app.forms.FormFile.tree()`` (kinds of EDT: form, group, field, button, decoration, table,
 * autoCommandBar; ``type`` - UsualGroup / Pages / InputField / UsualButton…; ``layout`` - the words of the .form).
 */
import type { CSSProperties } from "react";

export type FormNode = {
  key: string; kind: string; name: string; cls?: string; id?: string; type?: string;
  /** {lang: text} as in the .form, or one text (a mockup) */
  title?: Record<string, string> | string;
  visible?: boolean; dataPath?: string; command?: string; layout?: Record<string, unknown>; children?: FormNode[];
};
export type Layout = Record<string, string | number | boolean | undefined>;
export type Size = { nat: number; min: number; max: number; stretch: boolean };

export const CH = 10;           // px per character (HippoThemeTaxi: setAverageCharacterWidth(10))
export const ROW = 20;          // EditRowHeight / ButtonSingleRowHeight
export const ROW_STEP = 16;     // a button of «height» n: 20 + 16 x (n - 1), as measured on EDT
export const TABLE_ROW = 26;    // an input field of «height» n: 20 + 26 x (n - 1)
export const GAP = 10;          // horizontal spacing Single
export const FIELD_BUTTON = 21; // a button of an input field and its separator (20 + 1)
export const FIELD_MAX = 410;   // the maximum width with «auto max width»: 40 characters + 10
export const INF = 100000;

export const L = (node: FormNode) => (node.layout || {}) as Layout;
export const yes = (value: unknown) => value === true || value === "true";
export const textWidth = (value: string, perChar = 6.5) => Math.ceil([...value.replace(/\n/g, "")].length * perChar);
export const isRow = (node: FormNode) => ["Horizontal", "AlwaysHorizontal", "HorizontalIfPossible"].includes(String(L(node).group || "Horizontal"));

export function titleOf(node: FormNode, lang = "ru"): string {
  const title = node.title;
  if (typeof title === "string") return title;
  return title?.[lang] || title?.ru || title?.uk || Object.values(title || {})[0] || "";
}

/** Visible by default: an invisible element is not shown; neither is a usual group with nothing visible in it. */
export function makeShown(own: (node: FormNode) => boolean) {
  const shown = (node: FormNode): boolean => {
    if (!own(node)) return false;
    if (node.kind === "group" && (node.type || "UsualGroup") === "UsualGroup" && !yes(L(node).showTitle)) return (node.children || []).some(shown);
    return true;
  };
  return shown;
}

/** The sizes of the layouter of EDT for the nodes of one form (memoized by key). */
export function makeSizes(shown: (node: FormNode) => boolean, lang = "ru", label: (node: FormNode) => string = (node) => titleOf(node, lang)) {
  const memo = new Map<string, Size>();
  const titleWidth = (node: FormNode) => {
    const where = String(L(node).titleLocation || "Auto");
    const title = label(node);
    return where === "None" || where === "Top" || where === "Bottom" || !title ? 0 : textWidth(`${title}:`) + 6;
  };
  const measure = (node: FormNode): Size => {
    const cached = memo.get(node.key);
    if (cached) return cached;
    const layout = L(node);
    const width = Number(layout.width || 0);
    const explicit = layout.horizontalStretch === true || layout.horizontalStretch === "true" ? true
      : layout.horizontalStretch === false || layout.horizontalStretch === "false" ? false : undefined;
    let size: Size;
    if (node.kind === "field") {
      const type = node.type || "InputField";
      if (type === "InputField") {
        const buttons = Number(layout.fieldButtons ?? 2);
        const chars = width || Number(layout.dataChars || 15);
        const own = chars * CH + 10 + buttons * FIELD_BUTTON;
        const min = Math.min(Math.min(chars, 6) * CH + 10 + buttons * FIELD_BUTTON, own);
        const max = layout.maxWidth ? Math.max(Number(layout.maxWidth) * CH + 10, own) : yes(layout.autoMaxWidth) && !width ? Math.max(FIELD_MAX, own) : width ? own : INF;
        const stretch = explicit ?? (layout.defStretch === false ? false : true);
        const title = titleWidth(node);
        size = { nat: own + title, min: min + title, max: max >= INF ? INF : max + title, stretch };
      } else if (type === "CheckBoxField") {
        const own = 14 + 6 + textWidth(label(node));
        size = { nat: own, min: own, max: explicit ? INF : own, stretch: !!explicit };
      } else {
        const own = (width || 24) * CH + titleWidth(node);
        size = { nat: own, min: Math.min(own, 100), max: explicit === false ? own : INF, stretch: explicit ?? type !== "LabelField" };
      }
    } else if (node.kind === "button") {
      const type = node.type || "CommandBarButton";
      const title = label(node);
      const rep = String(layout.representation || "Auto");
      const pic = !!layout.picture && rep !== "Text";
      const own = type === "Hyperlink" || type === "CommandBarHyperlink" ? textWidth(title)
        : width ? width * CH
        : rep === "Picture" && pic ? 30
        : textWidth(title, 7) + 25 + (pic ? 20 : 0); // text of the button font (~7 px per character, measured on EDT) + paddings
      size = { nat: own, min: own, max: explicit ? INF : own, stretch: !!explicit };
    } else if (node.kind === "decoration") {
      const own = width ? width * CH : node.type === "Picture" ? 32 : textWidth(label(node) || node.name);
      size = { nat: own, min: own, max: explicit ? INF : own, stretch: !!explicit };
    } else if (node.kind === "table") {
      const own = width ? width * CH : 300;
      size = { nat: own, min: Math.min(own, 100), max: explicit === false ? own : INF, stretch: explicit ?? true };
    } else if (node.kind === "autoCommandBar" || (node.kind === "group" && (node.type === "CommandBar" || node.type === "ButtonGroup"))) {
      const own = (node.children || []).filter(shown).reduce((sum, child) => sum + measure(child).nat + 4, 40);
      size = { nat: own, min: 0, max: INF, stretch: true };
    } else if (node.kind === "group" || node.kind === "form") {
      const parts = (node.children || []).filter(shown).map(measure);
      const row = node.type !== "Pages" && isRow(node);
      const content = parts.length ? (row ? parts.reduce((sum, part) => sum + part.nat, 0) + GAP * (parts.length - 1) : Math.max(...parts.map((part) => part.nat))) : 0;
      const contentMin = parts.length ? (row ? parts.reduce((sum, part) => sum + part.min, 0) + GAP * (parts.length - 1) : Math.max(...parts.map((part) => part.min))) : 0;
      const pad = String(layout.representation || "None") === "None" || String(layout.representation) === "WeakSeparation" ? 0 : 18;
      const nat = Math.max(content + pad, width * CH);
      const stretch = explicit ?? parts.some((part) => part.stretch);
      size = { nat, min: stretch ? Math.min(contentMin + pad, nat) : nat, max: stretch ? INF : nat, stretch };
    } else {
      size = { nat: 100, min: 50, max: INF, stretch: false };
    }
    memo.set(node.key, size);
    return size;
  };
  return measure;
}

/** The place of an item in its parent: free width shared in proportion to the natural widths, within min / max. */
export function placeOf(size: Size, row: boolean): CSSProperties {
  const max = size.max >= INF ? undefined : size.max;
  if (row) return size.stretch ? { flex: `${Math.max(size.nat, 1)} 1 ${size.nat}px`, minWidth: size.min, maxWidth: max } : { flex: `0 0 ${size.nat}px`, width: size.nat };
  return size.stretch ? { alignSelf: "stretch", minWidth: Math.min(size.min, size.nat), maxWidth: max } : { alignSelf: "flex-start", width: size.nat, maxWidth: "100%" };
}

/**
 * The widths the row of a group gets in a container of ``width`` px - what the flex boxes of ``placeOf`` give in the
 * browser, computed (CSS flex-grow with min / max clamping), for tests and for the check against EDT.
 */
export function distribute(sizes: Size[], width: number, gap = GAP): number[] {
  const out = sizes.map((size) => size.nat);
  const free0 = width - gap * Math.max(0, sizes.length - 1) - out.reduce((sum, value) => sum + value, 0);
  const frozen = sizes.map((size) => !size.stretch);
  let free = free0;
  for (let round = 0; round < sizes.length + 1; round++) {
    const growing = sizes.map((size, index) => (frozen[index] ? 0 : Math.max(size.nat, 1)));
    const total = growing.reduce((sum, value) => sum + value, 0);
    if (!total) break;
    const next = sizes.map((size, index) => (frozen[index] ? out[index] : size.nat + (free * growing[index]) / total));
    let violation = false;
    next.forEach((value, index) => {
      if (frozen[index]) return;
      const size = sizes[index];
      const clamped = Math.min(Math.max(value, size.min), size.max);
      if (clamped !== value) { out[index] = clamped; frozen[index] = true; violation = true; }
    });
    if (!violation) { next.forEach((value, index) => { if (!frozen[index]) out[index] = value; }); break; }
    free = width - gap * Math.max(0, sizes.length - 1) - sizes.reduce((sum, size, index) => sum + (frozen[index] ? out[index] : size.nat), 0);
  }
  return out;
}

/**
 * The widths of every shown element of a form in a window of ``width`` px - the same as the flex boxes of FormCanvas give
 * (a row: ``distribute``; a column: a stretched element takes the width within its min / max, the rest - its natural
 * width). For the check of the layout against EDT without a browser. ``padding`` - the margins of the body (12 + 20).
 */
export function layoutWidths(root: FormNode, width: number, shown: (node: FormNode) => boolean, measure: (node: FormNode) => Size,
  padding = 32): Map<string, number> {
  const out = new Map<string, number>();
  const walk = (node: FormNode, own: number) => {
    out.set(node.key, own);
    if (node.kind !== "group" && node.kind !== "form") return;
    const pad = String(L(node).representation || "None") === "None" || String(L(node).representation) === "WeakSeparation" ? 0 : 18;
    const inner = own - pad;
    const list = (node.children || []).filter(shown);
    if (node.type !== "Pages" && isRow(node)) {
      const parts = distribute(list.map(measure), inner);
      list.forEach((child, index) => walk(child, parts[index]));
    } else {
      list.forEach((child) => {
        const size = measure(child);
        walk(child, size.stretch ? Math.min(Math.max(inner, Math.min(size.min, size.nat)), size.max) : Math.min(size.nat, inner));
      });
    }
  };
  walk(root, width - padding);
  return out;
}
