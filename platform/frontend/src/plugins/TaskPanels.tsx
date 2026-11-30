import { useEffect, useState } from "react";
import { ErrorBoundary } from "../ui";
import { taskPanels, type TaskPanelProps } from "./extensions";
import { pluginsApi, type PluginInfo } from "./pluginApi";

/**
 * Panels of the enabled plugins in the card of a task (extension point ``taskPanels``, Aftertime 1.20.0; 1.25.0 - each
 * is a part of the card with its own toggle on top). The list of plugins is read once per page.
 */
let cached: Promise<PluginInfo[]> | null = null;

export function usePluginPanels() {
  const [plugins, setPlugins] = useState<PluginInfo[] | null>(null);
  useEffect(() => {
    cached ||= pluginsApi.list().catch(() => { cached = null; return []; });
    let alive = true;
    cached.then((rows) => { if (alive) setPlugins(rows); });
    return () => { alive = false; };
  }, []);
  return taskPanels(plugins);
}

/** One panel of a plugin; a failing panel is caught and does not break the card. */
export function PluginPanel({ id, ...props }: TaskPanelProps & { id: string }) {
  const Panel = usePluginPanels().find((item) => item.id === id)?.Panel;
  if (!Panel) return null;
  return <ErrorBoundary key={id}><Panel {...props} /></ErrorBoundary>;
}

/** All panels one under another (1.20.0 placement; kept for views without toggles). */
export function TaskPanels(props: TaskPanelProps) {
  const panels = usePluginPanels().filter((panel) => panel.Panel);
  if (!panels.length) return null;
  return <>{panels.map(({ id, Panel }) => Panel && <ErrorBoundary key={id}><Panel {...props} /></ErrorBoundary>)}</>;
}
