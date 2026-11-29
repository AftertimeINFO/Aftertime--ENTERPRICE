import { describe, expect, it } from "vitest";
import { flatRows, headerDepth, leafColumns, parseHint, summary, toForm, type FNode } from "./formModel";
import { parseForm } from "./vendor/nakidka-core.js";

const form = (text: string) => {
  const result = parseForm(text, false);
  expect(result.error).toBeUndefined();
  return toForm(result.model)!;
};
const find = <K extends FNode["kind"]>(items: FNode[], kind: K): Extract<FNode, { kind: K }>[] => items.flatMap((item): any[] => [
  ...(item.kind === kind ? [item] : []),
  ...("children" in item && Array.isArray(item.children) ? find(item.children, kind) : []),
  ...(item.kind === "pages" ? item.pages.flatMap((page) => find(page.children, kind)) : []),
]);

describe("mockups: Nakidka model -> form", () => {
  it("keeps Ukrainian letters and reads fields, buttons and pages", () => {
    const f = form(`--- Видача спорядження ---
< Видати {КнопкаПоУмолчанию = Истина} | Записати | Друк
Друк
. Акт видачі
. -
. Договір >
Номер: 000123 & від: 01.12.2026
Клієнт: Іваненко Іван__ВО
/Оплата
  Оплата: (X)Готівка ( )Картка
  [ ] Друкувати чек
  Коментар: без зауважень
            ______
            ______
/Інше
  Зелений текст {ЦветТекста = Зеленый}
`);
    expect(f.title).toBe("Видача спорядження");
    const bar = find(f.children, "commandBar")[0];
    expect(bar.buttons.map((b) => b.title)).toEqual(["Видати", "Записати", "Друк"]);
    expect(bar.buttons[0].isDefault).toBe(true);
    expect(bar.buttons[2].items?.map((b) => (b.separator ? "-" : b.title))).toEqual(["Акт видачі", "-", "Договір"]);
    const inputs = find(f.children, "input");
    expect(inputs.map((i) => i.title)).toEqual(["Номер", "від", "Клієнт", "Коментар"]);
    expect(inputs[2].value).toBe("Іваненко Іван");
    expect(inputs[2].buttons).toMatchObject({ choice: true, open: true, list: false });
    expect(inputs[3].multiline).toBe(true);
    expect(find(f.children, "line")).toHaveLength(1);
    const pages = find(f.children, "pages")[0];
    expect(pages.pages.map((p) => p.title)).toEqual(["Оплата", "Інше"]);
    expect(find(f.children, "radio")[0]).toMatchObject({ title: "Оплата", options: ["Готівка", "Картка"], selected: 0 });
    expect(find(f.children, "checkbox")[0]).toMatchObject({ title: "Друкувати чек", checked: false, titleRight: true });
    expect(find(f.children, "label")[0]).toMatchObject({ text: "Зелений текст", color: "Зеленый" });
    expect(summary(f).input).toBe(4);
  });

  it("reads column groups and group looks", () => {
    const f = form(`--- Т ---
#Клієнт ###Застава
  Ім'я: Іван +Сума: 0,00
Після: 1
`);
    const columns = find(f.children, "columns")[0];
    expect(columns.children.map((c) => c.kind)).toEqual(["group", "group"]);
    const groups = find(f.children, "group");
    expect(groups.map((g) => [g.title, g.look])).toEqual([["Клієнт", "none"], ["Застава", "usual"]]);
    expect(find(f.children, "input").map((i) => i.title)).toEqual(["Ім'я", "Сума", "Після"]);
  });

  it("reads tables, trees, header groups and checkbox cells", () => {
    const table = find(form(`| -Рік- ||
| 2025 | 2026 |
| ---- | :--: |
| 1    | 2    |
`).children, "table")[0];
    expect(headerDepth(table.columns)).toBe(2);
    expect(leafColumns(table.columns).map((c) => [c.title, c.align])).toEqual([["2025", "left"], ["2026", "center"]]);
    const ids = leafColumns(table.columns).map((c) => c.id);
    expect(table.rows[0].cells[ids[1]].value).toBe("2");

    const tree = find(form(`| К | Ч |
| --- | --: |
| [X] Рядок | 1 |
| . Під | 2 |
`).children, "table")[0];
    expect(tree.tree).toBe(true);
    const flat = flatRows(tree.rows);
    expect(flat.map((r) => [r.level, r.hasChildren])).toEqual([[0, true], [1, false]]);
    const first = leafColumns(tree.columns)[0];
    expect(flat[0].row.cells[first.id]).toMatchObject({ value: "Рядок", checkbox: true, checked: true });
    expect(leafColumns(tree.columns)[1].align).toBe("right");
  });

  it("explains a parse error", () => {
    const result = parseForm("| К | Ч |\n| --- | -: |\n| а | 1 |\n", false);
    expect(result.error).toBeTruthy();
    expect(parseHint(result.error!)).toContain("«--:»");
    expect(toForm(null)).toBeNull();
  });
});
