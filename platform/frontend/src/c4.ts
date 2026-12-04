import dagre from "@dagrejs/dagre";
import type { Row } from "./api";

/**
 * C4 views of a contour model (https://c4model.com): System Context, Container and Deployment.
 * Pure functions: which elements, boundaries and relations each view has, and where they stand (dagre layout).
 */

// 1.54.0: "node" - a deployment node drawn folded (one box with a summary of what is inside), "infra" - an
// infrastructure node (equipment: POS terminal, firewall); both appear only on the Deployment view.
// 1.57.0: "place" - a nested block on the System Context (a deployment node with `context: true`, e.g. «Прокати»):
// one box for all the workstations inside it; opening it shows its own Deployment view
export type C4Kind = "person" | "system" | "container" | "node" | "infra" | "place";
export type C4Level = "context" | "container" | "deployment";
// 1.58.0: `remote` - the node has remote access (VNC/RDP/SSH): the diagram draws the buttons «керування» / «перегляд» on it
export type C4Element = { id: string; kind: C4Kind; name: string; type: string; description: string; external: boolean; parent?: string; node?: string; remote?: boolean;
  /** 1.88.0: how many documents the block has (its «📄 Документація» button) */ docs?: number;
  /** 1.91.0: the host of the integration (the first address among the parameters of its system type) */ host?: string;
  /** 1.100.0: how many APIs (Swagger) the block has (its «{ } API» button) */ apis?: number };
// 1.59.0: `foldable` - a deployment node with something inside (nodes or containers): the diagram draws «⊟ згорнути» on it
export type C4Group = { id: string; kind: "boundary" | "node"; name: string; type: string; lines: string[]; parent?: string; remote?: boolean; foldable?: boolean;
  /** 1.90.0: documents of an open deployment node (its «📄») */ docs?: number };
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

/** 1.88.0: documents of a block of the model (notes of «Документація», files, links). */
export function docsOf(item: Row | null | undefined): Row[] {
  return Array.isArray(item?.docs) ? item!.docs.filter((doc: Row) => doc && typeof doc.target === "string" && doc.target.trim()) : [];
}

/** 1.100.0: APIs (Swagger) of a block - an id and a specification each. */
export function apisCount(item: Row | null | undefined): number {
  return Array.isArray(item?.apis) ? item!.apis.filter((api: Row) => api && api.id && api.spec).length : 0;
}

/** 1.91.0: the host an integration talks to - the first `http(s)://` address among the parameters of the block. */
export function hostOf(item: Row | null | undefined): string | undefined {
  const params = item?.params && typeof item.params === "object" ? Object.values(item.params as Row) : [];
  for (const value of params) {
    if (typeof value !== "string" || !/^https?:\/\//i.test(value.trim())) continue;
    try { return new URL(value.trim()).host || undefined; } catch { /* not an address */ }
  }
  return undefined;
}

function person(item: Row): C4Element {
  return { id: item.id, kind: "person", name: item.name || item.id, type: item.external ? "External Person" : "Person", description: item.description || "", external: !!item.external, docs: docsOf(item).length, apis: apisCount(item) };
}
function system(item: Row): C4Element {
  return { id: item.id, kind: "system", name: item.name || item.id, type: item.external ? "External Software System" : "Software System", description: item.description || "", external: !!item.external, docs: docsOf(item).length, apis: apisCount(item), host: hostOf(item) };
}
function container(item: Row, systems: Map<string, Row>): C4Element {
  const external = !!systems.get(item.system)?.external;
  return { id: item.id, kind: "container", name: item.name || item.id, type: `Container${item.technology ? `: ${item.technology}` : ""}`, description: item.description || "", external, docs: docsOf(item).length, apis: apisCount(item), host: hostOf(item) };
}

/** Relations of the model raised to the elements a view shows; duplicates merged, a relation inside one element dropped. */
function lift(model: Row, place: (id: string) => string | string[] | null): C4Relation[] {
  const merged = new Map<string, C4Relation>();
  const many = (id: string): string[] => { const value = place(id); return value == null ? [] : Array.isArray(value) ? value : [value]; };
  for (const relation of Array.isArray(model?.relations) ? model.relations : []) {
    // 1.54.0: a container on several nodes is several instances: the relation is drawn from each of them
    for (const from of many(relation?.from)) for (const to of many(relation?.to)) {
      if (!from || !to || from === to) continue;
      const key = `${from}->${to}`;
      const known = merged.get(key);
      if (!known) merged.set(key, { from, to, description: relation.description || "", technology: relation.technology || "" });
      else {
        if (relation.description && !known.description.split("; ").includes(relation.description)) known.description = [known.description, relation.description].filter(Boolean).join("; ");
        if (relation.technology && !known.technology.split(", ").includes(relation.technology)) known.technology = [known.technology, relation.technology].filter(Boolean).join(", ");
      }
    }
  }
  return [...merged.values()];
}

/** 1.54.0: a node with nodes inside is drawn folded until opened: `collapsed: true`, or an imported zone or hall (LANState).
 * 1.59.0: also a node with only containers inside (an imported workstation or cash desk: «Клієнт 1С», «ВебЧек»). */
export function foldedByDefault(node: Row, hasChildren: boolean): boolean {
  if (!hasChildren || node?.collapsed === false) return false;
  return node?.collapsed === true || node?.source === "lanstate";
}

/** Ids of the nodes that are folded on the Deployment view: folded by default unless the person opened them (`toggled`). */
export function foldedNodes(model: Row, toggled: ReadonlySet<string> = new Set()): Set<string> {
  const nodes = list(model, "nodes");
  const inside = foldableNodes(model);
  return new Set(nodes.filter((node) => foldedByDefault(node, inside.has(node.id)) !== toggled.has(node.id)).map((node) => node.id));
}

/** 1.59.0: nodes that can be folded: with nodes inside or with containers running on them. */
export function foldableNodes(model: Row): Set<string> {
  const nodes = list(model, "nodes");
  const containers = new Set(list(model, "containers").map((item) => item.id));
  const parents = new Set(nodes.map((item) => item.parent).filter(Boolean));
  return new Set(nodes.filter((node) => parents.has(node.id) || (Array.isArray(node.hosts) && node.hosts.some((id: string) => containers.has(id)))).map((node) => node.id));
}

function nodeType(node: Row): string {
  return `${node.kind === "infrastructure" ? "Infrastructure Node" : "Deployment Node"}${node.technology ? `: ${node.technology}` : ""}`;
}

/** 1.58.0: a node that a remote session can be opened to (module «Віддалений доступ»). */
export function hasRemote(node: Row): boolean {
  return Array.isArray(node?.access) && node.access.some((item: Row) => ["vnc", "rdp", "ssh"].includes(item?.type));
}

function addresses(node: Row): string[] {
  return Array.isArray(node.ip) ? node.ip : node.ip ? [node.ip] : [];
}

/** 1.57.0: a node and every node inside it. */
export function subtree(model: Row, root: string): Set<string> {
  const nodes = list(model, "nodes");
  const inside = new Set<string>([root]);
  for (let grown = true; grown;) {
    grown = false;
    for (const node of nodes) if (node.parent && inside.has(node.parent) && !inside.has(node.id)) { inside.add(node.id); grown = true; }
  }
  return inside;
}

/** 1.57.0: what is inside a node, in short: «14 груп, ПК ×90, POS-термінал ×23». */
export function nodeSummary(model: Row, root: string): string {
  const nodes = list(model, "nodes");
  const children = new Map<string, Row[]>();
  for (const node of nodes) if (node.parent) children.set(node.parent, [...(children.get(node.parent) || []), node]);
  const counts = new Map<string, number>();
  let groups = 0;
  const walk = (id: string, depth: number): void => {
    for (const child of children.get(id) || []) {
      if (children.has(child.id) && depth < 20) { groups += 1; walk(child.id, depth + 1); }
      else counts.set(child.technology || "вузол", (counts.get(child.technology || "вузол") || 0) + Math.max(1, Number(child.instances) || 1));
    }
  };
  walk(root, 0);
  return [groups ? `${groups} груп` : "", ...[...counts].map(([name, count]) => `${name} ×${count}`)].filter(Boolean).join(", ");
}

/** 1.57.0: the nested blocks of the System Context: deployment nodes marked `context: true`. */
export function contextPlaces(model: Row): Row[] {
  return list(model, "nodes").filter((node) => node.context === true);
}

export function buildView(model: Row, level: C4Level, focus: string | null = focusSystem(model), title = "", toggled: ReadonlySet<string> = new Set(),
  root: string | null = null): C4View {
  const systems = new Map(list(model, "systems").map((item) => [item.id, item]));
  const containers = list(model, "containers");
  const systemOf = new Map(containers.map((item) => [item.id, item.system]));
  // 1.84.0: `context_people: false` - the people (stakeholders) are not drawn on the System Context
  const people = level === "context" && model?.context_people === false ? [] : list(model, "people");
  const focusRow = focus ? systems.get(focus) : undefined;
  if (level === "context") {
    const elements = [...people.map(person), ...[...systems.values()].map(system)];
    const ids = new Set(elements.map((item) => item.id));
    const relations = lift(model, (id) => (ids.has(id) ? id : systemOf.has(id) && ids.has(systemOf.get(id)) ? systemOf.get(id) : null));
    // 1.57.0: a nested block (all the workstations of the halls): its people work there, its containers belong to systems
    const nodes = list(model, "nodes");
    for (const place of contextPlaces(model)) {
      const inside = subtree(model, place.id);
      const rows = nodes.filter((node) => inside.has(node.id));
      elements.push({ id: place.id, kind: "place", node: place.id, name: `${place.name || place.id} ⊞`, type: "Вкладений блок · робочі місця",
        description: nodeSummary(model, place.id) || place.description || "", external: false });
      const users = new Set(rows.flatMap((node) => (Array.isArray(node.users) ? node.users : [])));
      for (const user of users) if (ids.has(user)) relations.push({ from: user, to: place.id, description: "працює на робочих місцях", technology: "" });
      const hosted = new Map<string, string[]>();
      for (const node of rows) for (const item of Array.isArray(node.hosts) ? node.hosts : []) {
        const owner = systemOf.get(item);
        if (owner && ids.has(owner)) hosted.set(owner, [...new Set([...(hosted.get(owner) || []), containers.find((row) => row.id === item)?.name || item])]);
      }
      for (const [owner, names] of hosted) relations.push({ from: place.id, to: owner, description: names.join(", "), technology: "" });
    }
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
    const groups: C4Group[] = focusRow ? [{ id: `boundary:${focus}`, kind: "boundary", name: focusRow.name || focus || "", type: "Software System", lines: [], docs: docsOf(focusRow).length }] : [];
    return { level, title: `[Container] ${title}${focusRow ? ` · ${focusRow.name}` : ""}`, elements: [...outside, ...inside], groups, relations };
  }
  // deployment: nested nodes with the containers they run. 1.54.0: equipment is an infrastructure node; a folded node
  // (a zone or a hall of workstations) is one box with a summary, and what runs inside it is drawn as that box
  // 1.57.0: an opened nested block - only that node and what is inside it, the node itself open
  const inBlock = root && list(model, "nodes").some((node) => node.id === root) ? subtree(model, root) : null;
  const nodes = list(model, "nodes").filter((node) => !inBlock || inBlock.has(node.id));
  const nodeById = new Map(nodes.map((item) => [item.id, item]));
  const children = new Map<string, Row[]>();
  for (const node of nodes) if (node.parent && nodeById.has(node.parent)) children.set(node.parent, [...(children.get(node.parent) || []), node]);
  const folded = foldedNodes(model, toggled);
  if (root) folded.delete(root);
  // the folded node a node is hidden in (the outermost one), or null when the node is visible
  const hiddenIn = (node: Row): string | null => {
    let found: string | null = null;
    const seen = new Set<string>();
    for (let parent = node.parent; parent && nodeById.has(parent) && !seen.has(parent); parent = nodeById.get(parent)!.parent) {
      seen.add(parent);
      if (folded.has(parent)) found = parent;
    }
    return found;
  };
  const visible = nodes.filter((node) => !hiddenIn(node));
  const summary = (node: Row): string => {
    const counts = new Map<string, number>();
    const walk = (row: Row, depth: number): void => {
      for (const child of children.get(row.id) || []) {
        if (children.has(child.id) && depth < 20) walk(child, depth + 1);
        else counts.set(child.technology || "вузол", (counts.get(child.technology || "вузол") || 0) + Math.max(1, Number(child.instances) || 1));
      }
    };
    walk(node, 0);
    const halls = (children.get(node.id) || []).filter((child) => children.has(child.id)).length;
    // 1.59.0: a folded workstation - the containers it runs
    const own = children.has(node.id) ? [] : (Array.isArray(node.hosts) ? node.hosts : []).map((id: string) => containers.find((item) => item.id === id)?.name || id);
    return [halls ? `${halls} груп` : "", ...[...counts].map(([name, count]) => `${name} ×${count}`), ...own].filter(Boolean).join(", ");
  };
  const foldable = foldableNodes(model);
  const groups: C4Group[] = [];
  const elements: C4Element[] = [];
  for (const node of visible) {
    const parent = node.parent && nodeById.has(node.parent) ? `node:${node.parent}` : undefined;
    if (folded.has(node.id)) {
      elements.push({ id: node.id, kind: "node", node: node.id, name: `${node.name || node.id} ⊞`, type: nodeType(node), parent,
        description: [summary(node), ...addresses(node)].filter(Boolean).join(" · "), external: false, remote: hasRemote(node), docs: docsOf(node).length, apis: apisCount(node) });
    } else if (node.kind === "infrastructure" && !children.has(node.id)) {
      elements.push({ id: node.id, kind: "infra", node: node.id, name: node.name || node.id, type: nodeType(node), parent,
        description: [node.description || "", ...addresses(node)].filter(Boolean).join(" · "), external: false, remote: hasRemote(node), docs: docsOf(node).length, apis: apisCount(node) });
    } else {
      groups.push({ id: `node:${node.id}`, kind: "node", name: node.name || node.id, type: nodeType(node),
        lines: [...addresses(node), ...(Number(node.instances) > 1 ? [`x${node.instances}`] : [])], parent, remote: hasRemote(node),
        foldable: foldable.has(node.id) && node.id !== root, docs: docsOf(node).length });
    }
  }
  // containers: on one node - the container itself; on several - an instance per node (`<container>@<node>`)
  const byId = new Map(containers.map((item) => [item.id, item]));
  const placesOf = new Map<string, string[]>();
  // what a container is drawn as: [element id, where it is (the node, or the folded node it is hidden in)]
  const shownOn = new Map<string, [string, string][]>();
  for (const node of nodes) {
    for (const hosted of Array.isArray(node.hosts) ? node.hosts : []) if (byId.has(hosted)) placesOf.set(hosted, [...(placesOf.get(hosted) || []), node.id]);
  }
  for (const [hosted, places] of placesOf) {
    const ends = new Map<string, string>();
    for (const id of places) {
      const shut = hiddenIn(nodeById.get(id)!) || (folded.has(id) ? id : null);
      if (shut) { ends.set(shut, shut); continue; }
      if (nodeById.get(id)!.kind === "infrastructure") continue;
      const element = places.length > 1 ? `${hosted}@${id}` : hosted;
      elements.push({ ...container(byId.get(hosted)!, systems), id: element, parent: `node:${id}` });
      ends.set(element, id);
    }
    shownOn.set(hosted, [...ends]);
  }
  // a relation between two containers that run on many nodes joins the instances of one node, not every pair
  const merged = new Map<string, C4Relation>();
  for (const relation of Array.isArray(model?.relations) ? model.relations : []) {
    const from = shownOn.get(relation?.from) || [], to = shownOn.get(relation?.to) || [];
    const paired = (placesOf.get(relation?.from)?.length || 0) > 1 && (placesOf.get(relation?.to)?.length || 0) > 1;
    for (const [source, sourceAt] of from) for (const [target, targetAt] of to) {
      if (source === target || (paired && sourceAt !== targetAt)) continue;
      const key = `${source}->${target}`;
      const known = merged.get(key);
      if (!known) merged.set(key, { from: source, to: target, description: relation.description || "", technology: relation.technology || "" });
      else if (relation.description && !known.description.split("; ").includes(relation.description)) known.description = [known.description, relation.description].filter(Boolean).join("; ");
    }
  }
  return { level, title: `[Deployment] ${title}${inBlock ? ` · ${nodeById.get(root!)?.name || root}` : ""}`, elements, groups, relations: [...merged.values()] };
}

export type Box = { x: number; y: number; width: number; height: number };
export type Placed = { view: C4View; boxes: Map<string, Box>; edges: { relation: C4Relation; points: { x: number; y: number }[] }[]; width: number; height: number };

export const SIZE: Record<C4Kind, { width: number; height: number }> = {
  person: { width: 220, height: 170 },
  system: { width: 240, height: 150 },
  container: { width: 240, height: 150 },
  node: { width: 260, height: 170 },
  infra: { width: 200, height: 110 },
  place: { width: 280, height: 160 },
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

// ---------------------------------------------------------------- 1.78.0, 1.81.0: blocks moved and sized by hand (edit mode)

/**
 * Set by hand, per view: `model.layout["<level>:<focus or root>:<TB|LR>"][id]`. A block: `[x, y]` (top-left corner) or
 * `[x, y, width, height]` (1.81.0). A deployment node (`node:<id>`): `[x, y, width, height]` - its smallest frame (the
 * frame still holds everything inside it).
 */
export type Positions = Record<string, number[]>;

export const MIN_BLOCK = { width: 80, height: 50 };

export function layoutKey(level: C4Level, focusOrRoot: string | null, direction: "TB" | "LR"): string {
  return `${level}:${focusOrRoot || ""}:${direction}`;
}

/** The point where the line from the centre of `from` to `towards` leaves the box. */
function border(from: Box, towards: { x: number; y: number }): { x: number; y: number } {
  const cx = from.x + from.width / 2, cy = from.y + from.height / 2;
  const dx = towards.x - cx, dy = towards.y - cy;
  if (!dx && !dy) return { x: cx, y: cy };
  const scale = Math.min(dx ? from.width / 2 / Math.abs(dx) : Infinity, dy ? from.height / 2 / Math.abs(dy) : Infinity);
  return { x: cx + dx * scale, y: cy + dy * scale };
}

const num = (value: unknown, fallback: number) => (typeof value === "number" && Number.isFinite(value) ? value : fallback);

/**
 * The automatic layout with what the person set by hand: moved or resized blocks go where they were put, the deployment
 * nodes around them take the size of their content (and at least their own frame), the relations of a changed block
 * become straight lines. Nothing changes when `positions` has nothing for this view.
 */
export function applyPositions(placed: Placed, positions: Positions | undefined | null): Placed {
  const view = placed.view;
  const entries = positions || {};
  const moved = new Set(Object.keys(entries).filter((id) => view.elements.some((item) => item.id === id) && placed.boxes.has(id)));
  const framed = new Set(Object.keys(entries).filter((id) => view.groups.some((item) => item.id === id) && placed.boxes.has(id) && (entries[id] || []).length === 4));
  if (!moved.size && !framed.size) return placed;
  const boxes = new Map([...placed.boxes].map(([id, box]) => [id, { ...box }]));
  for (const id of moved) {
    const [x, y, width, height] = entries[id];
    const box = boxes.get(id)!;
    boxes.set(id, { x: num(x, box.x), y: num(y, box.y), width: Math.max(MIN_BLOCK.width, num(width, box.width)), height: Math.max(MIN_BLOCK.height, num(height, box.height)) });
  }
  // the groups that hold a changed block or have a frame of their own (and the groups above them) are measured again
  const parentOf = new Map<string, string | undefined>([...view.elements.map((item) => [item.id, item.parent] as const), ...view.groups.map((item) => [item.id, item.parent] as const)]);
  const touched = new Set<string>(framed);
  for (const id of [...moved, ...framed]) for (let parent = parentOf.get(id); parent && !touched.has(parent); parent = parentOf.get(parent)) touched.add(parent);
  for (const id of [...framed]) for (let parent = parentOf.get(id); parent; parent = parentOf.get(parent)) touched.add(parent);
  const depthOf = (id: string): number => { let level = 0; for (let parent = parentOf.get(id); parent; parent = parentOf.get(parent)) level += 1; return level; };
  for (const group of [...view.groups].filter((item) => touched.has(item.id)).sort((a, b) => depthOf(b.id) - depthOf(a.id))) {
    // 1.83.0: an empty node with a frame of its own is just that frame (its placeholder stays where dagre put it)
    const inside = [...view.elements.filter((item) => item.parent === group.id).map((item) => item.id), ...view.groups.filter((item) => item.parent === group.id).map((item) => item.id),
      ...(framed.has(group.id) ? [] : [`${group.id}:empty`])]
      .map((id) => boxes.get(id)).filter((box): box is Box => !!box)
      .map((box) => ({ x: box.x - 20, y: box.y - 50, width: box.width + 40, height: box.height + 70 }));
    const frame = framed.has(group.id) ? (() => { const [x, y, width, height] = entries[group.id]; const box = boxes.get(group.id)!;
      return { x: num(x, box.x), y: num(y, box.y), width: Math.max(MIN_BLOCK.width, num(width, box.width)), height: Math.max(MIN_BLOCK.height, num(height, box.height)) }; })() : null;
    const parts = frame ? [...inside, frame] : inside;
    if (!parts.length) continue;
    const left = Math.min(...parts.map((box) => box.x)), top = Math.min(...parts.map((box) => box.y));
    const right = Math.max(...parts.map((box) => box.x + box.width)), bottom = Math.max(...parts.map((box) => box.y + box.height));
    boxes.set(group.id, { x: left, y: top, width: right - left, height: bottom - top });
  }
  let edges = placed.edges.map((edge) => {
    if (!moved.has(edge.relation.from) && !moved.has(edge.relation.to)) return edge;
    const a = boxes.get(edge.relation.from), b = boxes.get(edge.relation.to);
    if (!a || !b) return edge;
    const centre = (box: Box) => ({ x: box.x + box.width / 2, y: box.y + box.height / 2 });
    const start = border(a, centre(b)), end = border(b, centre(a));
    return { ...edge, points: [start, { x: (start.x + end.x) / 2, y: (start.y + end.y) / 2 }, end] };
  });
  // nothing above or left of the drawing: shift everything when a block went there
  const all = [...boxes.values()];
  const shiftX = Math.max(0, 20 - Math.min(...all.map((box) => box.x))), shiftY = Math.max(0, 20 - Math.min(...all.map((box) => box.y)));
  if (shiftX || shiftY) {
    for (const box of boxes.values()) { box.x += shiftX; box.y += shiftY; }
    edges = edges.map((edge) => ({ ...edge, points: edge.points.map((point) => ({ x: point.x + shiftX, y: point.y + shiftY })) }));
  }
  const width = Math.max(400, ...all.map((box) => box.x + box.width)) + 30;
  const height = Math.max(200, ...all.map((box) => box.y + box.height)) + 30;
  return { view, boxes, edges, width, height };
}
