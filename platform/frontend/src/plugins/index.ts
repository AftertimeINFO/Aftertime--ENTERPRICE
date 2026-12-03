import type { ComponentType } from "react";
import type { PluginViewProps } from "./pluginApi";
import { DevTasksView } from "./devportal";
import { DevStatsView } from "./devstats";
import { TasksSettingsView } from "./tasksSettings";
import { AgentSessionsView } from "./agents";
import { AgentSetupView } from "./agentSetup";
import { AgentPolicyView } from "./agentPolicy";
import { HooksView } from "./stages";
import { VaultGraphView, VaultNotesView } from "./vault";
import { lazyView } from "./lazyView";

/**
 * Interface views of the plugins, by plugin id and view id (the ``views`` of its plugin.json).
 * A plugin's server part is found by the API itself; its views are code of this build (trusted plugins only).
 * 1.20.0: a heavy view is registered with ``lazyView`` - its code (and what it imports) is a chunk loaded on opening.
 */
export const PLUGIN_VIEWS: Record<string, Record<string, ComponentType<PluginViewProps>>> = {
  devportal: { tasks: DevTasksView, stats: DevStatsView, settings: TasksSettingsView }, // 1.49.0: «Час за днями» is the first part of «Статистика»; 0.20.0: «Налаштування → Задачі»
  vault: { notes: VaultNotesView, graph: VaultGraphView },
  agents: { sessions: AgentSessionsView, setup: AgentSetupView, policy: AgentPolicyView },
  hooks: { hooks: HooksView },
  mockups: {
    forms: lazyView(() => import("./mockups").then((module) => module.MockupsView), "Завантаження макетів…"),
    test: lazyView(() => import("./mockups").then((module) => module.MockupTestView), "Завантаження тестування…"),
  },
  ...externalViews(),
};

type ExternalModule = { views?: Record<string, ComponentType<PluginViewProps>> };

/**
 * 1.87.0: views of the external plugins (AFTERTIME_PLUGINS_DIR, one folder per plugin): plugin.json says the id and the
 * views, frontend/index.ts (loaded on opening, a chunk of its own) exports ``views``.
 */
function externalViews(): Record<string, Record<string, ComponentType<PluginViewProps>>> {
  const manifests = import.meta.glob<{ id?: string; views?: { id: string }[] }>("@external-plugins/*/plugin.json", { eager: true, import: "default" });
  const entries = import.meta.glob<ExternalModule>("@external-plugins/*/frontend/index.ts");
  const out: Record<string, Record<string, ComponentType<PluginViewProps>>> = {};
  for (const [file, manifest] of Object.entries(manifests)) {
    const load = entries[file.replace(/plugin\.json$/, "frontend/index.ts")];
    if (!load || !manifest?.id) continue;
    out[manifest.id] = Object.fromEntries((manifest.views || []).map((view) => [view.id, lazyView(() => load().then((module) => {
      const component = module.views?.[view.id];
      if (!component) throw new Error(`Плагін ${manifest.id}: frontend/index.ts не експортує подання «${view.id}»`);
      return component;
    }), "Завантаження подання плагіна…")]));
  }
  return out;
}
