import { describe, expect, it } from "vitest";
import compiledJson from "./fixtures/task-26089.compiled.json";
import { evaluate, MockSession, runAll, runScenario, valueOf, type Compiled } from "./runtime";

/** Fixture: the mockup of B24 #26089 compiled by the backend over the real form of РМОП from EDT
 * (regenerate: backend/app/plugins/builtin/mockups/examples/task-26089.yaml, see vendor/README.md). */
const compiled = compiledJson as unknown as Compiled;

describe("mockups runtime: expressions", () => {
  it("evaluates paths, operators, ternary and functions", () => {
    const ctx = { state: { n: 3, client: "ivan" }, data: { list: [{ v: "a", n: 1 }, { v: "b", n: 2 }], map: { "ski|170|C": 4 } } };
    expect(evaluate("state.n >= 2 && state.n <= 4", ctx)).toBe(true);
    expect(evaluate("data.map['ski|' + 170 + '|C']", ctx)).toBe(4);
    expect(evaluate("state.client == 'ivan' ? 'так' : 'ні'", ctx)).toBe("так");
    expect(evaluate("len(data.list) + sum(data.list, 'n')", ctx)).toBe(5);
    expect(evaluate("find(data.list, 'v', 'b').n", ctx)).toBe(2);
    expect(evaluate("includes(['M', 'L'], 'M') && !includes(state.none, 1)", ctx)).toBe(true);
    expect(evaluate("data.missing.deep.path", ctx)).toBeUndefined();
    expect(evaluate("'170' == 170", ctx)).toBe(true);
  });

  it("is read-only and refuses unknown things", () => {
    expect(evaluate("data.list.constructor", { data: { list: [] } })).toBeUndefined();
    expect(() => evaluate("alert(1)", {})).toThrow(/функції alert\(\) немає/);
    expect(() => evaluate("state.x = 1", {})).toThrow(/незрозумілий символ «=»/);
    expect(valueOf("Текст", {})).toBe("Текст");
    expect(valueOf("= 1 + 2", {})).toBe(3);
  });
});

describe("mockups runtime: task #26089 (real РМОП + new window «Склад»)", () => {
  it("compiled without problems: real base with new buttons, new form", () => {
    expect(compiled.problems).toEqual([]);
    expect(compiled.forms.map((form) => form.id)).toEqual(["rmop", "sklad"]);
    const session = new MockSession(compiled);
    expect(session.find("КомандаСклад")?.el._mark).toBe("added");
    expect(session.find("КомандаСклад")?.path.map((item) => item.name)).toEqual(["ГруппаПанелей", "ОперационнаяПанель", "ГруппаРабочая", "Кнопки"]);
    expect(session.find("ВыдачаВПрокат")?.el._mark).toBe("base");
    expect(session.text("Контрагент_Стол1")).toBe("Іваненко Іван");
  });

  it("runs every scenario of the acceptance plan green", () => {
    const results = runAll(compiled);
    const failed = results.filter((result) => !result.ok).map((result) => `${result.name}: ${result.error}`);
    expect(failed).toEqual([]);
    expect(results.length).toBe(11);
  });

  it("a wrong expectation fails with the step and the reason", () => {
    const result = runScenario(compiled, { name: "навмисно хибний", steps: [
      { open: "sklad" },
      { expect: "includes(cell('ЛыжиМатрица', 'row.size == 140', 'P').styles, 'green')", note: "0 шт не може бути зеленим" },
    ] });
    expect(result.ok).toBe(false);
    expect(result.error).toContain("крок 2: не виконано");
    expect(result.error).toContain("0 шт не може бути зеленим");
  });

  it("clicks, state and the right panel work like a person would use them", () => {
    const session = new MockSession(compiled, "rmop");
    session.click("ОткрытьСклад_Стол2");
    expect(session.form).toBe("sklad");
    expect(session.state).toMatchObject({ mode: "order", client: "olena" });
    expect(session.visible("ПраваяПанель")).toBe(false);
    const matrix = session.find("ЛыжиМатрица")!.el;
    session.cellClick("ЛыжиМатрица", session.findRow(matrix, "row.size == 150"), "B");
    expect(session.visible("ПраваяПанель")).toBe(true);
    expect(session.text("ПраваяПанельЗаголовок")).toBe("Лижі 150 см, категорія B");
    expect(session.rows(session.find("Единицы")!.el)).toHaveLength(3);
    expect(() => session.click("Забронировать")).toThrow(/не видно/);
    expect(session.log).toContain("Натиснуто «Склад»");
  });
});

describe("mockups runtime 0.5.0: number input and colored tabs (B24 #26089)", () => {
  const small: Compiled = {
    problems: [],
    forms: [{ id: "f", title: "Склад", children: [
      { name: "КнопкаРост", kind: "button", value: "= 'Зріст: ' + state.h",
        on: { click: [{ inputNumber: { set: "h", title: "Зріст, см", then: [{ message: "= 'Зріст ' + value" }] } }] } },
      { name: "Страницы", kind: "pages", children: [
        { name: "СтраницаЛыжи", kind: "page", title: "Лижі", appearance: [
          { when: "data.free[state.h] > 0", style: "green" },
          { when: "!(data.free[state.h] > 0) && data.near[state.h] > 0", style: "yellow" },
          { when: "!(data.free[state.h] > 0) && !(data.near[state.h] > 0)", style: "red" }] },
      ] },
    ] }],
    spec: { state: { h: 178 }, data: { free: { 178: 2, 182: 0, 150: 0 }, near: { 182: 3, 150: 0 } } },
  };

  it("opens the standard number input, OK writes the state and runs «then», Cancel keeps the value", () => {
    const session = new MockSession(small);
    session.click("КнопкаРост");
    expect(session.pending).toMatchObject({ key: "h", title: "Зріст, см", value: 178 });
    expect(session.expect("dialog() == 'Зріст, см'")).toBe(true);
    expect(() => session.click("КнопкаРост")).toThrow(/відкрите вікно введення числа/);
    session.answer("182");
    expect(session.state.h).toBe(182);
    expect(session.pending).toBeNull();
    expect(session.message).toBe("Зріст 182");
    expect(session.text("КнопкаРост")).toBe("Зріст: 182");
    session.click("КнопкаРост");
    session.answer(null);
    expect(session.state.h).toBe(182);
    expect(() => session.answer(1)).toThrow(/вікна введення числа немає/);
  });

  it("scenario step «answer» and the tab color by availability of the recommended size", () => {
    const session = new MockSession(small);
    expect(session.styles("СтраницаЛыжи")).toEqual(["green"]);
    session.step({ click: "КнопкаРост" });
    session.step({ answer: 182 });
    expect(session.styles("СтраницаЛыжи")).toEqual(["yellow"]);
    session.step({ click: "КнопкаРост" });
    session.step({ answer: "150" });
    session.step({ expect: "includes(styles('СтраницаЛыжи'), 'red') && dialog() == null" });
    expect(() => session.answer("abc")).toThrow(/вікна введення числа немає/);
    session.click("КнопкаРост");
    expect(() => session.answer("abc")).toThrow(/не число/);
  });
});
