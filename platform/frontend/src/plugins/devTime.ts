import type { Row } from "../api";

/** «Статистика» of the devportal plugin 0.13.0 (Aftertime 1.49.0): the time by day of the chosen person,
 * grouped by ISO weeks (Monday - Sunday) with totals, and the rating of the people by time and closed tasks. */

export const BULK_ENTRY_SECONDS = 4 * 3600; // the same limits as the backend (devportal/backend.py)
export const BULK_DAY_SECONDS = 12 * 3600;

export type TimeItem = { task_id: number; title: string; url: string; seconds: number; bulk: boolean; comment: string; user_id: number; type?: string };
export type TimeDay = { date: string; weekday: number; seconds: number; bulk: boolean; items: TimeItem[] };
export type TimeWeek = {
  key: string; number: number; start: string; end: string; days: TimeDay[]; seconds: number; bulk: boolean;
  activeDays: number; tasks: number; partial: boolean; current: boolean;
};

/** A date РРРР-ММ-ДД as a local date (no shift by the time zone). */
export const localDate = (iso: string) => {
  const [year, month, dayOfMonth] = iso.slice(0, 10).split("-").map(Number);
  return new Date(year, month - 1, dayOfMonth);
};
const isoOf = (value: Date) => `${value.getFullYear()}-${String(value.getMonth() + 1).padStart(2, "0")}-${String(value.getDate()).padStart(2, "0")}`;

export function mondayOf(iso: string): string {
  const value = localDate(iso);
  value.setDate(value.getDate() - ((value.getDay() + 6) % 7));
  return isoOf(value);
}

/** ISO 8601 week number: the week with the first Thursday of the year is 1. */
export function isoWeek(iso: string): number {
  const value = localDate(iso);
  value.setDate(value.getDate() + 3 - ((value.getDay() + 6) % 7));
  const firstThursday = new Date(value.getFullYear(), 0, 4);
  firstThursday.setDate(firstThursday.getDate() + 3 - ((firstThursday.getDay() + 6) % 7));
  return 1 + Math.round((value.getTime() - firstThursday.getTime()) / (7 * 86400000));
}

/** Days with only the entries of one person (``null`` - everybody); totals and the bulk mark are counted again. */
export function daysOf(days: Row[] | undefined, person: number | null): TimeDay[] {
  return (days || []).map((raw) => {
    const items = ((raw.items || []) as TimeItem[]).filter((item) => person === null || Number(item.user_id) === person);
    const seconds = items.reduce((sum, item) => sum + (Number(item.seconds) || 0), 0);
    return { date: String(raw.date), weekday: Number(raw.weekday), seconds, items,
      bulk: seconds > BULK_DAY_SECONDS || items.some((item) => item.bulk || item.seconds > BULK_ENTRY_SECONDS) };
  });
}

/** Weeks, the newest first, each with its days (newest first) and totals; ``today`` marks the current week. */
export function groupWeeks(days: TimeDay[], today = isoOf(new Date())): TimeWeek[] {
  const weeks = new Map<string, TimeDay[]>();
  for (const item of days) {
    const key = mondayOf(item.date);
    weeks.set(key, [...(weeks.get(key) || []), item]);
  }
  const current = mondayOf(today);
  return [...weeks.entries()].sort(([a], [b]) => b.localeCompare(a)).map(([key, items]) => {
    const sunday = localDate(key);
    sunday.setDate(sunday.getDate() + 6);
    const ordered = [...items].sort((a, b) => b.date.localeCompare(a.date));
    return {
      key, number: isoWeek(key), start: key, end: isoOf(sunday), days: ordered,
      seconds: ordered.reduce((sum, item) => sum + item.seconds, 0),
      bulk: ordered.some((item) => item.bulk),
      activeDays: ordered.filter((item) => item.seconds > 0).length,
      tasks: new Set(ordered.flatMap((item) => item.items.map((entry) => entry.task_id))).size,
      partial: ordered.length < 7,
      current: key === current,
    };
  });
}

/** Totals of the period: hours, days with time, the average of such a day, tasks, bulk entries. */
export function periodTotals(days: TimeDay[]) {
  const active = days.filter((item) => item.seconds > 0);
  const seconds = active.reduce((sum, item) => sum + item.seconds, 0);
  return {
    seconds, days: days.length, activeDays: active.length,
    average: active.length ? Math.round(seconds / active.length) : 0,
    tasks: new Set(days.flatMap((item) => item.items.map((entry) => entry.task_id))).size,
    bulkSeconds: days.flatMap((item) => item.items).filter((item) => item.bulk || item.seconds > BULK_ENTRY_SECONDS)
      .reduce((sum, item) => sum + item.seconds, 0),
  };
}

export type RankKey = "hours" | "closed";
export type RankRow = { user_id: number; name: string; hours: number; bulk_hours: number; closed: number; share: number; per_task: number | null; place: number };

/** The rating: by hours or by closed tasks (the other one breaks ties); equal values share a place. */
export function rating(people: Row[] | undefined, by: RankKey): RankRow[] {
  const rows = (people || []).map((person) => ({
    user_id: Number(person.user_id), name: String(person.name || ""), hours: Number(person.hours) || 0,
    bulk_hours: Number(person.bulk_hours) || 0, closed: Number(person.closed) || 0,
  }));
  const total = rows.reduce((sum, row) => sum + row.hours, 0);
  const other: RankKey = by === "hours" ? "closed" : "hours";
  rows.sort((a, b) => b[by] - a[by] || b[other] - a[other] || a.name.localeCompare(b.name, "uk"));
  let place = 0;
  return rows.map((row, index) => {
    if (index === 0 || rows[index - 1][by] !== row[by]) place = index + 1;
    return { ...row, place, share: total ? row.hours / total : 0, per_task: row.closed ? row.hours / row.closed : null };
  });
}

/** devportal 0.15.0: whom a person is shown under (``team_of`` of /stats with ``managers=``). */
export type TeamOf = Record<string, { manager_id: number; group_id: number; department_id: number }>;
export type RankGroup = { manager_id: number; name: string; rows: RankRow[]; hours: number; closed: number; bulk_hours: number; share: number; place: number };

/** The rating by managers: the people under each immediate manager (in the order of the rating), groups ranked by
 * their sum; the places of the people are those of the whole rating, the share - of the time of all. */
export function ratingByManager(people: Row[] | undefined, by: RankKey, teamOf: TeamOf, names: Record<string, string>): RankGroup[] {
  const rows = rating(people, by);
  const total = rows.reduce((sum, row) => sum + row.hours, 0);
  const groups = new Map<number, RankGroup>();
  for (const row of rows) {
    const id = Number(teamOf[String(row.user_id)]?.group_id) || row.user_id;
    const group = groups.get(id) || { manager_id: id, name: names[String(id)] || `Користувач ${id}`, rows: [], hours: 0, closed: 0, bulk_hours: 0, share: 0, place: 0 };
    group.rows.push(row);
    group.hours += row.hours;
    group.closed += row.closed;
    group.bulk_hours += row.bulk_hours;
    groups.set(id, group);
  }
  const other: RankKey = by === "hours" ? "closed" : "hours";
  const ordered = [...groups.values()].sort((a, b) => b[by] - a[by] || b[other] - a[other] || a.name.localeCompare(b.name, "uk"));
  let place = 0;
  return ordered.map((group, index) => {
    if (index === 0 || ordered[index - 1][by] !== group[by]) place = index + 1;
    return { ...group, place, share: total ? group.hours / total : 0 };
  });
}
