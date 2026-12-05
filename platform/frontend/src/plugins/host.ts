/**
 * 1.87.0: what an external plugin (its own repository, docs/developer-portal.md) imports from Aftertime:
 *
 *   import { pluginSend, type PluginViewProps } from "@aftertime/host";
 *
 * The plugin's frontend/index.ts exports ``views``: {<view id of plugin.json>: Component}. React comes from this build.
 */
import "./mockups/mockups.css";

export { request, type Row } from "../api";
export { ErrorBoundary } from "../ui";
export { pluginGet, pluginSend, type PluginInfo, type PluginTab, type PluginViewProps } from "./pluginApi";
// the form of 1C in the look «Таксі» (plugin «Макети»): a plugin draws a real form of EDT with it
export { FormView } from "./mockups/FormView";
export { MockSession, type El as FormElement, type Compiled as CompiledForm } from "./mockups/runtime";
// 1.107.0: the one renderer of a form of 1C (the layouter of EDT) over the tree of app.forms - «EDT (веб)» and «Макети» draw with it
export { FormCanvas, distribute, isRow, makeShown, makeSizes, placeOf, titleOf, type FormCanvasProps, type FormNode, type LeafPart, type Size } from "../forms";
