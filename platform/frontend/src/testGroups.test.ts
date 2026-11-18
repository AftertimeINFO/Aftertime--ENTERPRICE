import { describe, expect, it } from "vitest";

import { ancestorsOf, canDrop, dropPlan, flattenTree, groupOptions, levelOf, type TreeRow } from "./testGroups";

// env_ai_dev#36: a tree of three levels
const groups = [
  { id: "issue", parent_id: null, title: "Видача", position: 0 },
  { id: "skis", parent_id: "issue", title: "Лижі", position: 0 },
  { id: "kits", parent_id: "skis", title: "Комплекти", position: 0 },
  { id: "api", parent_id: null, title: "API", position: 1 },
  { id: "empty", parent_id: null, title: "Порожня", position: 2 },
];
const tests = [
  { id: "ski-a", title: "A", status: "passed", group_id: "kits" },
  { id: "ski-b", title: "B", status: "failed", group_id: "skis" },
  { id: "loc", title: "Локації", status: "never", group_id: "api" },
  { id: "loose", title: "Без групи", status: "passed", group_id: null },
  { id: "lost", title: "Група зникла", status: "passed", group_id: "gone" },
];
const shape = (rows: TreeRow[]) => rows.map((row) => `${"  ".repeat(row.depth)}${row.kind === "group" ? row.group.title : row.test.id}`);

describe("tree of test groups", () => {
  it("nests groups to any depth, counts every test under a group and keeps tests of a gone group in the root", () => {
    const rows = flattenTree(groups, tests, tests, new Set(), false);
    expect(shape(rows)).toEqual(["Видача", "  Лижі", "    Комплекти", "      ski-a", "    ski-b", "API", "  loc", "Порожня", "loose", "lost"]);
    const issue = rows[0];
    expect(issue.kind === "group" && issue.totals).toEqual({ tests: 2, passed: 1, failed: 1, never: 0 });
    expect(issue.kind === "group" && [...issue.tests].sort()).toEqual(["ski-a", "ski-b"]);
  });

  it("folds a closed group and, with a filter, shows only groups that hold a shown test, all open", () => {
    expect(shape(flattenTree(groups, tests, tests, new Set(["skis"]), false))).toEqual(["Видача", "  Лижі", "API", "  loc", "Порожня", "loose", "lost"]);
    const failed = tests.filter((test) => test.status === "failed");
    expect(shape(flattenTree(groups, tests, failed, new Set(["issue"]), true))).toEqual(["Видача", "  Лижі", "    ski-b"]);
  });

  it("never drops a group into itself or below itself", () => {
    expect(ancestorsOf(groups, "kits")).toEqual(["kits", "skis", "issue"]);
    expect(canDrop(groups, [{ kind: "group", id: "issue" }], "kits")).toBe(false);
    expect(canDrop(groups, [{ kind: "group", id: "issue" }], "issue")).toBe(false);
    expect(canDrop(groups, [{ kind: "group", id: "kits" }], "api")).toBe(true);
    expect(canDrop(groups, [{ kind: "test", id: "ski-a" }], null)).toBe(true);
  });

  it("plans a drop: into a group, before a group on its upper edge, before a test only in the tree order", () => {
    const rows = flattenTree(groups, tests, tests, new Set(), false);
    const api = rows.find((row) => row.kind === "group" && row.group.id === "api")!;
    const loc = rows.find((row) => row.kind === "test" && row.test.id === "loc")!;
    expect(dropPlan([{ kind: "test", id: "ski-a" }], api, true, true)).toEqual({ parent: "api", before: null });
    expect(dropPlan([{ kind: "group", id: "kits" }], api, true, true)).toEqual({ parent: null, before: { kind: "group", id: "api" } });
    expect(dropPlan([{ kind: "group", id: "kits" }], api, false, true)).toEqual({ parent: "api", before: null });
    expect(dropPlan([{ kind: "test", id: "ski-a" }], loc, false, true)).toEqual({ parent: "api", before: { kind: "test", id: "loc" } });
    expect(dropPlan([{ kind: "test", id: "ski-a" }], loc, false, false)).toEqual({ parent: "api", before: null });
    expect(dropPlan([{ kind: "test", id: "ski-a" }], null, false, true)).toEqual({ parent: null, before: null });
  });

  it("lists groups with their path and leaves out a group with everything under it", () => {
    expect(groupOptions(groups, "skis").map((option) => option.label)).toEqual(["Видача", "API", "Порожня"]);
    expect(groupOptions(groups)[2].label).toBe("Видача / Лижі / Комплекти");
  });
  it("gives the groups of one level: siblings under the same parent, root groups together (env_ai_dev#39)", () => {
    expect(levelOf(groups, "api")).toEqual(["issue", "api", "empty"]);
    expect(levelOf(groups, "skis")).toEqual(["skis"]);
    expect(levelOf(groups, "gone")).toEqual(["gone"]);
  });
});
