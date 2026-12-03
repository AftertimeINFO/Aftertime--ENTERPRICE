import { useEffect, useState } from "react";
import type { Row } from "../api";
import { pluginGet } from "./pluginApi";

/** 1.84.0 (вимога користувача 03.12): the type of a task (with its title and color from «Налаштування → Задачі») and the
 * link to the task in the task manager - for the header of the agent window. Read from the list of tasks kept in
 * Aftertime; a task not in it (closed) - from its card. One request per task id for the page. */
export type TaskType = { key: string; title: string; color?: string; url?: string; source?: string };
const known = new Map<string, Promise<TaskType | null>>();

function load(taskId: string): Promise<TaskType | null> {
  const get = pluginGet("devportal");
  return get<Row>("/tasks?scope=open").then(async (data) => {
    let task = (data?.tasks || []).find((item: Row) => String(item.id) === taskId);
    if (!task) task = await get<Row>(`/tasks/${encodeURIComponent(taskId)}`).catch(() => null);
    if (!task) return null;
    // the card has no list of types: the type of the task is classified by the list (same settings)
    const key = String(task.type || "other");
    return { key, title: String(data?.types?.[key] || key), color: data?.type_colors?.[key], url: task.url, source: data?.integration?.title || "Bitrix24" };
  }).catch(() => null);
}

export function useTaskType(taskId?: string | number | null): TaskType | null {
  const id = taskId ? String(taskId) : "";
  const [value, setValue] = useState<TaskType | null>(null);
  useEffect(() => {
    if (!id) { setValue(null); return; }
    let alive = true;
    if (!known.has(id)) known.set(id, load(id));
    known.get(id)!.then((row) => { if (alive) setValue(row); });
    return () => { alive = false; };
  }, [id]);
  return value;
}
