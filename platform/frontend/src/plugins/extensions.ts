import type { ComponentType } from "react";
import type { Row } from "../api";
import type { PluginInfo, PluginViewProps } from "./pluginApi";
import { lazyView } from "./lazyView";

/**
 * Extension points of the interface (Aftertime 1.20.0, modular structure): places outside the section «Розробка» where a
 * plugin shows its part. The core and other plugins draw the contributions of the enabled plugins only.
 *
 * - ``taskPanels`` - a part of the card of a Bitrix24 task (plugin «Задачі», and the task card of an agent tab):
 *   gets the task (``id``, ``title``, ``url``…) and can open a view of its plugin. 1.25.0: every panel is a part of the
 *   card of its own with a toggle on top (``label`` - the text of the toggle, ``title`` - the heading of the part).
 */
export type TaskPanelProps = {
  task: Row;
  onError: (message: string) => void;
  openPlugin?: PluginViewProps["openPlugin"];
};

export type TaskPanel = {
  /** A part of the card of a Bitrix24 task; 1.38.2: optional - a plugin may give only the tab of the agent session. */
  component?: ComponentType<TaskPanelProps>; label: string; title: string;
  /** 1.27.0: a tab of its own in the session of an agent with a task (next to «Розмова», «Змінені файли»…). */
  agentTab?: ComponentType<TaskPanelProps>;
};

export const TASK_PANELS: Record<string, TaskPanel> = {
  // 1.38.2: the mockup lives in the session of the agent only (tab «Макет»); the part «Макет інтерфейсу» of the Bitrix24
  // task card was a mistake (decision of the user 30.11) - TaskMockups is no longer attached anywhere
  mockups: {
    label: "Макет",
    title: "Макет інтерфейсу",
    agentTab: lazyView<TaskPanelProps>(() => import("./mockups/AgentMockupTab").then((module) => module.AgentMockupTab), "Макет…"),
  },
};

/** Task panels of the enabled plugins, in a stable order. */
export function taskPanels(plugins: PluginInfo[] | null | undefined): { id: string; name: string; label: string; title: string; Panel?: ComponentType<TaskPanelProps>; AgentTab?: ComponentType<TaskPanelProps> }[] {
  return (plugins || []).filter((plugin) => plugin.enabled && TASK_PANELS[plugin.id])
    .map((plugin) => ({ id: plugin.id, name: plugin.name, label: TASK_PANELS[plugin.id].label, title: TASK_PANELS[plugin.id].title,
      Panel: TASK_PANELS[plugin.id].component, AgentTab: TASK_PANELS[plugin.id].agentTab }));
}
