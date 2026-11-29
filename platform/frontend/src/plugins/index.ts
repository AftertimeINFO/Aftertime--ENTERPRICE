import type { ComponentType } from "react";
import type { PluginViewProps } from "./pluginApi";
import { DevTasksView, DevTimeView } from "./devportal";
import { DevStatsView } from "./devstats";
import { AgentSessionsView } from "./agents";
import { AgentSetupView } from "./agentSetup";
import { AgentPolicyView } from "./agentPolicy";
import { VaultGraphView, VaultNotesView } from "./vault";
import { lazyView } from "./lazyView";

/**
 * Interface views of the plugins, by plugin id and view id (the ``views`` of its plugin.json).
 * A plugin's server part is found by the API itself; its views are code of this build (trusted plugins only).
 * 1.20.0: a heavy view is registered with ``lazyView`` - its code (and what it imports) is a chunk loaded on opening.
 */
export const PLUGIN_VIEWS: Record<string, Record<string, ComponentType<PluginViewProps>>> = {
  devportal: { tasks: DevTasksView, time: DevTimeView, stats: DevStatsView },
  vault: { notes: VaultNotesView, graph: VaultGraphView },
  agents: { sessions: AgentSessionsView, setup: AgentSetupView, policy: AgentPolicyView },
  mockups: {
    forms: lazyView(() => import("./mockups").then((module) => module.MockupsView), "Завантаження макетів…"),
    test: lazyView(() => import("./mockups").then((module) => module.MockupTestView), "Завантаження тестування…"),
  },
};
