import { lazy, Suspense, useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { load as parseYaml } from "js-yaml";
import { request, type Row } from "./api";

/**
 * 1.100.0: API of a block (Swagger / OpenAPI). Any block of a contour may carry `apis`: a specification (a file of the
 * vault, .yaml/.json, or a link), the server the methods go to and how they sign in (Bearer, a key header, Basic). On
 * the diagram the block gets «{ } API»; the window shows every documented method in Swagger UI, and «Try it out» sends
 * the request through the proxy of Aftertime, which adds the key from the secret store - the browser never sees it.
 */
const API = import.meta.env.VITE_API_URL || "/api/v1";
const SwaggerUI = lazy(() => Promise.all([import("swagger-ui-react"), import("swagger-ui-react/swagger-ui.css")]).then(([module]) => ({ default: module.default })));
const AUTH: [string, string][] = [["none", "без входу"], ["bearer", "Bearer-токен"], ["header", "ключ у заголовку"], ["basic", "Basic (логін:пароль)"]];
const slug = (text: string) => text.toLowerCase().replace(/[^a-z0-9_.-]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40) || "api";

export function apisOf(item: Row | null | undefined): Row[] {
  return Array.isArray(item?.apis) ? item!.apis.filter((api: Row) => api && api.id && api.spec) : [];
}

/** The APIs of a block in the form of the block (model editor). */
export function ApisField({ item, onChange }: { item: Row; onChange: (item: Row) => void }) {
  const apis: Row[] = Array.isArray(item.apis) ? item.apis : [];
  const set = (next: Row[]) => { const row: Row = { ...item, apis: next }; if (!next.length) delete row.apis; onChange(row); };
  const edit = (index: number, change: Row) => set(apis.map((api, at) => (at === index ? { ...api, ...change } : api)));
  return <div className="wide model-apis">
    <span>API (Swagger) <small className="muted">· на блоці - «{"{ }"} API»: методи з описом, виклик через Aftertime з ключем зі сховища секретів</small></span>
    {apis.map((api, index) => {
      const auth: Row = api.auth || { type: "none" };
      return <div key={index} className="model-api">
        <input value={api.title || ""} placeholder="Назва" onChange={(event) => edit(index, { title: event.target.value, ...(api.id ? {} : { id: slug(event.target.value) }) })} />
        <input value={api.id || ""} placeholder="id" className="model-api-id" title="Ідентифікатор API в блоці (латиниця)" onChange={(event) => edit(index, { id: slug(event.target.value) })} />
        <input value={api.spec || ""} placeholder="Специфікація: шлях у «Документації» (.yaml/.json) або https://…" onChange={(event) => edit(index, { spec: event.target.value.trim() })} />
        <input value={api.server || ""} placeholder="Сервер методів: https://…/api/v1" onChange={(event) => edit(index, { server: event.target.value.trim() })} />
        {/^https:/i.test(api.server || "") && <input value={api.ca || ""} placeholder="CA (.crt у «Документації») - лише для власного центру сертифікації" className="model-api-ca"
          title="Сертифікат центру, яким підписано сертифікат сервера (напр. APISIX DEV); порожньо - системні центри"
          onChange={(event) => { const value = event.target.value.trim(); const row: Row = { ...api, ca: value }; if (!value) delete row.ca; set(apis.map((item, at) => (at === index ? row : item))); }} />}
        <select value={auth.type || "none"} onChange={(event) => edit(index, { auth: { ...auth, type: event.target.value } })} title="Як API перевіряє виклик">
          {AUTH.map(([value, title]) => <option key={value} value={value}>{title}</option>)}</select>
        {auth.type === "header" && <input value={auth.header || ""} placeholder="Заголовок (API-Key)" className="model-api-id" onChange={(event) => edit(index, { auth: { ...auth, header: event.target.value.trim() } })} />}
        {auth.type && auth.type !== "none" && <input value={auth.secret || ""} placeholder="Спільний секрет (назва) - необов'язково" title="Назва наявного секрету (напр. param.prod.diia.token); порожньо - власний ключ API, задається у вікні API"
          onChange={(event) => edit(index, { auth: { ...auth, secret: event.target.value.trim() } })} />}
        <button type="button" className="link" onClick={() => set(apis.filter((_, at) => at !== index))} title="Прибрати API з блоку">✕</button>
      </div>;
    })}
    <span className="model-doc-actions"><button type="button" onClick={() => set([...apis, { id: `api${apis.length ? apis.length + 1 : ""}`, title: "", spec: "", server: "", auth: { type: "none" } }])}>＋ API</button></span>
  </div>;
}

/** The key of an API: set / replace / remove (the value is never shown back). */
function KeyState({ base, state, onState }: { base: string; state: Row; onState: (row: Row) => void }) {
  const [value, setValue] = useState("");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  if ((state.auth?.type || "none") === "none") return <span className="muted">вхід не потрібен</span>;
  const call = (method: string, body?: Row) => {
    setBusy(true); setProblem("");
    request<Row>(`${base}/secret`, { method, body: body ? JSON.stringify(body) : undefined })
      .then((row) => { onState(row); setValue(""); }).catch((error) => setProblem(String(error.message || error))).finally(() => setBusy(false));
  };
  return <span className="api-key">
    <span title={`Секрет ${state.credential} · ${state.store}`}>🔑 {state.auth.type === "header" ? state.auth.header : state.auth.type}: {state.set ? <b className="good">задано</b> : <b className="bad">не задано</b>}</span>
    {state.can_set && <>
      <input type="password" autoComplete="new-password" value={value} placeholder={state.set ? "новий ключ" : state.auth.type === "basic" ? "логін:пароль" : "ключ / токен"}
        onChange={(event) => setValue(event.target.value)} aria-label="Ключ API" />
      <button disabled={busy || !value} onClick={() => call("PUT", { value })}>Зберегти</button>
      {state.set && state.own && <button disabled={busy} onClick={() => call("DELETE")} title="Прибрати ключ зі сховища">🗑</button>}
    </>}
    {problem && <small className="bad">{problem}</small>}
  </span>;
}

/**
 * 1.102.0: publication of the API by a link - the documentation of the methods for anyone with the link, without a
 * login and without the keys of Aftertime (a reader signs in with his own key). Republishing takes a fresh snapshot
 * under the same link; «нове посилання» revokes the old one.
 */
function Publication({ base, state, onState }: { base: string; state: Row; onState: (row: Row) => void }) {
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  const [copied, setCopied] = useState(false);
  const published: Row | null = state.publication || null;
  const link = published ? (published.url && /^https?:/i.test(published.url) ? published.url : `${location.origin}${published.path}`) : "";
  const call = (method: string, body?: Row, ask?: string) => {
    if (ask && !window.confirm(ask)) return;
    setBusy(true); setProblem("");
    request<Row>(`${base}/publish`, { method, body: body ? JSON.stringify(body) : undefined }, 60_000)
      .then(onState).catch((error) => setProblem(String(error.message || error))).finally(() => setBusy(false));
  };
  const copy = () => navigator.clipboard?.writeText(link).then(() => { setCopied(true); window.setTimeout(() => setCopied(false), 1500); });
  if (!published) {
    return state.can_set ? <span className="api-publish">
      <button disabled={busy} onClick={() => call("POST", undefined, "Опублікувати опис методів за посиланням? Його зможе відкрити будь-хто з посиланням (без входу в Aftertime); ключі й секрети не публікуються.")}
        title="Знімок специфікації за посиланням: без входу, без ключів Aftertime">{busy ? "…" : "🌐 Опублікувати"}</button>
      {problem && <small className="bad">{problem}</small>}
    </span> : null;
  }
  return <span className="api-publish">
    <a href={link} target="_blank" rel="noreferrer" title={`Опубліковано ${String(published.published_at || "").replace("T", " ").slice(0, 16)} UTC${published.by ? ` · ${published.by}` : ""} · методів: ${published.methods}`}>🌐 Опубліковано</a>
    <button onClick={copy} title={link}>{copied ? "✓ скопійовано" : "📋 посилання"}</button>
    {state.can_set && <>
      <button disabled={busy} onClick={() => call("POST")} title="Оновити знімок специфікації за тим самим посиланням">⟳ Републікувати</button>
      <button disabled={busy} onClick={() => call("POST", { new_link: true }, "Створити нове посилання? Старе перестане працювати.")} title="Нове посилання; старе перестає працювати">🔁 Нове посилання</button>
      <button disabled={busy} onClick={() => call("DELETE", undefined, "Зняти API з публікації? Посилання перестане працювати.")} title="Зняти з публікації">✕</button>
    </>}
    {problem && <small className="bad">{problem}</small>}
  </span>;
}

/** The window of the APIs of a block: the list, the key, Swagger UI with calls through the proxy. */
export function ApiViewer({ title, environment, element, apis, onClose }: { title: string; environment: string; element: string; apis: Row[]; onClose: () => void }) {
  const [index, setIndex] = useState(0);
  const [state, setState] = useState<Row | null>(null);
  const [spec, setSpec] = useState<Row | null>(null);
  const [problem, setProblem] = useState("");
  const api = apis[Math.min(index, apis.length - 1)];
  const base = `/lab/environments/${encodeURIComponent(environment)}/elements/${encodeURIComponent(element)}/apis/${encodeURIComponent(api?.id || "")}`;
  useEffect(() => {
    const key = (event: KeyboardEvent) => { if (event.key === "Escape") onClose(); };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [onClose]);
  useEffect(() => {
    if (!api) return;
    let alive = true;
    setState(null); setSpec(null); setProblem("");
    request<Row>(base).then((row) => alive && setState(row)).catch((error) => alive && setProblem(String(error.message || error)));
    const source = /^https?:\/\//i.test(api.spec) ? `${API}${base}/spec` : `${API}/plugins/vault/file?path=${encodeURIComponent(api.spec)}`;
    fetch(source).then(async (response) => {
      const text = await response.text();
      if (!response.ok) throw new Error(`${response.status}: ${text.slice(0, 200)}`);
      return parseYaml(text) as Row;
    }).then((document) => alive && setSpec(document)).catch((error) => alive && setProblem(`Специфікацію не прочитано (${api.spec}): ${error.message || error}`));
    return () => { alive = false; };
  }, [base, api?.spec]); // eslint-disable-line react-hooks/exhaustive-deps
  // the methods go to the proxy of Aftertime (it knows the server and the key); the original servers stay in the description
  const document = useMemo(() => {
    if (!spec || !state) return null;
    const servers: Row[] = Array.isArray(spec.servers) ? spec.servers : [];
    const target = state.server || servers[0]?.url || "";
    const note = `**Виклики йдуть через Aftertime** на \`${target || "сервер не задано"}\`${state.auth?.type !== "none" ? ` з ключем зі сховища секретів (${state.credential})` : ""}; кожен виклик - у журналі аудиту.`
      + (servers.length ? `\n\nСервери специфікації: ${servers.map((item) => `\`${item.url}\``).join(", ")}` : "");
    return { ...spec, info: { ...(spec.info || {}), description: `${note}\n\n${spec.info?.description || ""}` },
      servers: [{ url: `${API}${base}/proxy`, description: `Aftertime → ${target}` }], security: [], components: { ...(spec.components || {}), securitySchemes: {} } };
  }, [spec, state, base]);
  if (!api) return null;
  return createPortal(<div className="doc-viewer-backdrop" onClick={onClose}>
    <div className="doc-viewer api-viewer" role="dialog" aria-label={`API: ${title}`} onClick={(event) => event.stopPropagation()}>
      <div className="doc-viewer-bar">
        <b className="doc-viewer-title">{"{ }"} API · {title}</b>
        {apis.length > 1 && <span className="doc-viewer-tabs" role="tablist">{apis.map((item, at) =>
          <button key={item.id} role="tab" aria-selected={at === index} className={at === index ? "on" : ""} onClick={() => setIndex(at)}>{item.title || item.id}</button>)}</span>}
        <span className="ux-spacer" />
        {state && <Publication base={base} state={state} onState={setState} />}
        {state && <KeyState base={base} state={state} onState={setState} />}
        {state?.server && <span className="muted" title="Сервер, на який ідуть виклики">→ {state.server}</span>}
        <button onClick={onClose} aria-label="Закрити API">✕</button>
      </div>
      <div className="doc-viewer-body api-viewer-body">
        {problem ? <p className="bad doc-viewer-pad">{problem}</p>
          : !document ? <p className="muted doc-viewer-pad">Завантаження специфікації…</p>
          : <>
            {state && !state.can_call && <p className="muted doc-viewer-pad">Опис методів доступний; виклик («Try it out → Execute») - лише з правом «admin» у контурі.</p>}
            <Suspense fallback={<p className="muted doc-viewer-pad">Завантаження Swagger UI…</p>}>
              <SwaggerUI spec={document} docExpansion="list" defaultModelsExpandDepth={0} displayRequestDuration tryItOutEnabled={false}
                requestInterceptor={(req: Row) => { req.credentials = "same-origin"; return req; }} />
            </Suspense>
          </>}
      </div>
    </div>
  </div>, window.document.body);
}

/** The block of the model the diagram id points at (systems, containers, nodes, people). */
export function blockOf(model: Row | null | undefined, id: string): Row | null {
  const bare = id.replace(/^(node|boundary):/, "");
  for (const collection of ["systems", "containers", "nodes", "people"]) {
    const found = (model?.[collection] || []).find((item: Row) => item?.id === bare);
    if (found) return found;
  }
  return null;
}
