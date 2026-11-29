import dagre from "@dagrejs/dagre";
import type { Row } from "./api";

/**
 * C4 views of a contour model (https://c4model.com): System Context, Container and Deployment.
 * Pure functions: which elements, boundaries and relations each view has, and where they stand (dagre layout).
 */

export type C4Kind = "person" | "system" | "container";
export type C4Level = "context" | "container" | "deployment";
export type C4Element = { id: string; kind: C4Kind; name: string; type: string; description: string; external: boolean; parent?: string };
export type C4Group = { id: string; kind: "boundary" | "node"; name: string; type: string; lines: string[]; parent?: string };
export type C4Relation = { from: string; to: string; description: string; technology: string };
export type C4View = { level: C4Level; title: string; elements: C4Element[]; groups: C4Group[]; relations: C4Relation[] };

export const LEVEL_TITLE: Record<C4Level, string> = { context: "System Context", container: "Container", deployment: "Deployment" };

const list = (model: Row, key: string): Row[] => (Array.isArray(model?.[key]) ? model[key].filter((item: Row) => item && item.id) : []);

export function focusSystem(model: Row): string | null {
  const systems = list(model, "systems");
  if (systems.some((item) => item.id === model.focus)) return model.focus;
  const withContainers = new Set(list(model, "containers").map((item) => item.system));
  return (systems.find((item) => !item.external && withContainers.has(item.id)) || systems[0])?.id || null;
}

function person(item: Row): C4Element {
  return { id: item.id, kind: "person", name: item.name || item.id, type: item.external ? "External Person" : "Person", description: item.description || "", external: !!item.external };
}
function system(item: Row): C4Element {
  return { id: item.id, kind: "system", name: item.name || item.id, type: item.external ? "External Software System" : "Software System", description: item.description || "", external: !!item.external };
}
function container(item: Row, systems: Map<string, Row>): C4Element {
  const external = !!systems.get(item.system)?.external;
  return { id: item.id, kind: "container", name: item.name || item.id, type: `Container${item.technology ? `: ${item.technology}` : ""}`, description: item.description || "", external };
}

/** Relations of the model raised to the elements a view shows; duplicates merged, a relation inside one element dropped. */
function lift(model: Row, place: (id: string) => string | null): C4Relation[] {
  const merged = new Map<string, C4Relation>();
  for (const relation of Array.isArray(model?.relations) ? model.relations : []) {
    const from = place(relation?.from), to = place(relation?.to);
    if (!from || !to || from === to) continue;
    const key = `${from}->${to}`;
    const known = merged.get(key);
    if (!known) merged.set(key, { from, to, description: relation.description || "", technology: relation.technology || "" });
    else {
      if (relation.description && !known.description.split("; ").includes(relation.description)) known.description = [known.description, relation.description].filter(Boolean).join("; ");
      if (relation.technology && !known.technology.split(", ").includes(relation.technology)) known.technology = [known.technology, relation.technology].filter(Boolean).join(", ");
    }
  }
  return [...merged.values()];
}

export function buildView(model: Row, level: C4Level, focus: string | null = focusSystem(model), title = ""): C4View {
  const systems = new Map(list(model, "systems").map((item) => [item.id, item]));
  const containers = list(model, "containers");
  const systemOf = new Map(containers.map((item) => [item.id, item.system]));
  const people = list(model, "people");
  const focusRow = focus ? systems.get(focus) : undefined;
  if (level === "context") {
    const elements = [...people.map(person), ...[...systems.values()].map(system)];
    const ids = new Set(elements.map((item) => item.id));
    const relations = lift(model, (id) => (ids.has(id) ? id : systemOf.has(id) && ids.has(systemOf.get(id)) ? systemOf.get(id) : null));
    return { level, title: `[System Context] ${title}${focusRow ? ` · ${focusRow.name}` : ""}`, elements, groups: [], relations };
  }
  if (level === "container") {
    const inside = containers.filter((item) => item.system === focus).map((item) => ({ ...container(item, systems), parent: `boundary:${focus}` }));
    const insideIds = new Set(inside.map((item) => item.id));
    const place = (id: string): string | null => {
      if (insideIds.has(id)) return id;
      if (id === focus) return null; // a relation to the system itself has no single container: not drawn
      if (people.some((item) => item.id === id)) return id;
      if (systems.has(id)) return id;
      const owner = systemOf.get(id);
      return owner && owner !== focus ? owner : null;
    };
    const relations = lift(model, place).filter((item) => insideIds.has(item.from) || insideIds.has(item.to));
    const used = new Set(relations.flatMap((item) => [item.from, item.to]));
    const outside = [...people.filter((item) => used.has(item.id)).map(person), ...[...systems.values()].filter((item) => item.id !== focus && used.has(item.id)).map(system)];
    const groups: C4Group[] = focusRow ? [{ id: `boundary:${focus}`, kind: "boundary", name: focusRow.name || focus || "", type: "Software System", lines: [] }] : [];
    return { level, title: `[Container] ${title}${focusRow ? ` · ${focusRow.name}` : ""}`, elements: [...outside, ...inside], groups, relations };
  }
  // deployment: nested nodes with the containers they run
  const nodes = list(model, "nodes");
  const nodeIds = new Set(nodes.map((item) => item.id));
  const groups: C4Group[] = nodes.map((node) => ({
    id: `node:${node.id}`, kind: "node", name: node.name || node.id,
    type: `Deployment Node${node.technology ? `: ${node.technology}` : ""}`,
    lines: [...(Array.isArray(node.ip) ? node.ip : node.ip ? [node.ip] : []), ...(Number(node.instances) > 1 ? [`x${node.instances}`] : [])],
    parent: node.parent && nodeIds.has(node.parent) ? `node:${node.parent}` : undefined,
  }));
  const elements: C4Element[] = [];
  const byId = new Map(containers.map((item) => [item.id, item]));
  for (const node of nodes) {
    for (const hosted of Array.isArray(node.hosts) ? node.hosts : []) {
      const row = byId.get(hosted);
      if (row && !elements.some((item) => item.id === row.id)) elements.push({ ...container(row, systems), parent: `node:${node.id}` });
    }
  }
  const shown = new Set(elements.map((item) => item.id));
  const relations = lift(model, (id) => (shown.has(id) ? id : null));
  return { level, title: `[Deployment] ${title}`, elements, groups, relations };
}

export type Box = { x: number; y: number; width: number; height: number };
export type Placed = { view: C4View; boxes: Map<string, Box>; edges: { relation: C4Relation; points: { x: number; y: number }[] }[]; width: number; height: number };

export const SIZE: Record<C4Kind, { width: number; height: number }> = {
  person: { width: 220, height: 170 },
  system: { width: 240, height: 150 },
  container: { width: 240, height: 150 },
};

/** Positions of everything in a view: dagre with clusters for the system boundary and the deployment nodes. */
export function layout(view: C4View, rankdir: "TB" | "LR" = "TB"): Placed {
  const graph = new dagre.graphlib.Graph({ compound: true, multigraph: true });
  graph.setGraph({ rankdir, nodesep: 60, ranksep: 90, edgesep: 20, marginx: 30, marginy: 30 });
  graph.setDefaultEdgeLabel(() => ({}));
  for (const group of view.groups) graph.setNode(group.id, { label: group.name, paddingTop: 50, paddingBottom: 20, paddingLeft: 20, paddingRight: 20 });
  for (const group of view.groups) if (group.parent) graph.setParent(group.id, group.parent);
  for (const element of view.elements) {
    graph.setNode(element.id, { ...SIZE[element.kind] });
    if (element.parent) graph.setParent(element.id, element.parent);
  }
  view.relations.forEach((relation, index) => graph.setEdge(relation.from, relation.to, { width: 160, height: 36, labelpos: "c" }, `r${index}`));
  // an empty deployment node still needs a size: a placeholder keeps it visible
  for (const group of view.groups) {
    if (!view.elements.some((item) => item.parent === group.id) && !view.groups.some((item) => item.parent === group.id)) {
      graph.setNode(`${group.id}:empty`, { width: 200, height: 30 });
      graph.setParent(`${group.id}:empty`, group.id);
    }
  }
  dagre.layout(graph);
  const boxes = new Map<string, Box>();
  for (const id of graph.nodes()) {
    const node = graph.node(id);
    if (!node) continue;
    boxes.set(id, { x: node.x - node.width / 2, y: node.y - node.height / 2, width: node.width, height: node.height });
  }
  const edges = view.relations.map((relation, index) => ({ relation, points: (graph.edge({ v: relation.from, w: relation.to, name: `r${index}` })?.points || []) as { x: number; y: number }[] }));
  const all = [...boxes.values()];
  const width = Math.max(400, ...all.map((box) => box.x + box.width)) + 30;
  const height = Math.max(200, ...all.map((box) => box.y + box.height)) + 30;
  return { view, boxes, edges, width, height };
}

/** Words of a text split into lines of about `size` characters, at most `max` lines. */
export function wrap(text: string, size: number, max: number): string[] {
  const lines: string[] = [];
  let line = "";
  for (const word of String(text || "").split(/\s+/).filter(Boolean)) {
    if ((line + " " + word).trim().length > size && line) { lines.push(line); line = word; } else line = `${line} ${word}`.trim();
    if (lines.length === max) break;
  }
  if (line && lines.length < max) lines.push(line);
  if (lines.length === max && String(text).length > lines.join(" ").length) lines[max - 1] = `${lines[max - 1]}…`;
  return lines;
}
