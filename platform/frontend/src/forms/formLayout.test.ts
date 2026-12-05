import { describe, expect, it } from "vitest";
import tree from "./fixtures/rmop-tree.json";
import { distribute, layoutWidths, makeShown, makeSizes, titleOf, type FormNode } from "./formLayout";

/**
 * The layouter of EDT over the tree of app.forms (FormFile.tree() of
 * DataProcessor.РабочееМестоОператораПрокатаГорнолыжногоСнаряжения.Form.ФормаВыдачиВПрокат, the working copy of CORE_DEV on 04.12.2026 -
 * the one EDT was measured on).
 * EDT draws «Стол1/2/3» 444/520/522 px in a form 1558 px wide.
 */
const root = tree as unknown as FormNode;
const find = (node: FormNode, name: string): FormNode | undefined =>
  node.name === name ? node : (node.children || []).map((child) => find(child, name)).find(Boolean);

describe("layouter of EDT", () => {
  const shown = makeShown((node) => node.visible !== false);
  const sizes = makeSizes(shown, "ru");

  it("measures by the rules of EDT", () => {
    const issue = find(root, "ВыдачаВПрокат")!;
    expect(sizes(issue)).toMatchObject({ nat: 200, stretch: true });                   // width 20 x 10 px, stretched
    const date = find(root, "МоментВыдачи_Стол1")!;
    expect(shown(date)).toBe(false);                                                    // no <visible> - not shown
    const weight = find(root, "Био_Вес_Стол1")!;
    expect(sizes(weight).stretch).toBe(true);                                           // horizontalStretch of the file wins
    expect(titleOf(find(root, "ВыдачаВПрокат")!, "uk")).toBe("Видача у прокат");
  });

  it("shares a row in proportion to the natural widths, within min / max", () => {
    expect(distribute([{ nat: 100, min: 100, max: 100, stretch: false }, { nat: 100, min: 50, max: 100000, stretch: true },
      { nat: 300, min: 50, max: 100000, stretch: true }], 1020)).toEqual([100, 225, 675]);
    expect(distribute([{ nat: 100, min: 50, max: 150, stretch: true }, { nat: 100, min: 50, max: 100000, stretch: true }], 510)).toEqual([150, 350]);
  });

  it("gives the tables of the РМОП the widths of EDT (444/520/522 at 1558)", () => {
    const widths = layoutWidths(root, 1558, shown, sizes);
    const tables = ["Стол1", "Стол2", "Стол3"].map((name) => Math.round(widths.get(find(root, name)!.key) || 0));
    // EDT: 444 / 520 / 522; the layouter of the web gives the same within 2 %
    [444, 520, 522].forEach((want, index) => expect(Math.abs(tables[index] - want) / want).toBeLessThan(0.02));
  });
});
