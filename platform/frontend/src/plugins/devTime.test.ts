import { describe, expect, it } from "vitest";
import { daysOf, groupWeeks, isoWeek, mondayOf, periodTotals, rating, ratingByManager } from "./devTime";
import { matchManagers } from "./managerPicker";

const item = (task_id: number, seconds: number, user_id = 249) => ({ task_id, seconds, user_id, title: "", url: "", comment: "", bulk: seconds > 4 * 3600 });
const raw = [
  { date: "2026-11-23", weekday: 1, seconds: 0, items: [item(1, 3600), item(2, 1800, 7)] },
  { date: "2026-11-29", weekday: 7, seconds: 0, items: [] },
  { date: "2026-11-30", weekday: 1, seconds: 0, items: [item(3, 5 * 3600)] },
  { date: "2026-11-22", weekday: 7, seconds: 0, items: [item(1, 600)] },
];

describe("time by weeks (devportal 0.13.0)", () => {
  it("weeks start on Monday and have ISO numbers", () => {
    expect(mondayOf("2026-11-29")).toBe("2026-11-23");
    expect(mondayOf("2026-11-23")).toBe("2026-11-23");
    expect(isoWeek("2026-11-23")).toBe(48);
    expect(isoWeek("2026-01-01")).toBe(1);
    expect(isoWeek("2027-01-01")).toBe(53);
  });

  it("filters one person and counts the totals again", () => {
    const mine = daysOf(raw, 249);
    expect(mine[0].seconds).toBe(3600);
    expect(daysOf(raw, null)[0].seconds).toBe(5400);
    expect(daysOf(raw, 7).filter((day) => day.seconds).length).toBe(1);
    expect(mine[2].bulk).toBe(true);
  });

  it("groups by week, newest first, with totals", () => {
    const weeks = groupWeeks(daysOf(raw, null), "2026-11-30");
    expect(weeks.map((week) => week.key)).toEqual(["2026-11-30", "2026-11-23", "2026-11-16"]);
    expect(weeks[0].current).toBe(true);
    expect(weeks[1]).toMatchObject({ number: 48, end: "2026-11-29", seconds: 5400, activeDays: 1, tasks: 2, partial: true });
    expect(weeks[1].days.map((day) => day.date)).toEqual(["2026-11-29", "2026-11-23"]);
    const totals = periodTotals(daysOf(raw, null));
    expect(totals).toMatchObject({ seconds: 5400 + 5 * 3600 + 600, activeDays: 3, tasks: 3, bulkSeconds: 5 * 3600 });
  });
});

describe("rating of the people", () => {
  const people = [
    { user_id: 1, name: "Б", hours: 10, closed: 2, bulk_hours: 0 },
    { user_id: 2, name: "А", hours: 30, closed: 1, bulk_hours: 5 },
    { user_id: 3, name: "В", hours: 10, closed: 4, bulk_hours: 0 },
  ];
  it("by hours, ties share a place and are ordered by closed tasks", () => {
    const rows = rating(people, "hours");
    expect(rows.map((row) => [row.user_id, row.place])).toEqual([[2, 1], [3, 2], [1, 2]]);
    expect(rows[0].share).toBeCloseTo(0.6);
    expect(rows[1].per_task).toBe(2.5);
  });
  it("by closed tasks", () => {
    expect(rating(people, "closed").map((row) => row.user_id)).toEqual([3, 1, 2]);
    expect(rating([], "closed")).toEqual([]);
  });
});

describe("rating by managers (devportal 0.15.0)", () => {
  const people = [
    { user_id: 699, name: "Едуард", hours: 10, closed: 2 },
    { user_id: 249, name: "Костянтин", hours: 16, closed: 8 },
    { user_id: 175, name: "Олег", hours: 4, closed: 1 },
    { user_id: 8, name: "Ірина", hours: 20, closed: 0 },
  ];
  const teamOf = {
    "699": { manager_id: 180, group_id: 699, department_id: 212 }, "249": { manager_id: 699, group_id: 699, department_id: 212 },
    "175": { manager_id: 180, group_id: 175, department_id: 211 }, "8": { manager_id: 175, group_id: 175, department_id: 211 },
  };
  it("groups people under the immediate manager and ranks the groups by their sum", () => {
    const groups = ratingByManager(people, "hours", teamOf, { "699": "Едуард", "175": "Олег" });
    expect(groups.map((group) => [group.name, group.hours, group.closed, group.place])).toEqual([["Едуард", 26, 10, 1], ["Олег", 24, 1, 2]]);
    expect(groups[0].rows.map((row) => [row.user_id, row.place])).toEqual([[249, 2], [699, 3]]);
    expect(groups[1].share).toBeCloseTo(24 / 50);
    expect(ratingByManager(people, "closed", teamOf, {})[0].manager_id).toBe(699);
  });
  it("a person without a group stands alone", () => {
    expect(ratingByManager([{ user_id: 5, name: "X", hours: 1, closed: 0 }], "hours", {}, {})[0]).toMatchObject({ manager_id: 5, name: "Користувач 5" });
  });
  it("managers are found by the name or the department", () => {
    const managers = [{ id: 699, name: "Едуард Захарчук", people: 10, departments: [{ id: 212, name: "Відділ 1С", full_name: "" }] },
      { id: 180, name: "Іван Петренко", people: 40, departments: [{ id: 203, name: "Департамент ІТ-технологій", full_name: "" }] }];
    expect(matchManagers(managers, "заха").map((item) => item.id)).toEqual([699]);
    expect(matchManagers(managers, "відділ 1с").map((item) => item.id)).toEqual([699]);
    expect(matchManagers(managers, "іт").map((item) => item.id)).toEqual([180]);
    expect(matchManagers(managers, "").length).toBe(2);
  });
});