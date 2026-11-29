import { Suspense, lazy, type ComponentType } from "react";
import type { PluginViewProps } from "./pluginApi";

/**
 * A plugin view loaded only when it is opened (Aftertime 1.20.0, modular structure): the code of the view - and of
 * what it imports, e.g. the Nakidka core of «Макети» - goes into a chunk of its own instead of the main bundle.
 *
 *   mockups: { forms: lazyView(() => import("./mockups").then((m) => m.MockupsView)) }
 *
 * Light things other parts of the app use directly (a tab icon, a task card) stay ordinary imports.
 */
export function lazyView<P extends object = PluginViewProps>(load: () => Promise<ComponentType<P>>, label = "Завантаження подання…"): ComponentType<P> {
  const View = lazy(() => load().then((component) => ({ default: component })));
  function LazyPluginView(props: P) {
    return <Suspense fallback={<p className="plugin-note">{label}</p>}><View {...props} /></Suspense>;
  }
  return LazyPluginView;
}
