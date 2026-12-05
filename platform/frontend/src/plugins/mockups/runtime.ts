/**
 * The runtime of a mockup v2 (plugin «Макети інтерфейсу», mockups 0.2.0): state, expressions, events, conditional
 * appearance and the run of scenarios. No React and no DOM here - the same code draws the form («Тестування») and runs
 * the acceptance scenarios, so what passes in a scenario is what a person sees.
 *
 * Expressions are a read-only subset of JavaScript evaluated by our own parser (never ``eval``): literals, paths
 * (``state.x``, ``data.list[0].y``, ``row.n``), operators, ``?:`` and a fixed set of functions. A mock value written as a
 * string is literal text unless it starts with ``=`` (``value: "= state.client.name"``); conditions (``show``, ``when``,
 * ``rows``, ``expect``, ``disabled``) are always expressions.
 */
export type Row = Record<string, any>;
export type Mark = "base" | "added" | "modified" | "removed" | "moved";
export type El = Row & { name: string; kind: string; title?: string; children?: El[]; _mark?: Mark; _was?: Row };
export type CForm = { id: string; title: string; source?: string | null; children: El[]; /** 0.7.0: the layout of the window (.form) */ layout?: Row };
export type Compiled = { forms: CForm[]; spec: { state?: Row; data?: Row; scenarios?: Scenario[] }; problems: string[] };
export type Step = Row;
export type Scenario = { name: string; steps: Step[] };
export type StepResult = { index: number; step: Step; ok: boolean; error?: string };
export type ScenarioResult = { name: string; ok: boolean; steps: StepResult[]; error?: string };

// ------------------------------------------------------------------ expressions

type Tok = { t: "num" | "str" | "id" | "op" | "end"; v: any; at: number };
const OPS = ["===", "!==", "==", "!=", "<=", ">=", "&&", "||", "?", ":", "<", ">", "+", "-", "*", "/", "%", "!", "(", ")", "[", "]", ".", ","];

function tokens(src: string): Tok[] {
  const out: Tok[] = [];
  let i = 0;
  while (i < src.length) {
    const c = src[i];
    if (/\s/.test(c)) { i++; continue; }
    if (/[0-9]/.test(c)) {
      const m = /^[0-9]+(\.[0-9]+)?/.exec(src.slice(i))!;
      out.push({ t: "num", v: Number(m[0]), at: i }); i += m[0].length; continue;
    }
    if (c === "'" || c === '"') {
      let j = i + 1, s = "";
      while (j < src.length && src[j] !== c) { if (src[j] === "\\" && j + 1 < src.length) { s += src[j + 1]; j += 2; } else s += src[j++]; }
      if (j >= src.length) throw new Error(`незакритий рядок (позиція ${i + 1})`);
      out.push({ t: "str", v: s, at: i }); i = j + 1; continue;
    }
    if (/[A-Za-z_Ѐ-ӿ]/.test(c)) {
      const m = /^[A-Za-z_Ѐ-ӿ][A-Za-z0-9_Ѐ-ӿ]*/.exec(src.slice(i))!;
      out.push({ t: "id", v: m[0], at: i }); i += m[0].length; continue;
    }
    const op = OPS.find((item) => src.startsWith(item, i));
    if (!op) throw new Error(`незрозумілий символ «${c}» (позиція ${i + 1})`);
    out.push({ t: "op", v: op, at: i }); i += op.length;
  }
  out.push({ t: "end", v: null, at: src.length });
  return out;
}

type Node =
  | { k: "lit"; v: any } | { k: "id"; n: string } | { k: "get"; o: Node; p: Node } | { k: "call"; f: string; a: Node[] }
  | { k: "un"; op: string; a: Node } | { k: "bin"; op: string; a: Node; b: Node } | { k: "if"; c: Node; a: Node; b: Node } | { k: "list"; items: Node[] };

const PREC: Record<string, number> = { "||": 1, "&&": 2, "==": 3, "!=": 3, "===": 3, "!==": 3, "<": 4, ">": 4, "<=": 4, ">=": 4, "+": 5, "-": 5, "*": 6, "/": 6, "%": 6 };

function parse(src: string): Node {
  const ts = tokens(src);
  let p = 0;
  const peek = () => ts[p];
  const eat = (v?: string) => {
    const tok = ts[p];
    if (v !== undefined && !(tok.t === "op" && tok.v === v)) throw new Error(`очікувалось «${v}» (позиція ${tok.at + 1})`);
    p++;
    return tok;
  };
  const primary = (): Node => {
    const tok = eat();
    let node: Node;
    if (tok.t === "num" || tok.t === "str") node = { k: "lit", v: tok.v };
    else if (tok.t === "id") {
      if (tok.v === "true" || tok.v === "false") node = { k: "lit", v: tok.v === "true" };
      else if (tok.v === "null" || tok.v === "undefined") node = { k: "lit", v: null };
      else if (peek().t === "op" && peek().v === "(") {
        eat("(");
        const args: Node[] = [];
        if (!(peek().t === "op" && peek().v === ")")) { args.push(expr()); while (peek().t === "op" && peek().v === ",") { eat(","); args.push(expr()); } }
        eat(")");
        node = { k: "call", f: tok.v, a: args };
      } else node = { k: "id", n: tok.v };
    } else if (tok.t === "op" && tok.v === "(") { node = expr(); eat(")"); }
    else if (tok.t === "op" && tok.v === "[") {
      const items: Node[] = [];
      if (!(peek().t === "op" && peek().v === "]")) { items.push(expr()); while (peek().t === "op" && peek().v === ",") { eat(","); items.push(expr()); } }
      eat("]");
      node = { k: "list", items };
    } else if (tok.t === "op" && (tok.v === "!" || tok.v === "-")) return { k: "un", op: tok.v, a: unary() };
    else throw new Error(`незрозуміле «${tok.v ?? "кінець"}» (позиція ${tok.at + 1})`);
    for (;;) {
      const next = peek();
      if (next.t === "op" && next.v === ".") { eat("."); const id = eat(); if (id.t !== "id") throw new Error(`після «.» потрібне ім'я (позиція ${id.at + 1})`); node = { k: "get", o: node, p: { k: "lit", v: id.v } }; }
      else if (next.t === "op" && next.v === "[") { eat("["); const key = expr(); eat("]"); node = { k: "get", o: node, p: key }; }
      else return node;
    }
  };
  const unary = (): Node => primary();
  const binary = (min: number): Node => {
    let left = unary();
    for (;;) {
      const tok = peek();
      const prec = tok.t === "op" ? PREC[tok.v] : undefined;
      if (prec === undefined || prec < min) return left;
      eat();
      left = { k: "bin", op: tok.v, a: left, b: binary(prec + 1) };
    }
  };
  const expr = (): Node => {
    const cond = binary(1);
    if (peek().t === "op" && peek().v === "?") { eat("?"); const a = expr(); eat(":"); const b = expr(); return { k: "if", c: cond, a, b }; }
    return cond;
  };
  const node = expr();
  if (peek().t !== "end") throw new Error(`зайве «${peek().v}» (позиція ${peek().at + 1})`);
  return node;
}

const cache = new Map<string, Node>();
const list = (value: any): any[] => (Array.isArray(value) ? value : value == null ? [] : [value]);
const field = (item: any, name: any) => (item == null ? undefined : item[name]);

export const FUNCTIONS: Record<string, (...args: any[]) => any> = {
  len: (x) => (x == null ? 0 : Array.isArray(x) || typeof x === "string" ? x.length : Object.keys(x).length),
  includes: (items, x) => (typeof items === "string" ? items.includes(String(x ?? "")) : list(items).includes(x)),
  join: (items, sep = ", ") => list(items).join(sep),
  count: (items, name, value) => list(items).filter((item) => (value === undefined ? !!field(item, name) : field(item, name) === value)).length,
  find: (items, name, value) => list(items).find((item) => field(item, name) === value) ?? null,
  filter: (items, name, value) => list(items).filter((item) => (value === undefined ? !!field(item, name) : field(item, name) === value)),
  sum: (items, name) => list(items).reduce((total, item) => total + (Number(name === undefined ? item : field(item, name)) || 0), 0),
  str: (x) => (x == null ? "" : String(x)),
  max: (...xs) => Math.max(...xs.flat().map(Number)),
  min: (...xs) => Math.min(...xs.flat().map(Number)),
  keys: (x) => (x && typeof x === "object" ? Object.keys(x) : []),
};

function run(node: Node, ctx: Row, fns: Record<string, (...args: any[]) => any>): any {
  switch (node.k) {
    case "lit": return node.v;
    case "id": return Object.prototype.hasOwnProperty.call(ctx, node.n) ? ctx[node.n] : undefined;
    case "list": return node.items.map((item) => run(item, ctx, fns));
    case "get": {
      const object = run(node.o, ctx, fns);
      const key = run(node.p, ctx, fns);
      if (object == null || key === "__proto__" || key === "constructor" || key === "prototype") return undefined;
      return Object.prototype.hasOwnProperty.call(object, key) || (Array.isArray(object) && key === "length") ? object[key] : undefined;
    }
    case "call": {
      const fn = fns[node.f];
      if (!fn) throw new Error(`функції ${node.f}() немає`);
      return fn(...node.a.map((item) => run(item, ctx, fns)));
    }
    case "un": { const value = run(node.a, ctx, fns); return node.op === "!" ? !value : -value; }
    case "if": return run(node.c, ctx, fns) ? run(node.a, ctx, fns) : run(node.b, ctx, fns);
    case "bin": {
      if (node.op === "&&") return run(node.a, ctx, fns) && run(node.b, ctx, fns);
      if (node.op === "||") return run(node.a, ctx, fns) || run(node.b, ctx, fns);
      const a = run(node.a, ctx, fns), b = run(node.b, ctx, fns);
      switch (node.op) {
        case "==": case "===": return a === b || (a != null && b != null && String(a) === String(b) && (typeof a === "number" || typeof b === "number"));
        case "!=": case "!==": return !(a === b || (a != null && b != null && String(a) === String(b) && (typeof a === "number" || typeof b === "number")));
        case "<": return a < b; case ">": return a > b; case "<=": return a <= b; case ">=": return a >= b;
        case "+": return a + b; case "-": return a - b; case "*": return a * b; case "/": return a / b; case "%": return a % b;
      }
    }
  }
  return undefined;
}

/** Evaluates an expression (``= ...`` allowed) against a context; throws a readable error. */
export function evaluate(source: string, ctx: Row, fns: Record<string, (...args: any[]) => any> = FUNCTIONS): any {
  const text = String(source).trim().replace(/^=\s*/, "");
  let node = cache.get(text);
  if (!node) {
    try { node = parse(text); } catch (error: any) { throw new Error(`вираз «${text}»: ${error.message}`); }
    cache.set(text, node);
  }
  try { return run(node, ctx, fns); } catch (error: any) { throw new Error(`вираз «${text}»: ${error.message}`); }
}

/** A mock value: ``= expr`` is evaluated, anything else is the value itself (text, number, list). */
export function valueOf(value: any, ctx: Row): any {
  if (typeof value === "string" && value.trim().startsWith("=")) return evaluate(value, ctx);
  if (Array.isArray(value)) return value.map((item) => valueOf(item, ctx));
  return value;
}

// ------------------------------------------------------------------ the session of a mockup

export type CellView = { value: any; text: string; styles: string[]; badge?: string };

export class MockSession {
  state: Row = {};
  form: string;
  stack: string[] = [];
  message: string | null = null;
  /** mockups 0.5.0: the open number input (as ``ПоказатьВводЧисла`` of 1C) - the actions after it wait for ``answer``. */
  pending: { key: string; title: string; value: number; then: any; extra: Row } | null = null;
  log: string[] = [];
  errors: string[] = [];
  readonly data: Row;

  constructor(readonly compiled: Compiled, startForm?: string) {
    this.data = compiled.spec.data || {};
    this.form = startForm || compiled.forms[0]?.id || "";
    for (const [key, value] of Object.entries(compiled.spec.state || {})) {
      try { this.state[key] = valueOf(value, { data: this.data, state: this.state }); }
      catch (error: any) { this.errors.push(`state.${key}: ${error.message}`); }
    }
  }

  get current(): CForm | undefined { return this.compiled.forms.find((form) => form.id === this.form); }

  ctx(extra: Row = {}): Row {
    return { state: this.state, data: this.data, form: this.form, message: this.message, ...extra };
  }

  /** Evaluates; a broken expression is reported once and counts as ``fallback``. */
  safe(source: any, extra: Row = {}, fallback: any = undefined): any {
    try { return typeof source === "string" ? evaluate(source, this.ctx(extra)) : source; }
    catch (error: any) { if (!this.errors.includes(error.message)) this.errors.push(error.message); return fallback; }
  }

  mock(value: any, extra: Row = {}): any {
    try { return valueOf(value, this.ctx(extra)); }
    catch (error: any) { if (!this.errors.includes(error.message)) this.errors.push(error.message); return undefined; }
  }

  find(name: string, form = this.current): { el: El; path: El[] } | null {
    const walk = (items: El[], path: El[]): { el: El; path: El[] } | null => {
      for (const item of items) {
        if (item.name === name) return { el: item, path };
        const inner = walk(item.children || [], [...path, item]);
        if (inner) return inner;
      }
      return null;
    };
    return form ? walk(form.children, []) : null;
  }

  shown(el: El): boolean {
    if (el._mark === "removed") return false;
    if (el.visible === false && el.show === undefined) return false;
    if (el.show !== undefined) return !!this.safe(el.show, {}, false);
    return true;
  }

  visible(name: string): boolean {
    const found = this.find(name);
    return !!found && [...found.path, found.el].every((item) => this.shown(item));
  }

  /** Unavailable: ``disabled`` of the mockup, otherwise «Доступність» of the real form (0.4.0; 0.7.0 - ``layout.enabled``). */
  disabled(el: El): boolean {
    if (el.disabled !== undefined) return !!this.safe(el.disabled, {}, false);
    // mockups 0.7.0: the layout in the words of the .form (``enabled: "false"``); ``disabled`` - a base before 0.7.0
    return !!(el.layout && (el.layout.enabled === "false" || el.layout.enabled === false || el.layout.disabled));
  }

  value(el: El): any {
    if (el.bind) return this.state[el.bind];
    if (el.value !== undefined) return this.mock(el.value);
    return undefined;
  }

  label(el: El): string {
    if ((el.kind === "button" || el.kind === "decoration" || el.field === "label") && el.value !== undefined) return String(this.mock(el.value) ?? "");
    return el.title ?? "";
  }

  options(el: El): { value: any; title: string; badge?: string; style?: string }[] {
    const raw = el.options === undefined ? [] : this.mock(el.options);
    return list(raw).map((item) => (item && typeof item === "object"
      ? { value: item.value ?? item.id ?? item.title, title: String(this.mock(item.title ?? item.value ?? "") ?? ""),
          badge: item.badge != null ? String(this.mock(item.badge) ?? "") : undefined, style: item.style != null ? String(this.mock(item.style) ?? "") : undefined }
      : { value: item, title: String(item) }));
  }

  /** Conditional appearance of an element or of a table cell: styles, replaced text, badge. */
  appearance(el: El, extra: Row, text: string): { styles: string[]; text: string; badge?: string } {
    const styles: string[] = [];
    let badge: string | undefined;
    for (const rule of list(el.appearance)) {
      if (!rule || typeof rule !== "object") continue;
      if (rule.when !== undefined && !this.safe(rule.when, extra, false)) continue;
      if (rule.style) styles.push(...String(rule.style).split(/[\s,]+/).filter(Boolean));
      if (rule.text !== undefined) text = String(this.mock(rule.text, extra) ?? "");
      if (rule.badge !== undefined) { const value = this.mock(rule.badge, extra); if (value != null && value !== "") badge = String(value); }
    }
    return { styles, text, badge };
  }

  styles(name: string): string[] {
    const found = this.find(name);
    if (!found) return [];
    const value = this.value(found.el);
    return this.appearance(found.el, { value }, "").styles;
  }

  text(name: string): string {
    const found = this.find(name);
    if (!found) return "";
    const el = found.el;
    if (el.kind === "field" && el.field !== "label") {
      const value = this.value(el);
      if (el.field === "radio") { const option = this.options(el).find((item) => item.value === value); return option ? option.title : String(value ?? ""); }
      return this.appearance(el, { value }, value == null ? "" : String(value)).text;
    }
    const label = this.label(el);
    return this.appearance(el, { value: label }, label).text;
  }

  rows(el: El): Row[] { return el.rows === undefined ? [] : list(this.safe(el.rows, {}, [])); }

  columns(el: El): Row[] {
    if (Array.isArray(el.columns)) return el.columns;
    return (el.children || []).filter((child) => child.kind === "field").map((child) => ({ name: child.name, title: child.title }));
  }

  cell(el: El, row: Row, index: number, column: Row): CellView {
    const extra = { row, index, col: column.name };
    const value = column.value !== undefined ? this.mock(column.value, extra) : row?.[column.name];
    const text = value == null ? "" : typeof value === "object" ? String(value.text ?? value.n ?? "") : String(value);
    const look = this.appearance(el, { ...extra, value }, text);
    return { value, text: look.text, styles: look.styles, badge: look.badge };
  }

  findRow(el: El, selector: any): number {
    const rows = this.rows(el);
    if (typeof selector === "number") return selector;
    if (typeof selector === "string" && /^\d+$/.test(selector)) return Number(selector);
    return rows.findIndex((row, index) => !!this.safe(String(selector), { row, index }, false));
  }

  // ---------------------------------------------------------------- events

  act(actions: any, extra: Row = {}): void {
    for (const action of list(actions)) {
      if (!action || typeof action !== "object") continue;
      if (action.set) for (const [key, value] of Object.entries(action.set)) this.state[key] = this.mock(value, extra);
      if (action.toggle) this.state[action.toggle] = !this.state[action.toggle];
      if (action.message !== undefined) { this.message = String(this.mock(action.message, extra) ?? ""); this.log.push(`Повідомлення: ${this.message}`); }
      if (action.open) {
        const id = String(this.mock(action.open, extra));
        if (!this.compiled.forms.some((form) => form.id === id)) throw new Error(`форми «${id}» у макеті немає`);
        this.stack.push(this.form);
        this.form = id;
        this.log.push(`Відкрито форму «${this.current?.title || id}»`);
      }
      if (action.close) { this.form = this.stack.pop() || this.form; this.log.push("Форму закрито"); }
      if (action.inputNumber) {
        // 0.5.0: standard number input of 1C (ПоказатьВводЧисла) - the dialog stays open, the rest goes to ``then``
        const ask = action.inputNumber;
        const key = String(ask.set ?? "");
        if (!key) throw new Error("inputNumber: не вказано ключ стану (set)");
        const title = String(this.mock(ask.title, extra) ?? "");
        const start = Number(ask.value !== undefined ? this.mock(ask.value, extra) : this.state[key]);
        this.pending = { key, title, value: Number.isFinite(start) ? start : 0, then: ask.then, extra };
        this.log.push(`Відкрито введення числа «${title}»`);
        return;
      }
    }
  }

  /** 0.5.0: answer of the open number input: a number - OK (writes ``state.<set>`` and runs ``then``), ``null`` - «Скасувати». */
  answer(value: any): void {
    const ask = this.pending;
    if (!ask) throw new Error("вікна введення числа немає");
    if (value === null || value === undefined || value === "") {
      this.pending = null;
      this.log.push(`Введення «${ask.title}» скасовано`);
      return;
    }
    const number = Number(String(value).replace(",", "."));
    if (!Number.isFinite(number)) throw new Error(`«${value}» - не число`);
    this.pending = null;
    this.state[ask.key] = number;
    this.log.push(`«${ask.title}» = ${number}`);
    this.act(ask.then, { ...ask.extra, value: number });
  }

  private modal(): void {
    if (this.pending) throw new Error(`відкрите вікно введення числа «${this.pending.title}»`);
  }

  click(name: string): void {
    this.modal();
    const found = this.find(name);
    if (!found) throw new Error(`елемента «${name}» у формі «${this.current?.title}» немає`);
    if (!this.visible(name)) throw new Error(`«${name}» не видно`);
    if (this.disabled(found.el)) throw new Error(`«${name}» недоступний`);
    this.log.push(`Натиснуто «${this.label(found.el) || name}»`);
    this.act(found.el.on?.click, { value: this.value(found.el) });
  }

  change(name: string, value: any): void {
    this.modal();
    const found = this.find(name);
    if (!found) throw new Error(`елемента «${name}» у формі «${this.current?.title}» немає`);
    if (!this.visible(name)) throw new Error(`«${name}» не видно`);
    if (found.el.bind) this.state[found.el.bind] = value;
    this.log.push(`«${found.el.title || name}» = ${typeof value === "object" ? JSON.stringify(value) : value}`);
    this.act(found.el.on?.change, { value });
  }

  cellClick(name: string, rowIndex: number, col: string): void {
    this.modal();
    const found = this.find(name);
    if (!found) throw new Error(`таблиці «${name}» немає`);
    if (!this.visible(name)) throw new Error(`«${name}» не видно`);
    const row = this.rows(found.el)[rowIndex];
    if (!row) throw new Error(`у таблиці «${name}» немає рядка ${rowIndex}`);
    const column = this.columns(found.el).find((item) => item.name === col) || { name: col };
    const cell = this.cell(found.el, row, rowIndex, column);
    this.log.push(`Клітинка «${name}» [${rowIndex}, ${col}] = ${cell.text}`);
    this.act(found.el.on?.cellClick, { row, index: rowIndex, col, value: cell.value });
  }

  /** Functions available in ``expect`` of a scenario. */
  checks(): Record<string, (...args: any[]) => any> {
    return {
      ...FUNCTIONS,
      visible: (name: string) => this.visible(name),
      dialog: () => (this.pending ? this.pending.title : null),
      text: (name: string) => this.text(name),
      styles: (name: string) => this.styles(name),
      rows: (name: string) => { const found = this.find(name); return found ? this.rows(found.el).length : 0; },
      cell: (name: string, selector: any, col: string) => {
        const found = this.find(name);
        if (!found) return null;
        const index = this.findRow(found.el, selector);
        const row = this.rows(found.el)[index];
        if (!row) return null;
        const column = this.columns(found.el).find((item) => item.name === col) || { name: col };
        return this.cell(found.el, row, index, column);
      },
    };
  }

  expect(source: string): boolean { return !!evaluate(source, this.ctx(), this.checks()); }

  step(step: Step): void {
    if (step.open !== undefined) {
      const id = String(step.open);
      if (!this.compiled.forms.some((form) => form.id === id)) throw new Error(`форми «${id}» у макеті немає`);
      this.form = id; this.stack = [];
    } else if (step.set) this.act({ set: step.set });
    else if (step.click !== undefined) {
      if (step.click && typeof step.click === "object") {
        const found = this.find(String(step.click.table));
        if (!found) throw new Error(`таблиці «${step.click.table}» немає`);
        const index = this.findRow(found.el, step.click.row);
        if (index < 0) throw new Error(`у «${step.click.table}» немає рядка «${step.click.row}»`);
        this.cellClick(String(step.click.table), index, String(step.click.col));
      } else this.click(String(step.click));
    } else if (step.answer !== undefined) this.answer(step.answer);
    else if (step.select || step.input) {
      const target = step.select || step.input;
      this.change(String(target.element), target.value);
    } else if (step.expect !== undefined) {
      let ok: boolean;
      try { ok = this.expect(String(step.expect)); } catch (error: any) { throw new Error(error.message); }
      if (!ok) throw new Error(`не виконано: ${step.expect}${step.note ? ` (${step.note})` : ""}`);
    } else throw new Error(`невідомий крок: ${JSON.stringify(step)}`);
  }
}

/** Runs one scenario on a fresh session; stops at the first failed step. */
export function runScenario(compiled: Compiled, scenario: Scenario): ScenarioResult {
  const session = new MockSession(compiled);
  const steps: StepResult[] = [];
  for (const [index, step] of (scenario.steps || []).entries()) {
    try { session.step(step); steps.push({ index, step, ok: true }); }
    catch (error: any) {
      steps.push({ index, step, ok: false, error: error.message });
      return { name: scenario.name, ok: false, steps, error: `крок ${index + 1}: ${error.message}` };
    }
  }
  if (session.errors.length) return { name: scenario.name, ok: false, steps, error: `помилки виразів: ${session.errors.join("; ")}` };
  return { name: scenario.name, ok: true, steps };
}

export function runAll(compiled: Compiled): ScenarioResult[] {
  return (compiled.spec.scenarios || []).map((scenario) => runScenario(compiled, scenario));
}
