import { useEffect, useMemo, useState } from "react";
import { pluginGet, pluginsApi, type PluginInfo, type PluginViewProps } from "./pluginApi";
import { PLUGIN_VIEWS } from "./index";

/**
 * 1.98.0: a view of a plugin as a section of the top menu (first - «Архітектура» instead of «BPMN 2.0»), not inside
 * «Розробка». The plugin is off or missing - a note with the way to turn it on.
 */
export function PluginPage({ pluginId, viewId, onError, onOpenTab }: {
  pluginId: string; viewId: string; onError: (message: string) => void; onOpenTab?: PluginViewProps["openTab"];
}) {
  const [plugin, setPlugin] = useState<PluginInfo | null | undefined>(undefined);
  useEffect(() => {
    pluginsApi.list().then((rows) => setPlugin(rows.find((item) => item.id === pluginId) || null))
      .catch((error) => { setPlugin(null); onError(String(error.message || error)); });
  }, [pluginId, onError]);
  const get = useMemo(() => pluginGet(pluginId), [pluginId]);
  const View = PLUGIN_VIEWS[pluginId]?.[viewId];
  if (plugin === undefined) return <div className="dev-section"><p className="plugin-note">Завантаження…</p></div>;
  if (!plugin || !plugin.enabled || !View) {
    return <div className="dev-section"><p className="plugin-note">
      Модуль «{plugin?.name || pluginId}» {plugin ? (plugin.enabled ? "не має цього подання в цій збірці" : "вимкнено") : "не встановлено"}.
      Увімкніть його в «Розробка → Налаштування → Плагіни» (модуль - тека в AFTERTIME_PLUGINS_DIR).
    </p></div>;
  }
  return <div className="dev-section plugin-page">
    <section className="dev-main">
      <View plugin={plugin} get={get} onError={onError} openSettings={() => { window.location.hash = "#/dev"; }} openTab={onOpenTab}
        openPlugin={(id, view) => { window.location.hash = `#/dev/${id}/${view}`; }} />
    </section>
  </div>;
}
