import type { Row } from "./api";

/**
 * Tree of test groups (env_ai_dev#36): groups of any depth hold groups and tests. The tree is flattened into rows
 * of the tests table; a group shows the totals of every test under it.
 */
export type TreeNode = { kind: "group" | "test"; id: string };
export type GroupTotals = { tests: number; passed: number; failed: number; never: number };
export type TreeRow =
  | { kind: "group"; group: Row; depth: number; open: boolean; totals: GroupTotals; tests: string[] }
  | { kind: "test"; test: Row; depth: number };

const BAD = new Set(["failed", "broken"]);

export function childrenOf(groups: Row[]): Map<string | null, Row[]> {
  const known = new Set(groups.map((group) => group.id));
  const result = new Map<string | null, Row[]>();
  for (const group of groups) {
    // a parent that is gone (deleted elsewhere) puts the group into the root, so nothing gets lost
    const parent = group.parent_id && known.has(group.parent_id) ? group.parent_id : null;
    result.set(parent, [...(result.get(parent) || []), group]);
  }
  for (const list of result.values()) list.sort((left, right) => (left.position ?? 0) - (right.position ?? 0) || String(left.title).localeCompare(String(right.title), "uk"));
  return result;
}

/** Groups of one level: the group ``id`` and its siblings (same parent as in ``childrenOf``) - env_ai_dev#39. */
export function levelOf(groups: Row[], id: string): string[] {
  for (const list of childrenOf(groups).values()) if (list.some((group) => group.id === id)) return list.map((group) => group.id);
  return [id];
}

/** The group and every group above it. */
export function ancestorsOf(groups: Row[], id: string | null): string[] {
  const parent = new Map(groups.map((group) => [group.id, group.parent_id || null]));
  const seen: string[] = [];
  let current = id;
  while (current && !seen.includes(current)) {
    seen.push(current);
    current = parent.get(current) ?? null;
  }
  return seen;
}

/** May ``nodes`` go into the group ``target`` (null - the root): a group never into itself or under itself. */
export function canDrop(groups: Row[], nodes: TreeNode[], target: string | null): boolean {
  const above = new Set(ancestorsOf(groups, target));
  return nodes.length > 0 && nodes.every((node) => node.kind === "test" || !above.has(node.id));
}

/**
 * Rows of the table: groups in their order, then the tests of each group in ``testOrder`` (the sort of the table).
 * With ``filtered`` only groups that hold a shown test appear, and all of them open; otherwise empty groups show too.
 */
export function flattenTree(groups: Row[], allTests: Row[], shown: Row[], closed: Set<string>, filtered: boolean): TreeRow[] {
  const known = new Set(groups.map((group) => group.id));
  const kids = childrenOf(groups);
  const groupOf = (test: Row) => (test.group_id && known.has(test.group_id) ? test.group_id : null);
  const shownIn = new Map<string | null, Row[]>();
  for (const test of shown) shownIn.set(groupOf(test), [...(shownIn.get(groupOf(test)) || []), test]);
  const allIn = new Map<string | null, Row[]>();
  for (const test of allTests) allIn.set(groupOf(test), [...(allIn.get(groupOf(test)) || []), test]);

  const collect = (id: string, list: Map<string | null, Row[]>): Row[] =>
    [...(list.get(id) || []), ...(kids.get(id) || []).flatMap((child) => collect(child.id, list))];
  const rows: TreeRow[] = [];
  const walk = (parent: string | null, depth: number) => {
    for (const group of kids.get(parent) || []) {
      const tests = collect(group.id, shownIn);
      if (filtered && !tests.length) continue;
      const open = filtered || !closed.has(group.id);
      rows.push({ kind: "group", group, depth, open, tests: tests.map((test) => test.id), totals: totals(filtered ? tests : collect(group.id, allIn)) });
      if (open) walk(group.id, depth + 1);
    }
    for (const test of shownIn.get(parent) || []) rows.push({ kind: "test", test, depth });
  };
  walk(null, 0);
  return rows;
}

export function totals(tests: Row[]): GroupTotals {
  return {
    tests: tests.length,
    passed: tests.filter((test) => test.status === "passed").length,
    failed: tests.filter((test) => BAD.has(test.status)).length,
    never: tests.filter((test) => test.status === "never").length,
  };
}

/** Options for «move to a group»: every group with its path, deepest under its parent. */
export function groupOptions(groups: Row[], exclude?: string): { id: string; label: string }[] {
  const kids = childrenOf(groups);
  const result: { id: string; label: string }[] = [];
  const walk = (parent: string | null, path: string[]) => {
    for (const group of kids.get(parent) || []) {
      if (group.id === exclude) continue;
      const here = [...path, group.title];
      result.push({ id: group.id, label: here.join(" / ") });
      walk(group.id, here);
    }
  };
  walk(null, []);
  return result;
}

/** What a drop does: before a sibling of the same kind, or into a group at the end. */
export type DropPlan = { parent: string | null; before: TreeNode | null };

/**
 * Where ``nodes`` land when dropped on ``target`` (a row of the tree, or null - the root strip).
 * On a group row: its upper quarter puts a dragged group before that group, the rest - into it.
 * On a test row: into the test's group, before the test when ``ordered`` (the table shows the tree order).
 */
export function dropPlan(nodes: TreeNode[], target: TreeRow | null, upper: boolean, ordered: boolean): DropPlan {
  if (!target) return { parent: null, before: null };
  const groupsOnly = nodes.every((node) => node.kind === "group");
  if (target.kind === "group") {
    if (upper && groupsOnly) return { parent: target.group.parent_id || null, before: { kind: "group", id: target.group.id } };
    return { parent: target.group.id, before: null };
  }
  const parent = target.test.group_id || null;
  const testsOnly = nodes.every((node) => node.kind === "test");
  return { parent, before: ordered && testsOnly ? { kind: "test", id: target.test.id } : null };
}
