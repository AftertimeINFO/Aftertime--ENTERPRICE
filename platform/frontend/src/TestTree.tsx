import { useEffect, useRef, useState, type DragEvent, type FormEvent } from "react";
import { api, type Row } from "./api";
import { formatDuration } from "./reports";
import { percent, relativeTime } from "./testsCatalog";
import { canDrop, dropPlan, groupOptions, type TreeNode, type TreeRow } from "./testGroups";
import { StatusBadge, Trend } from "./ui";

/** The cells of a test in the tests table (list and tree share them); ``depth`` indents the title in the tree. */
/** env_ai_dev#39 (1.1.1): кожен наступний рівень дерева зсуває іконку й кнопки рядка вправо (до 5 рівнів, далі - як п'ятий). */
export const leadIndent = (depth: number) => <i className="row-indent" aria-hidden="true" style={{ width: Math.min(Math.max(depth, 0), 5) * 12 }} />;

export function TestCells({ test, chosen, onChoose, depth = 0 }: { test: Row; chosen: boolean; onChoose: () => void; depth?: number }) {
  return <>
    <span className="row-lead" onClick={(event) => event.stopPropagation()}>
      <input type="checkbox" aria-label={`Вибрати ${test.title}`} checked={chosen} onChange={onChoose} />
      {leadIndent(depth)}
      <i className="row-kind test" title="Тест" aria-hidden="true">🧪</i>
      <i className="row-slot" aria-hidden="true" />
    </span>
    <span><StatusBadge status={test.status} /></span>
    <span className="tests-title" style={depth ? { paddingLeft: depth * 20 } : undefined}>
      <b>{test.title}</b>
      <small>{test.id}{test.suites?.length ? ` · ${test.suites.map((suite: Row) => suite.id).join(", ")}` : ""}{test.active ? "" : " · вилучено з набору"}</small>
      {test.binding && <em className="tag" title="Тест прив'язано до процесу BPMN">BPMN</em>}
      {test.manual && <em className="tag manual" title="Тест створено в Aftertime; стенд запускає його, коли він з'явиться в каталозі стенда">створено вручну</em>}
    </span>
    <span title={test.last_passed ? `Останній успішний: ${test.last_passed.launch || ""}` : "Успішного запуску ще не було"}>{test.last_passed ? relativeTime(test.last_passed.start) : "—"}{test.last_passed?.version ? <small className="run-version">{test.last_passed.version}</small> : null}</span>
    <span title={test.last?.live ? "Результат прогону Aftertime; звіт набору ще не імпортовано" : undefined}>{relativeTime(test.last?.start)}{test.last ? <small>{test.last.version ? <b className="run-version">{test.last.version}</b> : null}{test.last.version ? " · " : ""}{formatDuration(test.last.duration_ms)}{test.last.live ? " · з прогону" : ""}</small> : null}</span>
    <span><Trend statuses={test.trend} /></span>
    <span>{percent(test.pass_rate)}{test.flaky && <em className="tag warn" title="Результат змінювався кілька разів за останні запуски">нестабільний</em>}</span>
  </>;
}

type Creating = { kind: "group" | "test"; parent: string | null } | null;

type Props = {
  groups: Row[];
  rows: TreeRow[];
  selectedId: string | null;
  chosen: string[];
  setChosen: (update: (current: string[]) => string[]) => void;
  /** The table shows the tree order: a drop on a test puts the dragged tests before it. */
  ordered: boolean;
  creating: Creating;
  onCreating: (creating: Creating) => void;
  onToggle: (groupId: string) => void;
  /** Fold or unfold every group of the level of ``groupId`` (env_ai_dev#39). */
  onToggleLevel: (groupId: string) => void;
  onOpen: (test: Row) => void;
  onChanged: () => Promise<void> | void;
  onError: (message: string) => void;
};

const keyOf = (row: TreeRow) => (row.kind === "group" ? `g:${row.group.id}` : `t:${row.test.id}`);

/**
 * The tests table as a tree of groups (env_ai_dev#36): groups of any depth, drag & drop of tests and groups,
 * buttons to make a group, a subgroup or a test, rename and remove a group.
 */
export function TestTree({ groups, rows, selectedId, chosen, setChosen, ordered, creating, onCreating, onToggle, onToggleLevel, onOpen, onChanged, onError }: Props) {
  const dragging = useRef<TreeNode[] | null>(null);
  const [dragOn, setDragOn] = useState(false);
  const [hint, setHint] = useState<{ key: string; mode: "into" | "before" } | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [removing, setRemoving] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const act = async (action: () => Promise<unknown>) => {
    setBusy(true);
    try { await action(); await onChanged(); } catch (error) { onError(String(error)); } finally { setBusy(false); }
  };

  const startDrag = (event: DragEvent, node: TreeNode) => {
    // a checked test drags every checked test along
    const nodes: TreeNode[] = node.kind === "test" && chosen.includes(node.id) ? chosen.map((id) => ({ kind: "test", id })) : [node];
    dragging.current = nodes;
    event.dataTransfer.effectAllowed = "move";
    event.dataTransfer.setData("text/plain", nodes.map((item) => item.id).join(", "));
    setDragOn(true);
  };
  const endDrag = () => { dragging.current = null; setDragOn(false); setHint(null); };
  const planFor = (event: DragEvent, row: TreeRow | null) => {
    const box = (event.currentTarget as HTMLElement).getBoundingClientRect();
    const upper = event.clientY - box.top < box.height * 0.25;
    return dropPlan(dragging.current || [], row, upper, ordered);
  };
  const over = (event: DragEvent, row: TreeRow | null) => {
    const nodes = dragging.current;
    if (!nodes) return;
    const plan = planFor(event, row);
    if (!canDrop(groups, nodes, plan.parent)) { setHint(null); return; }
    event.preventDefault();
    event.dataTransfer.dropEffect = "move";
    const key = row ? keyOf(row) : "root";
    const mode = plan.before ? "before" : "into";
    if (hint?.key !== key || hint.mode !== mode) setHint({ key, mode });
  };
  const drop = (event: DragEvent, row: TreeRow | null) => {
    const nodes = dragging.current;
    if (!nodes) return;
    event.preventDefault();
    const plan = planFor(event, row);
    endDrag();
    if (!canDrop(groups, nodes, plan.parent)) return;
    act(() => api.moveInTestTree(nodes, plan.parent, plan.before));
  };
  const dropProps = (row: TreeRow | null) => ({
    onDragOver: (event: DragEvent) => over(event, row),
    onDrop: (event: DragEvent) => drop(event, row),
    onDragLeave: (event: DragEvent) => { if (!(event.currentTarget as HTMLElement).contains(event.relatedTarget as Node)) setHint(null); },
  });
  const hintClass = (row: TreeRow | null) => {
    const key = row ? keyOf(row) : "root";
    return hint?.key === key ? `drop-${hint.mode}` : "";
  };

  const creator = (parent: string | null, depth: number) => creating && creating.parent === parent
    ? <Creator key={`new:${parent}`} creating={creating} depth={depth} busy={busy} onCancel={() => onCreating(null)}
      onSave={(title, id) => act(async () => {
        if (creating.kind === "group") await api.createTestGroup(title, parent);
        else await api.createLabTest({ title, id: id || undefined, group_id: parent });
        onCreating(null);
      })} />
    : null;

  return <>
    {creator(null, 0)}
    {rows.map((row) => {
      if (row.kind === "test") {
        const test = row.test;
        return <div key={keyOf(row)} data-test={test.id} role="row" draggable
          className={`tests-row tree-test ${test.id === selectedId ? "selected" : ""} ${test.active ? "" : "retired"} ${hintClass(row)}`}
          onDragStart={(event) => startDrag(event, { kind: "test", id: test.id })} onDragEnd={endDrag} {...dropProps(row)}
          onClick={() => onOpen(test)}>
          <TestCells test={test} depth={row.depth + 1} chosen={chosen.includes(test.id)}
            onChoose={() => setChosen((current) => current.includes(test.id) ? current.filter((id) => id !== test.id) : [...current, test.id])} />
        </div>;
      }
      const { group, totals, depth, open, tests } = row;
      const parentOf = (item: Row) => item.parent_id || null;
      const levelOpen = rows.some((other) => other.kind === "group" && other.depth === depth && parentOf(other.group) === parentOf(group) && other.open);
      const all = tests.length > 0 && tests.every((id) => chosen.includes(id));
      const some = !all && tests.some((id) => chosen.includes(id));
      return <div key={keyOf(row)} role="rowgroup">
        <div role="row" draggable={editing !== group.id} data-group={group.id} aria-expanded={open}
          className={`tests-row tree-group ${hintClass(row)}`} {...dropProps(row)}
          onDragStart={(event) => startDrag(event, { kind: "group", id: group.id })} onDragEnd={endDrag}
          onClick={() => editing !== group.id && onToggle(group.id)}>
          <span className="row-lead" onClick={(event) => event.stopPropagation()}>
            <input type="checkbox" aria-label={`Вибрати всі тести групи ${group.title}`} checked={all} disabled={!tests.length}
              ref={(input) => { if (input) input.indeterminate = some; }}
              onChange={() => setChosen((current) => all ? current.filter((id) => !tests.includes(id)) : [...new Set([...current, ...tests])])} />
            {leadIndent(depth)}
            {/* env_ai_dev#39: папка - кнопка (відкрита/закрита), поруч - згорнути/розгорнути весь рівень */}
            <button type="button" className="row-kind group tree-folder" title={open ? "Згорнути групу" : "Розгорнути групу"}
              aria-label={open ? `Згорнути групу ${group.title}` : `Розгорнути групу ${group.title}`} aria-expanded={open}
              onClick={() => editing !== group.id && onToggle(group.id)}>{open ? "📂" : "📁"}</button>
            <button type="button" className="tree-toggle tree-level row-slot" title={levelOpen ? "Згорнути всі групи цього рівня" : "Розгорнути всі групи цього рівня"}
              aria-label={levelOpen ? `Згорнути всі групи рівня ${group.title}` : `Розгорнути всі групи рівня ${group.title}`}
              onClick={() => onToggleLevel(group.id)}>{levelOpen ? "⊟" : "⊞"}</button>
          </span>
          <span className="tree-totals" title={`Пройдено ${totals.passed}, збій ${totals.failed}, не запускались ${totals.never}`}>
            {totals.passed > 0 && <b className="ok">✓ {totals.passed}</b>}{totals.failed > 0 && <b className="bad">✕ {totals.failed}</b>}
          </span>
          <span className="tree-title" style={{ paddingLeft: depth * 20 }}>
            {editing === group.id
              ? <GroupEditor group={group} groups={groups} busy={busy} onCancel={() => setEditing(null)}
                onSave={(title, parent) => act(async () => {
                  if (title !== group.title) await api.updateTestGroup(group.id, { title });
                  if (parent !== (group.parent_id || null)) await api.moveInTestTree([{ kind: "group", id: group.id }], parent);
                  setEditing(null);
                })} />
              : <>
                <b>{group.title}</b>
                <small>{totals.tests} тест(ів)</small>
                <span className="tree-actions" onClick={(event) => event.stopPropagation()}>
                  <button type="button" title="Нова підгрупа в цій групі" disabled={busy} onClick={() => { if (!open) onToggle(group.id); onCreating({ kind: "group", parent: group.id }); }}>+ Підгрупа</button>
                  <button type="button" title="Новий тест у цій групі" disabled={busy} onClick={() => { if (!open) onToggle(group.id); onCreating({ kind: "test", parent: group.id }); }}>+ Тест</button>
                  <button type="button" title="Перейменувати або перемістити групу" aria-label={`Змінити групу ${group.title}`} disabled={busy} onClick={() => setEditing(group.id)}>Змінити</button>
                  <button type="button" className="danger-action" title="Видалити групу (її вміст перейде на рівень вище)" aria-label={`Видалити групу ${group.title}`}
                    disabled={busy} onClick={() => setRemoving(group.id)}>Видалити</button>
                </span>
              </>}
          </span>
        </div>
        {removing === group.id && <div className="tree-confirm" role="dialog" aria-label="Підтвердження видалення групи" style={{ paddingLeft: 60 + depth * 20 }}>
          Видалити групу <b>{group.title}</b>? Її підгрупи й тести ({totals.tests}) перейдуть на рівень вище; тести не видаляються.
          <button type="button" className="danger-action" disabled={busy} onClick={() => act(async () => { await api.deleteTestGroup(group.id); setRemoving(null); })}>Так, видалити</button>
          <button type="button" disabled={busy} onClick={() => setRemoving(null)}>Скасувати</button>
        </div>}
        {open && creator(group.id, depth + 1)}
      </div>;
    })}
    <div className={`tree-root-drop ${dragOn ? "on" : ""} ${hintClass(null)}`} {...dropProps(null)}>
      {dragOn ? "⤒ Перетягніть сюди, щоб винести на верхній рівень" : "Перетягуйте тести й групи мишею, щоб змінити групу або порядок"}
    </div>
  </>;
}

function Creator({ creating, depth, busy, onSave, onCancel }: {
  creating: NonNullable<Creating>; depth: number; busy: boolean; onSave: (title: string, id: string) => void; onCancel: () => void;
}) {
  const [title, setTitle] = useState("");
  const [id, setId] = useState("");
  const input = useRef<HTMLInputElement | null>(null);
  useEffect(() => { input.current?.focus(); }, []);
  const submit = (event: FormEvent) => { event.preventDefault(); if (title.trim()) onSave(title.trim(), id.trim()); };
  const group = creating.kind === "group";
  return <form className="tree-creator" style={{ paddingLeft: 60 + depth * 20 }} onSubmit={submit}
    onKeyDown={(event) => { if (event.key === "Escape") onCancel(); }} aria-label={group ? "Нова група" : "Новий тест"}>
    <span>{group ? "Нова група" : "Новий тест"}</span>
    <input ref={input} value={title} onChange={(event) => setTitle(event.target.value)} maxLength={group ? 300 : 500}
      placeholder={group ? "Назва групи" : "Назва тесту: що він перевіряє"} aria-label={group ? "Назва групи" : "Назва тесту"} />
    {!group && <input value={id} onChange={(event) => setId(event.target.value)} maxLength={100} pattern="[A-Za-z0-9][A-Za-z0-9._\-]*"
      placeholder="ідентифікатор (необов'язково)" aria-label="Ідентифікатор тесту" title="Латиниця, цифри, крапка, дефіс; порожньо - з назви" />}
    <button type="submit" className="primary" disabled={busy || !title.trim()}>Створити</button>
    <button type="button" onClick={onCancel}>Скасувати</button>
  </form>;
}

function GroupEditor({ group, groups, busy, onSave, onCancel }: {
  group: Row; groups: Row[]; busy: boolean; onSave: (title: string, parent: string | null) => void; onCancel: () => void;
}) {
  const [title, setTitle] = useState(group.title);
  const [parent, setParent] = useState<string>(group.parent_id || "");
  const submit = (event: FormEvent) => { event.preventDefault(); if (title.trim()) onSave(title.trim(), parent || null); };
  return <form className="tree-editor" onSubmit={submit} onClick={(event) => event.stopPropagation()}
    onKeyDown={(event) => { if (event.key === "Escape") onCancel(); }}>
    <input autoFocus value={title} onChange={(event) => setTitle(event.target.value)} maxLength={300} aria-label="Назва групи" />
    <select value={parent} onChange={(event) => setParent(event.target.value)} aria-label="Батьківська група">
      <option value="">— верхній рівень —</option>
      {groupOptions(groups, group.id).map((option) => <option key={option.id} value={option.id}>{option.label}</option>)}
    </select>
    <button type="submit" className="primary" disabled={busy || !title.trim()}>Зберегти</button>
    <button type="button" onClick={onCancel}>Скасувати</button>
  </form>;
}

/** «Group» of a test in its card: a keyboard way to move it (drag & drop does the same in the tree). */
export function TestGroupPicker({ test, onChanged, onError }: { test: Row; onChanged: () => void; onError: (message: string) => void }) {
  const [groups, setGroups] = useState<Row[] | null>(null);
  useEffect(() => { api.testGroups().then(setGroups, () => setGroups([])); }, []);
  if (!groups) return null;
  return <label className="test-group-pick">Група:{" "}
    <select value={test.group_id || ""} onChange={async (event) => {
      try { await api.moveInTestTree([{ kind: "test", id: test.id }], event.target.value || null); onChanged(); } catch (error) { onError(String(error)); }
    }}>
      <option value="">— без групи —</option>
      {groupOptions(groups).map((option) => <option key={option.id} value={option.id}>{option.label}</option>)}
    </select>
  </label>;
}
