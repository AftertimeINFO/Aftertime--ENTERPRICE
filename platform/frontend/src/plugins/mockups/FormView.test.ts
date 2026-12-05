import { describe, expect, it } from "vitest";
import compiledJson from "./fixtures/task-26089.compiled.json";
import { distribute, layoutWidths, makeShown, makeSizes, type FormNode } from "../../forms";
import { formTree } from "./FormView";
import { MockSession, type Compiled, type El } from "./runtime";

/** mockups 0.7.0: the form of a mockup is the tree of the canvas of the core (the layouter of EDT), built from the elements. */
const compiled = compiledJson as unknown as Compiled;
const find = (node: FormNode, name: string): FormNode | undefined =>
  node.name === name ? node : (node.children || []).map((child) => find(child, name)).find(Boolean);

describe("mockups form on the canvas of the core", () => {
  it("turns the elements of the mockup into the kinds and layout of EDT", () => {
    const session = new MockSession(compiled);
    const els = new Map<string, El>();
    const root = formTree(session.current!, els);
    expect(root.layout).toMatchObject({ group: "Vertical", commandBarLocation: "None" });
    expect(find(root, "ГруппаПанелей")).toMatchObject({ kind: "group", type: "UsualGroup", layout: { group: "AlwaysHorizontal" } });
    expect(find(root, "ВыдачаВПрокат")).toMatchObject({ kind: "button", type: "UsualButton", layout: { width: 20, horizontalStretch: true } });
    const added = find(root, "КомандаСклад")!;
    expect(added.kind).toBe("button");
    expect(els.get("КомандаСклад")!._mark).toBe("added");
    // the new button takes the size of its neighbours (0.4.1) - in the words of the .form now
    expect(added.layout).toMatchObject({ width: 20, horizontalStretch: true });
    const shown = makeShown((node) => { const el = els.get(node.key); return !el || session.shown(el); });
    const sizes = makeSizes(shown, "uk");
    expect(sizes(added)).toMatchObject({ nat: 200, stretch: true });
    const widths = layoutWidths(root, 1558, shown, sizes);
    expect(widths.get(find(root, "ГрСтолов")!.key)).toBeGreaterThan(1000);
    expect(distribute([sizes(added)], 300)).toEqual([300]);
  });

  it("builds the new form of the mockup (no source) with the default vertical layout", () => {
    const session = new MockSession(compiled, "sklad");
    const root = formTree(session.current!, new Map());
    expect(root.layout).toMatchObject({ group: "Vertical" });
    expect(root.children!.length).toBeGreaterThan(0);
  });
});
