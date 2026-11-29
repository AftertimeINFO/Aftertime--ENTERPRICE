/**
 * The model of a form for drawing (plugin «Макети інтерфейсу», mockups 0.1.0): the JSON of the Nakidka core
 * (``{"Элемент": {"Тип": "Форма", ...}}``) turned into a small typed tree. Unknown elements stay as ``unknown`` so a newer
 * Nakidka never breaks the view.
 */
export type Align = "left" | "center" | "right" | "stretch";

export type FButton = { kind: "button"; title: string; picture?: string; isDefault: boolean; items?: FButton[]; separator?: boolean };
export type FInputButtons = { choice: boolean; list: boolean; clear: boolean; open: boolean; spin: boolean };
export type FColumn = { id: string; title: string; align: Align; checkbox: boolean; children: FColumn[] };
export type FRow = { cells: Record<string, { value: string; checkbox: boolean; checked: boolean }>; rows: FRow[] };

export type FNode =
  | { kind: "commandBar"; buttons: FButton[]; align: Align }
  | FButton
  | { kind: "input"; title: string; value: string; multiline: boolean; height: number; buttons: FInputButtons; align: Align; typeName: string }
  | { kind: "label"; text: string; color?: string; align: Align }
  | { kind: "checkbox"; title: string; checked: boolean; toggle: boolean; titleRight: boolean; align: Align }
  | { kind: "radio"; title: string; options: string[]; selected: number; tumbler: boolean; align: Align }
  | { kind: "columns"; children: FNode[] }
  | { kind: "group"; title: string; look: "none" | "weak" | "usual" | "strong"; behavior: "none" | "collapsible" | "popup"; children: FNode[] }
  | { kind: "line"; children: FNode[] }
  | { kind: "pages"; pages: { title: string; children: FNode[] }[] }
  | { kind: "table"; tree: boolean; columns: FColumn[]; rows: FRow[] }
  | { kind: "unknown"; type: string; title: string };

export type FForm = { title: string; children: FNode[] };

type Raw = Record<string, any>;

const props = (raw: Raw): Raw => raw?.["НаборСвойств"] || {};
const title = (raw: Raw): string => String(props(raw)["Заголовок"] ?? "");
const yes = (value: unknown) => value === true || value === "Истина" || value === "true";

export function align(raw: Raw): Align {
  const p = props(raw);
  if (yes(p["РастягиватьПоГоризонтали"])) return "stretch";
  const value = String(p["ГоризонтальноеПоложениеВГруппе"] ?? p["ГоризонтальноеПоложение"] ?? "");
  return value === "Право" ? "right" : value === "Центр" ? "center" : "left";
}

const LOOKS: Record<string, "none" | "weak" | "usual" | "strong"> = { "СлабоеВыделение": "weak", "ОбычноеВыделение": "usual", "СильноеВыделение": "strong", "Нет": "none" };
const BEHAVIORS: Record<string, "collapsible" | "popup"> = { "Свертываемая": "collapsible", "Всплывающая": "popup" };

function typeName(raw: Raw): string {
  const types: string[] = raw?.["ОписаниеТипов"]?.["Типы"] || [];
  return types.join(", ");
}

function button(raw: Raw): FButton {
  const type = raw["Тип"];
  if (type === "ГруппаКнопок") return { kind: "button", title: "", isDefault: false, separator: true, items: (raw["Элементы"] || []).map(button) };
  const result: FButton = { kind: "button", title: title(raw), picture: props(raw)["Картинка"] ? String(props(raw)["Картинка"]) : undefined, isDefault: yes(props(raw)["КнопкаПоУмолчанию"]) };
  if (type === "Подменю") result.items = (raw["Элементы"] || []).map(button);
  return result;
}

function column(raw: Raw): FColumn {
  return {
    id: String(raw["УИДАтрибута"] ?? raw["УИД"] ?? ""),
    title: title(raw),
    align: align(raw),
    checkbox: Boolean(raw["ЕстьФлажок"]),
    children: (raw["Колонки"] || []).map(column),
  };
}

function row(raw: Raw): FRow {
  const cells: FRow["cells"] = {};
  for (const [key, cell] of Object.entries<Raw>(raw["Ячейки"] || {})) {
    cells[key] = { value: String(cell?.["Значение"] ?? ""), checkbox: Boolean(cell?.["ЕстьФлажок"]), checked: Boolean(cell?.["ЗначениеФлажка"]) };
  }
  return { cells, rows: (raw["Строки"] || []).map(row) };
}

export function node(raw: Raw): FNode {
  const type = String(raw?.["Тип"] ?? "");
  const p = props(raw);
  const children = () => (raw["Элементы"] || []).map(node);
  switch (type) {
    case "КоманднаяПанель":
      return { kind: "commandBar", buttons: (raw["Элементы"] || []).map(button), align: align(raw) };
    case "КнопкаФормы":
    case "Подменю":
    case "ГруппаКнопок":
      return button(raw);
    case "ПолеВвода":
      return {
        kind: "input", title: title(raw), value: String(raw["Значение"] ?? ""), multiline: yes(p["МногострочныйРежим"]),
        height: Number(p["Высота"]) || 1, align: align(raw), typeName: typeName(raw),
        buttons: { choice: yes(p["КнопкаВыбора"]), list: yes(p["КнопкаВыпадающегоСписка"]), clear: yes(p["КнопкаОчистки"]), open: yes(p["КнопкаОткрытия"]), spin: yes(p["КнопкаРегулирования"]) },
      };
    case "Надпись":
      return { kind: "label", text: title(raw), color: p["ЦветТекста"] ? String(p["ЦветТекста"]) : undefined, align: align(raw) };
    case "ПолеФлажка":
      return { kind: "checkbox", title: title(raw), checked: yes(raw["Значение"]), toggle: p["ВидФлажка"] === "Выключатель", titleRight: p["ПоложениеЗаголовка"] === "Право", align: align(raw) };
    case "ПолеПереключателя": {
      const options: string[] = Array.isArray(p["СписокВыбора"]) ? p["СписокВыбора"].map(String) : [];
      return { kind: "radio", title: title(raw), options, selected: Number(raw["Значение"]) || 0, tumbler: p["ВидПереключателя"] === "Тумблер", align: align(raw) };
    }
    case "ГоризонтальнаяГруппа":
      return { kind: "columns", children: children() };
    case "ВертикальнаяГруппа":
      return { kind: "group", title: title(raw), look: LOOKS[String(p["Отображение"] ?? "")] ?? "none", behavior: BEHAVIORS[String(p["Поведение"] ?? "")] ?? "none", children: children() };
    case "ОднострочнаяГруппа":
      return { kind: "line", children: children() };
    case "Страницы":
      return { kind: "pages", pages: (raw["Элементы"] || []).map((page: Raw) => ({ title: title(page), children: (page["Элементы"] || []).map(node) })) };
    case "Страница":
      return { kind: "pages", pages: [{ title: title(raw), children: children() }] };
    case "Таблица":
    case "Дерево":
      return { kind: "table", tree: type === "Дерево", columns: (raw["Колонки"] || []).map(column), rows: (raw["Строки"] || []).map(row) };
    default:
      return { kind: "unknown", type, title: title(raw) };
  }
}

/** The form of a parsed model; null when the model has no form (empty text or a parse error). */
export function toForm(model: Raw | null | undefined): FForm | null {
  const root = model?.["Элемент"];
  if (!root || root["Тип"] !== "Форма") return null;
  return { title: title(root), children: (root["Элементы"] || []).map(node) };
}

/** Leaf columns of a header in order (the cells of a row are keyed by their id). */
export function leafColumns(columns: FColumn[]): FColumn[] {
  return columns.flatMap((item) => (item.children.length ? leafColumns(item.children) : [item]));
}

/** Depth of the header: 1 without column groups. */
export function headerDepth(columns: FColumn[]): number {
  return columns.reduce((depth, item) => Math.max(depth, 1 + (item.children.length ? headerDepth(item.children) : 0)), 0);
}

/** Rows of a tree flattened with their level, for drawing as table rows. */
export function flatRows(rows: FRow[], level = 0): { row: FRow; level: number; hasChildren: boolean }[] {
  return rows.flatMap((item) => [{ row: item, level, hasChildren: item.rows.length > 0 }, ...flatRows(item.rows, level + 1)]);
}

/** Counts of elements by kind: a one-line summary of a mockup. */
export function summary(form: FForm | null): Record<string, number> {
  const counts: Record<string, number> = {};
  const walk = (items: FNode[]) => {
    for (const item of items) {
      counts[item.kind] = (counts[item.kind] || 0) + 1;
      if ("children" in item && Array.isArray(item.children)) walk(item.children);
      if (item.kind === "pages") item.pages.forEach((page) => walk(page.children));
    }
  };
  if (form) walk(form.children);
  return counts;
}

/** A friendlier message for a parse failure of the Nakidka core (its own messages are internal). */
export function parseHint(error: string): string {
  return `Макет не розібрано (${error}). Часті причини: у рядку «---» таблиці перед «:» один «-» (треба «--:»); `
    + "сторінка «/…» одразу після групи колонок; «+» у значенні поля всередині групи; роздільник «-» поза підменю.";
}
