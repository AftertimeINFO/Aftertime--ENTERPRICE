import { useMemo } from "react";
import type { Row } from "./api";

/**
 * Forms for every part of a contour model (C4 elements, deployment nodes, relations, entry points).
 * Each change goes to the draft at once, so the diagrams show it before it is saved.
 */

export type Collection = "people" | "systems" | "containers" | "nodes" | "relations" | "endpoints";
type Field = {
  key: string; label: string;
  type?: "text" | "bool" | "number" | "select" | "ref" | "refs" | "lines" | "textarea";
  options?: string[]; ref?: Collection | "elements"; wide?: boolean; hint?: string;
};

export const COLLECTIONS: { key: Collection; title: string; c4: string }[] = [
  { key: "people", title: "Люди", c4: "Person" },
  { key: "systems", title: "Системи", c4: "Software System" },
  { key: "containers", title: "Контейнери", c4: "Container" },
  { key: "nodes", title: "Вузли розгортання", c4: "Deployment Node" },
  { key: "relations", title: "Зв'язки", c4: "Relationship" },
  { key: "endpoints", title: "Точки входу", c4: "API-тести" },
];

export const FIELDS: Record<Collection, Field[]> = {
  people: [{ key: "id", label: "id" }, { key: "name", label: "Назва" }, { key: "description", label: "Опис", type: "textarea", wide: true }, { key: "external", label: "Зовнішня", type: "bool" }],
  systems: [{ key: "id", label: "id" }, { key: "name", label: "Назва" }, { key: "description", label: "Опис", type: "textarea", wide: true }, { key: "external", label: "Зовнішня", type: "bool" }],
  containers: [{ key: "id", label: "id" }, { key: "system", label: "Система", type: "ref", ref: "systems" }, { key: "name", label: "Назва" },
    { key: "technology", label: "Технологія", hint: "мова, платформа, порт" }, { key: "description", label: "Опис", type: "textarea", wide: true }],
  nodes: [{ key: "id", label: "id" }, { key: "parent", label: "Усередині вузла", type: "ref", ref: "nodes" }, { key: "name", label: "Назва" },
    { key: "technology", label: "Технологія", hint: "ОС, віртуалізація, Docker" }, { key: "ip", label: "Адреси (IP, ім'я)", type: "lines", hint: "по рядку на адресу" },
    { key: "instances", label: "Екземплярів", type: "number" }, { key: "hosts", label: "Контейнери на вузлі", type: "refs", ref: "containers", wide: true },
    { key: "description", label: "Опис", type: "textarea", wide: true }],
  relations: [{ key: "from", label: "Від", type: "ref", ref: "elements" }, { key: "to", label: "До", type: "ref", ref: "elements" },
    { key: "description", label: "Що робить" }, { key: "technology", label: "Технологія / протокол", hint: "HTTPS 9443, apikey" }],
  endpoints: [{ key: "id", label: "id" }, { key: "title", label: "Назва" }, { key: "system", label: "Система шаблонів", hint: "endpoint.system у шаблоні, напр. b24" },
    { key: "container", label: "Контейнер", type: "ref", ref: "containers" }, { key: "url", label: "Адреса", wide: true, hint: "http://… або https://…" },
    { key: "role", label: "Призначення", type: "select", options: ["api", "policy"] },
    { key: "auth.type", label: "Вхід", type: "select", options: ["none", "apikey", "basic", "bearer"] }, { key: "auth.header", label: "Заголовок ключа" },
    { key: "auth.secret", label: "Секрет", hint: "назва, не значення" }, { key: "auth.user", label: "Користувач (Basic)" },
    { key: "tls.ca", label: "Сертифікат CA", hint: "id з certificates" }, { key: "probe", label: "Шлях перевірки політики" },
    { key: "expect.status", label: "Очікуваний HTTP", type: "number" }, { key: "expect.refused", label: "Порт закритий", type: "bool" }],
};

const EMPTY: Record<Collection, Row> = {
  people: { name: "" }, systems: { name: "" }, containers: { name: "", technology: "" }, nodes: { name: "", ip: [], hosts: [] },
  relations: { description: "" }, endpoints: { title: "", url: "https://", role: "api", auth: { type: "none" } },
};

function read(item: Row, path: string): any {
  return path.split(".").reduce((value: any, key) => (value == null ? undefined : value[key]), item);
}

function write(item: Row, path: string, value: any): Row {
  const [head, ...rest] = path.split(".");
  const next = { ...item };
  if (!rest.length) {
    if (value === "" || value === undefined || (Array.isArray(value) && !value.length && head !== "hosts" && head !== "ip")) delete next[head];
    else next[head] = value;
    return next;
  }
  const child = write(typeof next[head] === "object" && next[head] ? next[head] : {}, rest.join("."), value);
  if (Object.keys(child).length) next[head] = child; else delete next[head];
  return next;
}

function nextId(base: string, used: Set<string>): string {
  let index = 1;
  while (used.has(`${base}${index}`)) index += 1;
  return `${base}${index}`;
}

type Props = {
  model: Row; collection: Collection; selected?: string | null; compact?: boolean;
  onChange: (model: Row) => void; onSelect?: (collection: Collection, id: string | null) => void;
};

/** A table of one part of the model; the selected row opens as a form. */
export function CollectionEditor({ model, collection, selected, compact, onChange, onSelect }: Props) {
  const items: Row[] = Array.isArray(model[collection]) ? model[collection] : [];
  const keyOf = (item: Row, index: number) => (collection === "relations" ? `#${index}` : item.id);
  const refs = useMemo(() => ({
    elements: [...(model.people || []), ...(model.systems || []), ...(model.containers || [])].map((item: Row) => ({ id: item.id, name: item.name || item.id })),
    systems: (model.systems || []).map((item: Row) => ({ id: item.id, name: item.name || item.id })),
    containers: (model.containers || []).map((item: Row) => ({ id: item.id, name: item.name || item.id })),
    nodes: (model.nodes || []).map((item: Row) => ({ id: item.id, name: item.name || item.id })),
  }) as Record<string, { id: string; name: string }[]>, [model]);
  const setItems = (next: Row[]) => onChange({ ...model, [collection]: next });
  const add = () => {
    const used = new Set([...(model.people || []), ...(model.systems || []), ...(model.containers || []), ...(model.nodes || []), ...(model.endpoints || [])].map((item: Row) => item.id));
    const base = { people: "person", systems: "system", containers: "container", nodes: "node", relations: "", endpoints: "endpoint" }[collection];
    const item = collection === "relations" ? { ...EMPTY.relations } : { id: nextId(base, used), ...EMPTY[collection] };
    setItems([...items, item]);
    onSelect?.(collection, collection === "relations" ? `#${items.length}` : item.id);
  };
  const remove = (index: number) => {
    const item = items[index];
    const usedBy = collection === "relations" ? [] : (model.relations || []).filter((relation: Row) => relation.from === item.id || relation.to === item.id).length;
    if (usedBy && !window.confirm(`Елемент ${item.id} має зв'язки (${usedBy}). Видалити його разом із ними?`)) return;
    const next: Row = { ...model, [collection]: items.filter((_, position) => position !== index) };
    if (usedBy) next.relations = (model.relations || []).filter((relation: Row) => relation.from !== item.id && relation.to !== item.id);
    onChange(next);
    onSelect?.(collection, null);
  };
  const open = items.findIndex((item, index) => keyOf(item, index) === selected);
  return <div className="model-collection">
    {!compact && <><table className="env-table">
      <thead><tr>{FIELDS[collection].filter((field) => !field.wide && field.type !== "textarea").slice(0, 5).map((field) => <th key={field.key}>{field.label}</th>)}<th /></tr></thead>
      <tbody>{items.map((item, index) => <tr key={keyOf(item, index)} className={`clickable ${index === open ? "active" : ""}`} onClick={() => onSelect?.(collection, keyOf(item, index))}>
        {FIELDS[collection].filter((field) => !field.wide && field.type !== "textarea").slice(0, 5).map((field) => {
          const value = read(item, field.key);
          const shown = field.type === "ref" ? refs[field.ref || ""]?.find((option) => option.id === value)?.name || value : Array.isArray(value) ? value.join(", ") : typeof value === "boolean" ? (value ? "так" : "") : value;
          return <td key={field.key}>{shown ?? ""}</td>;
        })}
        <td><button className="link" onClick={(event) => { event.stopPropagation(); remove(index); }}>видалити</button></td>
      </tr>)}</tbody>
    </table>
    <button onClick={add}>＋ {COLLECTIONS.find((item) => item.key === collection)?.title}</button></>}
    {open >= 0 && <ElementForm collection={collection} item={items[open]} refs={refs}
      onChange={(next) => { setItems(items.map((item, index) => (index === open ? next : item))); if (collection !== "relations" && next.id !== items[open].id) onSelect?.(collection, next.id); }}
      onRename={(from, to) => onChange(renameEverywhere({ ...model, [collection]: items.map((item, index) => (index === open ? { ...item, id: to } : item)) }, from, to))} />}
  </div>;
}

/** A changed id is changed everywhere it is used: relations, containers of a system, nodes, entry points. */
export function renameEverywhere(model: Row, from: string, to: string): Row {
  const swap = (value: any) => (value === from ? to : value);
  return {
    ...model,
    containers: (model.containers || []).map((item: Row) => ({ ...item, system: swap(item.system) })),
    nodes: (model.nodes || []).map((item: Row) => ({ ...item, parent: swap(item.parent), hosts: (item.hosts || []).map(swap) })),
    relations: (model.relations || []).map((item: Row) => ({ ...item, from: swap(item.from), to: swap(item.to) })),
    endpoints: (model.endpoints || []).map((item: Row) => ({ ...item, container: swap(item.container) })),
    focus: swap(model.focus),
  };
}

function ElementForm({ collection, item, refs, onChange, onRename }: {
  collection: Collection; item: Row; refs: Record<string, { id: string; name: string }[]>;
  onChange: (item: Row) => void; onRename: (from: string, to: string) => void;
}) {
  return <div className="model-form">
    <h4>{COLLECTIONS.find((entry) => entry.key === collection)?.c4}: {item.name || item.title || item.id || `${item.from || "?"} → ${item.to || "?"}`}</h4>
    <div className="model-fields">
      {FIELDS[collection].map((field) => {
        const value = read(item, field.key);
        const set = (next: any) => onChange(write(item, field.key, next));
        let input;
        if (field.key === "id") {
          input = <input defaultValue={value || ""} key={value} onBlur={(event) => { const next = event.target.value.trim(); if (next && next !== value) onRename(value, next); }} />;
        } else if (field.type === "bool") {
          input = <input type="checkbox" checked={!!value} onChange={(event) => set(event.target.checked || undefined)} />;
        } else if (field.type === "number") {
          input = <input type="number" value={value ?? ""} onChange={(event) => set(event.target.value === "" ? undefined : Number(event.target.value))} />;
        } else if (field.type === "select") {
          input = <select value={value || ""} onChange={(event) => set(event.target.value || undefined)}><option value="">—</option>{field.options!.map((option) => <option key={option}>{option}</option>)}</select>;
        } else if (field.type === "ref") {
          input = <select value={value || ""} onChange={(event) => set(event.target.value || undefined)}>
            <option value="">—</option>{(refs[field.ref || ""] || []).filter((option) => option.id !== item.id).map((option) => <option key={option.id} value={option.id}>{option.name} ({option.id})</option>)}
          </select>;
        } else if (field.type === "refs") {
          const chosen: string[] = Array.isArray(value) ? value : [];
          input = <div className="model-refs">{(refs[field.ref || ""] || []).map((option) => <label key={option.id}>
            <input type="checkbox" checked={chosen.includes(option.id)} onChange={(event) => set(event.target.checked ? [...chosen, option.id] : chosen.filter((id) => id !== option.id))} />{option.name}
          </label>)}</div>;
        } else if (field.type === "lines") {
          input = <textarea rows={2} value={(Array.isArray(value) ? value : []).join("\n")} onChange={(event) => set(event.target.value.split("\n").map((line) => line.trim()).filter(Boolean))} />;
        } else if (field.type === "textarea") {
          input = <textarea rows={2} value={value || ""} onChange={(event) => set(event.target.value)} />;
        } else {
          input = <input value={value ?? ""} onChange={(event) => set(event.target.value)} />;
        }
        return <label key={field.key} className={field.wide || field.type === "refs" || field.type === "textarea" ? "wide" : ""}>
          <span>{field.label}{field.hint && <small className="muted"> · {field.hint}</small>}</span>{input}
        </label>;
      })}
    </div>
  </div>;
}

/** Which collection an element of a diagram belongs to. */
export function collectionOf(model: Row, id: string, kind: string): Collection | null {
  if (kind === "node") return "nodes";
  for (const key of ["people", "systems", "containers", "nodes"] as Collection[]) if ((model[key] || []).some((item: Row) => item.id === id)) return key;
  return null;
}
