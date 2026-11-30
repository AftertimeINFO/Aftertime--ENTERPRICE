import { useCallback, useEffect, useMemo, useState } from "react";
import type { Row } from "../api";
import { ErrorBoundary } from "../ui";
import { PLUGIN_VIEWS } from "./index";
import { changedValues, formValues, pluginGet, pluginsApi, type PluginInfo, type PluginViewProps } from "./pluginApi";
import "./plugins.css";

/**
 * Section «Розробка» (Aftertime 1.9.0, docs/developer-portal.md): the views of the enabled plugins on the left,
 * «Плагіни» - the list of plugins, turning them on and off, their settings (secrets are written, never shown).
 */
const MANAGER = "plugins";
const STORE = "aftertime.dev-view";

function storedView(): string {
  try { return window.localStorage.getItem(STORE) || ""; } catch { return ""; }
}

/** 1.21.0: a link to a view of a plugin and an object in it - ``#/dev/<plugin>/<view>/<id>`` (e.g. a mockup for an agent). */
export function devLink(hash: string): { key: string; state: Row } | null {
  const match = hash.match(/^#\/dev\/([a-z0-9-]+)\/([a-z0-9-]+)(?:\/([^/?#]+))?/);
  if (!match) return null;
  const id = match[3] ? decodeURIComponent(match[3]) : undefined;
  return { key: `${match[1]}/${match[2]}`, state: id ? { id, at: Date.now() } : {} };
}

/** 1.23.0: the link the page was opened with, read when this module loads - App shows the model first and rewrites the
 * hash to «#/dev» before this section mounts. Used once. */
let openedWith: ReturnType<typeof devLink> = typeof window !== "undefined" ? devLink(window.location.hash) : null;
function takeOpenedLink(): ReturnType<typeof devLink> {
  const link = devLink(window.location.hash) || openedWith;
  openedWith = null;
  return link;
}

export function DevSection({ onError, onOpenTab }: { onError: (message: string) => void; onOpenTab?: PluginViewProps["openTab"] }) {
  const [plugins, setPlugins] = useState<PluginInfo[] | null>(null);
  const [initial] = useState(takeOpenedLink);
  const [view, setView] = useState<string>(() => initial?.key || storedView());
  const [settingsOf, setSettingsOf] = useState<string | null>(null);
  const [viewState, setViewState] = useState<Record<string, Row>>(() => (initial ? { [initial.key]: initial.state } : {}));
  // 1.21.0: the hash is read here before App rewrites it to «#/dev»: listeners run before React effects
  useEffect(() => {
    const follow = () => {
      const link = devLink(window.location.hash);
      if (!link) return;
      setViewState((all) => ({ ...all, [link.key]: link.state }));
      setView(link.key);
    };
    window.addEventListener("hashchange", follow);
    return () => window.removeEventListener("hashchange", follow);
  }, []);
  const load = useCallback(() => pluginsApi.list().then(setPlugins).catch((error) => { setPlugins([]); onError(String(error.message || error)); }), [onError]);
  useEffect(() => { load(); }, [load]);
  const entries = useMemo(() => (plugins || []).filter((plugin) => plugin.enabled).flatMap((plugin) =>
    plugin.views.filter((item) => PLUGIN_VIEWS[plugin.id]?.[item.id]).map((item) => ({ key: `${plugin.id}/${item.id}`, plugin, item }))), [plugins]);
  const wanted = view === "devportal/time" ? "devportal/stats" : view; // 1.49.0: the time by day is in «Статистика»
  const active = entries.find((entry) => entry.key === wanted) || (view === MANAGER ? null : entries[0]) || null;
  const pick = (key: string) => {
    setView(key);
    try { window.localStorage.setItem(STORE, key); } catch { /* not kept: fine */ }
  };
  const openSettings = (id: string) => { setSettingsOf(id); pick(MANAGER); };
  const openPlugin = (pluginId: string, viewId: string, state?: Row) => {
    const key = `${pluginId}/${viewId}`;
    if (!entries.some((entry) => entry.key === key)) {
      const name = plugins?.find((plugin) => plugin.id === pluginId)?.name || pluginId;
      onError(`Плагін «${name}» вимкнений: увімкніть його в «Розробка → Плагіни»`);
      return;
    }
    setViewState((all) => ({ ...all, [key]: { ...(state || {}), at: Date.now() } }));
    pick(key);
  };
  const get = useMemo(() => active ? pluginGet(active.plugin.id) : null, [active?.plugin.id]);
  if (!plugins) return <div className="dev-section"><p className="plugin-note">Завантаження плагінів…</p></div>;
  const View = active ? PLUGIN_VIEWS[active.plugin.id][active.item.id] : null;
  return <div className="dev-section">
    <nav className="dev-nav" aria-label="Подання розділу «Розробка»">
      {entries.map((entry) => <button key={entry.key} className={active?.key === entry.key ? "active" : ""} title={entry.item.description || ""} onClick={() => pick(entry.key)}>
        <b>{entry.item.title}</b><small>{entry.plugin.name}</small>
      </button>)}
      {!entries.length && <p className="plugin-note">Увімкнених плагінів з поданнями немає.</p>}
      <button className={`manager ${!active ? "active" : ""}`} onClick={() => pick(MANAGER)}><b>Плагіни</b><small>{plugins.length} встановлено</small></button>
    </nav>
    <section className="dev-main">
      {active && View && get
        ? <ErrorBoundary key={active.key}>
            <header className="dev-head"><h2>{active.item.title}</h2><span>{active.plugin.name} · v{active.plugin.version}</span></header>
            <View plugin={active.plugin} get={get} onError={onError} openSettings={() => openSettings(active.plugin.id)}
              state={viewState[active.key]}
              openView={(viewId, state) => openPlugin(active.plugin.id, viewId, state)} openPlugin={openPlugin} openTab={onOpenTab} />
          </ErrorBoundary>
        : <PluginManager plugins={plugins} focus={settingsOf} onChanged={(next) => setPlugins((all) => (all || []).map((item) => item.id === next.id ? next : item))} onError={onError} />}
    </section>
  </div>;
}

function PluginManager({ plugins, focus, onChanged, onError }: { plugins: PluginInfo[]; focus: string | null; onChanged: (plugin: PluginInfo) => void; onError: (message: string) => void }) {
  return <div className="plugin-manager">
    <header className="dev-head"><h2>Плагіни</h2><span>Вбудовані плагіни цієї версії Aftertime; маніфест - plugin.json, як в Obsidian</span></header>
    {plugins.map((plugin) => <PluginCard key={plugin.id} plugin={plugin} open={focus === plugin.id} onChanged={onChanged} onError={onError} />)}
  </div>;
}

function PluginCard({ plugin, open, onChanged, onError }: { plugin: PluginInfo; open: boolean; onChanged: (plugin: PluginInfo) => void; onError: (message: string) => void }) {
  const [values, setValues] = useState<Row>(() => formValues(plugin));
  const [shown, setShown] = useState(open || (plugin.enabled && plugin.settings_schema.some((field) => field.type === "secret" && field.required && !plugin.secrets[field.key])));
  const [busy, setBusy] = useState(false), [saved, setSaved] = useState("");
  useEffect(() => setValues(formValues(plugin)), [plugin]);
  useEffect(() => { if (open) setShown(true); }, [open]);
  const act = (task: () => Promise<PluginInfo>, note: string) => {
    setBusy(true);
    setSaved("");
    task().then((next) => { onChanged(next); setSaved(note); }).catch((error) => onError(String(error.message || error))).finally(() => setBusy(false));
  };
  const changes = changedValues(plugin, values);
  const broken = plugin.errors.length > 0;
  return <article className={`plugin-card ${plugin.enabled ? "on" : ""} ${broken ? "broken" : ""}`}>
    <div className="plugin-card-head">
      <div>
        <b>{plugin.name}</b> <span className="muted">{plugin.id} · v{plugin.version} · для Aftertime ≥ {plugin.minAppVersion} · {plugin.author}</span>
        <p>{plugin.description}</p>
        {broken && <ul className="plugin-errors">{plugin.errors.map((error) => <li key={error}>{error}</li>)}</ul>}
      </div>
      <div className="plugin-card-actions">
        {!!plugin.settings_schema.length && <button onClick={() => setShown(!shown)}>{shown ? "Сховати налаштування" : "Налаштування"}</button>}
        <label className="plugin-switch"><input type="checkbox" role="switch" checked={plugin.enabled} disabled={busy || broken}
          onChange={(event) => act(() => pluginsApi.setEnabled(plugin.id, event.target.checked), event.target.checked ? "Увімкнено" : "Вимкнено")} />
          {plugin.enabled ? "Увімкнено" : "Вимкнено"}</label>
      </div>
    </div>
    {shown && !broken && <form className="plugin-settings" onSubmit={(event) => { event.preventDefault(); act(() => pluginsApi.saveSettings(plugin.id, changes), "Збережено"); }}>
      {plugin.settings_schema.map((field) => <label key={field.key}>
        <span>{field.title || field.key}{field.required ? " *" : ""}</span>
        {field.type === "boolean"
          ? <input type="checkbox" checked={Boolean(values[field.key])} onChange={(event) => setValues({ ...values, [field.key]: event.target.checked })} />
          : field.type === "text"
          ? <textarea value={String(values[field.key] ?? "")} onChange={(event) => setValues({ ...values, [field.key]: event.target.value })} />
          : <input type={field.type === "secret" ? "password" : field.type === "number" ? "number" : "text"} autoComplete="off"
              placeholder={field.type === "secret" ? (plugin.secrets[field.key] ? "задано - введіть, щоб замінити" : "не задано") : ""}
              value={String(values[field.key] ?? "")} onChange={(event) => setValues({ ...values, [field.key]: event.target.value })} />}
        {field.type === "secret" && plugin.secrets[field.key] && <button type="button" className="link" disabled={busy}
          onClick={() => { if (window.confirm(`Видалити «${field.title || field.key}»?`)) act(() => pluginsApi.saveSettings(plugin.id, { [field.key]: null }), "Секрет видалено"); }}>видалити</button>}
        {field.help && <small>{field.help}</small>}
      </label>)}
      <div className="plugin-settings-actions">
        <button type="submit" disabled={busy || !Object.keys(changes).length}>Зберегти</button>
        {saved && <span className="saved">{saved}</span>}
      </div>
    </form>}
  </article>;
}
