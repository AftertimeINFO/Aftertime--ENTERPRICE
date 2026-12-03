import { request, type Row } from "../api";

/** Plugins of Aftertime (1.9.0): the core API and the API of one plugin (``/plugins/<id>/...``). */
export type SettingField = { key: string; title?: string; type?: "string" | "number" | "boolean" | "secret" | "text"; default?: unknown; required?: boolean; help?: string };
export type PluginInfo = {
  id: string; name: string; version: string; minAppVersion: string; description: string; author: string;
  views: { id: string; title: string; description?: string; main?: boolean }[];
  settings_schema: SettingField[]; settings: Row; secrets: Record<string, boolean>;
  enabled: boolean; has_backend: boolean; errors: string[]; external?: boolean;
};

const json = (method: string, body?: unknown): RequestInit => ({ method, body: body === undefined ? undefined : JSON.stringify(body) });

export const pluginsApi = {
  list: () => request<PluginInfo[]>("/plugins"),
  setEnabled: (id: string, enabled: boolean) => request<PluginInfo>(`/plugins/${encodeURIComponent(id)}`, json("PUT", { enabled })),
  saveSettings: (id: string, values: Row) => request<PluginInfo>(`/plugins/${encodeURIComponent(id)}/settings`, json("PUT", { values })),
};

/** A tab of the application a plugin can open: an agent session, or the settings of a new agent (1.29.0). */
export type PluginTab =
  | { kind: "agent"; sessionId: string; title: string }
  | { kind: "agent-new"; taskId?: string; title?: string };

/** What a plugin view gets (like ``this.app`` of an Obsidian plugin): its API, its settings and the error line. */
export type PluginViewProps = {
  plugin: PluginInfo;
  get: <T = Row>(path: string, timeoutMs?: number) => Promise<T>;
  onError: (message: string) => void;
  openSettings: () => void;
  /** 1.11.0: what another view of the section asked this one to show (e.g. a note picked in the graph). */
  state?: Row;
  /** Opens another view of the same plugin with a state for it. */
  openView?: (viewId: string, state?: Row) => void;
  /** 1.12.0: opens a view of another plugin (e.g. «Агенти» from a task); an error line when that plugin is off. */
  openPlugin?: (pluginId: string, viewId: string, state?: Row) => void;
  /** 1.15.1: opens an object of the plugin in a tab of the application (an agent session). */
  /** 1.29.0: `agent-new` - the settings of a new agent (for a task or without one) in a tab of their own. */
  openTab?: (tab: PluginTab) => void;
};

export function pluginGet(id: string) {
  return <T = Row>(path: string, timeoutMs = 90_000) => request<T>(`/plugins/${encodeURIComponent(id)}${path}`, undefined, timeoutMs);
}

/** 1.12.0: a write to a plugin's API (POST by default). */
export function pluginSend(id: string) {
  return <T = Row>(path: string, body?: unknown, method = "POST") => request<T>(`/plugins/${encodeURIComponent(id)}${path}`, json(method, body ?? {}), 30_000);
}

/** Seconds as h:mm (time of work). */
export function hours(seconds: number): string {
  const minutes = Math.round((seconds || 0) / 60);
  return `${Math.floor(minutes / 60)}:${String(minutes % 60).padStart(2, "0")}`;
}

/** The value a settings form shows for a field: secrets are never shown, only whether one is set. */
export function formValues(plugin: PluginInfo): Row {
  const values: Row = {};
  for (const field of plugin.settings_schema) values[field.key] = field.type === "secret" ? "" : plugin.settings[field.key] ?? field.default ?? "";
  return values;
}

/** Only the fields the person changed; an empty secret is not sent (the stored one stays). */
export function changedValues(plugin: PluginInfo, values: Row): Row {
  const out: Row = {};
  for (const field of plugin.settings_schema) {
    const value = values[field.key];
    if (field.type === "secret") { if (String(value ?? "").trim()) out[field.key] = String(value).trim(); continue; }
    const before = plugin.settings[field.key] ?? field.default ?? "";
    if (String(value ?? "") !== String(before)) out[field.key] = value;
  }
  return out;
}
