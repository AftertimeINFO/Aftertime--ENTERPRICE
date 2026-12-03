import { describe, expect, it } from "vitest";
import { applyPositions, buildView, focusSystem, hostOf, layout, wrap } from "./c4";
import { addElement, removeElement } from "./ModelEditor";

const MODEL = {
  people: [{ id: "client", name: "Клієнт" }, { id: "nobody", name: "Ніхто" }],
  systems: [{ id: "ski", name: "SKI" }, { id: "crm", name: "CRM", external: true }, { id: "at", name: "Aftertime" }],
  containers: [
    { id: "web", system: "ski", name: "Веб", technology: "Node" },
    { id: "b24", system: "ski", name: "B24" },
    { id: "atapp", system: "at", name: "Aftertime app" },
  ],
  nodes: [{ id: "host", name: "Хост", ip: ["10.0.0.1"], hosts: ["b24"] }, { id: "docker", parent: "host", name: "Docker", hosts: ["web", "atapp"] }, { id: "empty", name: "Порожній" }],
  relations: [
    { from: "client", to: "web", description: "Бронює" },
    { from: "web", to: "b24", description: "API", technology: "HTTPS" },
    { from: "b24", to: "crm", description: "Профілі" },
    { from: "atapp", to: "b24", description: "Тести", technology: "HTTPS" },
    { from: "atapp", to: "web", description: "E2E" },
  ],
};

describe("C4 views", () => {
  it("focus is the first own system with containers", () => {
    expect(focusSystem(MODEL)).toBe("ski");
    expect(focusSystem({ ...MODEL, focus: "at" })).toBe("at");
  });

  it("system context raises container relations to their systems and merges them", () => {
    const view = buildView(MODEL, "context");
    expect(view.elements.map((item) => item.id)).toEqual(["client", "nobody", "ski", "crm", "at"]);
    const pairs = view.relations.map((item) => `${item.from}>${item.to}`);
    expect(pairs).toEqual(["client>ski", "ski>crm", "at>ski"]);
    expect(view.relations[2].description).toBe("Тести; E2E");
    expect(view.elements.find((item) => item.id === "crm")?.type).toBe("External Software System");
  });

  it("container view keeps only what touches the focus system", () => {
    const view = buildView(MODEL, "container");
    expect(view.groups.map((item) => item.id)).toEqual(["boundary:ski"]);
    expect(view.elements.filter((item) => item.parent).map((item) => item.id)).toEqual(["web", "b24"]);
    expect(view.elements.some((item) => item.id === "nobody")).toBe(false);
    expect(view.relations.map((item) => `${item.from}>${item.to}`)).toEqual(["client>web", "web>b24", "b24>crm", "at>b24", "at>web"]);
  });

  it("deployment view nests nodes and places containers", () => {
    const view = buildView(MODEL, "deployment");
    expect(view.groups.find((item) => item.id === "node:docker")?.parent).toBe("node:host");
    expect(view.groups.find((item) => item.id === "node:host")?.lines).toEqual(["10.0.0.1"]);
    expect(view.elements.map((item) => [item.id, item.parent])).toEqual([["b24", "node:host"], ["web", "node:docker"], ["atapp", "node:docker"]]);
    const placed = layout(view);
    const host = placed.boxes.get("node:host")!, web = placed.boxes.get("web")!;
    expect(web.x).toBeGreaterThanOrEqual(host.x);
    expect(web.y + web.height).toBeLessThanOrEqual(host.y + host.height);
    expect(placed.boxes.has("node:empty")).toBe(true);
    expect(placed.edges.every((edge) => edge.points.length >= 2)).toBe(true);
  });

  // 1.54.0: workstations of the halls (LANState import): folded zone and halls, instances of the 1C client, equipment
  const HALLS = {
    ...MODEL,
    containers: [...MODEL.containers, { id: "client", system: "ski", name: "Клієнт 1С" }, { id: "wc", system: "ski", name: "ВебЧек" }],
    nodes: [
      ...MODEL.nodes,
      { id: "halls", name: "Зали", source: "lanstate", collapsed: true },
      { id: "h1", name: "Зал 1", parent: "halls", source: "lanstate" },
      { id: "h2", name: "Зал 2", parent: "halls", source: "lanstate" },
      { id: "pc1", name: "Оператор 1", parent: "h1", technology: "ПК оператора", hosts: ["client"], ip: ["10.1.0.1"] },
      { id: "pc2", name: "Каса 1", parent: "h1", technology: "ПК каси", hosts: ["client", "wc"] },
      { id: "pos1", name: "POS (1)", parent: "h1", technology: "POS", kind: "infrastructure", ip: ["10.1.0.9"] },
      { id: "pc3", name: "Оператор 1", parent: "h2", technology: "ПК оператора", hosts: ["client", "wc"] },
    ],
    relations: [{ from: "client", to: "b24", description: "Працює в 1С" }, { from: "client", to: "wc", description: "COM" }],
  };

  it("deployment view folds the halls and opens them on request", () => {
    const shut = buildView(HALLS, "deployment");
    const zone = shut.elements.find((item) => item.id === "halls")!;
    expect(zone.kind).toBe("node");
    expect(zone.description).toContain("2 груп");
    expect(zone.description).toContain("ПК оператора ×2");
    expect(shut.elements.some((item) => item.id.startsWith("client"))).toBe(false);
    expect(shut.relations).toContainEqual(expect.objectContaining({ from: "halls", to: "b24" }));
    expect(shut.relations.some((item) => item.from === "halls" && item.to === "halls")).toBe(false);

    const halls = buildView(HALLS, "deployment", undefined, "", new Set(["halls"]));  // the zone opened, the halls still folded
    expect(halls.groups.some((item) => item.id === "node:halls")).toBe(true);
    expect(halls.elements.filter((item) => item.kind === "node").map((item) => item.id)).toEqual(["h1", "h2"]);
    expect(halls.relations.filter((item) => item.to === "b24").map((item) => item.from).sort()).toEqual(["h1", "h2"]);

    const open = buildView(HALLS, "deployment", undefined, "", new Set(["halls", "h1", "h2"]));
    const ids = open.elements.map((item) => item.id);
    expect(ids).toEqual(expect.arrayContaining(["client@pc1", "client@pc2", "client@pc3", "wc@pc2", "wc@pc3", "pos1"]));
    expect(open.elements.find((item) => item.id === "pos1")).toMatchObject({ kind: "infra", parent: "node:h1", type: "Infrastructure Node: POS" });
    expect(open.elements.find((item) => item.id === "client@pc1")?.parent).toBe("node:pc1");
    const toWebcheck = open.relations.filter((item) => item.to.startsWith("wc@")).map((item) => `${item.from}>${item.to}`).sort();
    expect(toWebcheck).toEqual(["client@pc2>wc@pc2", "client@pc3>wc@pc3"]);  // instances of one PC, not every pair
    expect(open.relations.filter((item) => item.to === "b24")).toHaveLength(3);
    expect(layout(open).boxes.has("pos1")).toBe(true);
  });

  it("a node marked context is a nested block of the System Context and opens as its own Deployment view", () => {
    const model = { ...HALLS, people: [...((HALLS as any).people || []), { id: "op", name: "Оператор" }],
      nodes: HALLS.nodes.map((node: any) => node.id === "halls" ? { ...node, context: true } : node.id === "pc1" ? { ...node, users: ["op"] } : node) };
    const context = buildView(model, "context");
    const block = context.elements.find((item) => item.id === "halls")!;
    expect(block).toMatchObject({ kind: "place", node: "halls" });
    expect(block.description).toContain("2 груп");
    expect(context.relations).toContainEqual(expect.objectContaining({ from: "op", to: "halls" }));
    expect(context.relations.some((item) => item.from === "halls" && item.to !== "halls")).toBe(true);
    expect(layout(context).boxes.has("halls")).toBe(true);

    const inside = buildView(model, "deployment", undefined, "", new Set(), "halls");
    expect(inside.groups.some((item) => item.id === "node:halls")).toBe(true);  // the block itself is open
    expect(inside.elements.filter((item) => item.kind === "node").map((item) => item.id)).toEqual(["h1", "h2"]);
    const outside = (model.nodes as any[]).filter((node) => !node.parent && node.id !== "halls").map((node) => node.id);
    expect([...inside.groups.map((item) => item.id), ...inside.elements.map((item) => item.id)].some((id) => outside.includes(id.replace("node:", "")))).toBe(false);
  });

  it("marks the nodes with remote access for the buttons «керування» / «перегляд»", () => {
    const model = { ...HALLS, nodes: HALLS.nodes.map((node: any) => node.id === "pc1" ? { ...node, access: [{ type: "vnc", port: 5900 }] }
      : node.id === "pos1" ? { ...node, access: [{ type: "web" }] } : node) };
    const open = buildView(model, "deployment", undefined, "", new Set(["halls", "h1", "h2"]));
    expect(open.groups.find((item) => item.id === "node:pc1")?.remote).toBe(true);
    expect(open.groups.find((item) => item.id === "node:pc2")?.remote).toBe(false);
    expect(open.elements.find((item) => item.id === "pos1")?.remote).toBe(false);
  });

  it("an imported workstation starts folded (its containers in the summary) and shows its structure on request", () => {
    const model = { ...HALLS, nodes: HALLS.nodes.map((node: any) => node.id === "pc2" ? { ...node, source: "lanstate", access: [{ type: "vnc" }] } : node) };
    const halls = buildView(model, "deployment", undefined, "", new Set(["halls", "h1"]));
    const cash = halls.elements.find((item) => item.id === "pc2")!;
    expect(cash).toMatchObject({ kind: "node", remote: true, parent: "node:h1" });
    expect(cash.description).toContain("Клієнт 1С");
    expect(cash.description).toContain("ВебЧек");
    expect(halls.elements.some((item) => item.id.endsWith("@pc2"))).toBe(false);
    expect(halls.groups.find((item) => item.id === "node:pc1")?.foldable).toBe(true);  // not imported: open, can be folded
    expect(halls.relations).toContainEqual(expect.objectContaining({ from: "pc2", to: "b24" }));

    const open = buildView(model, "deployment", undefined, "", new Set(["halls", "h1", "pc2"]));
    expect(open.groups.find((item) => item.id === "node:pc2")).toMatchObject({ foldable: true, remote: true });
    expect(open.elements.map((item) => item.id)).toEqual(expect.arrayContaining(["client@pc2", "wc@pc2"]));
  });

  it("wraps text", () => {
    expect(wrap("один два три чотири пять", 9, 2)).toEqual(["один два", "три…"]);
  });
});

// 1.78.0: edit mode of the diagram - blocks moved by hand, elements added and removed in the draft
describe("hand-made positions", () => {
  it("moves a block, grows its deployment node, straightens its relations and leaves the rest", () => {
    const view = buildView(MODEL, "deployment", "ski");
    const base = layout(view);
    expect(applyPositions(base, {})).toBe(base);
    expect(applyPositions(base, { ghost: [5, 5] })).toBe(base);
    const inside = view.elements.find((item) => item.parent === "node:docker")!;
    const group = base.boxes.get("node:docker")!;
    const moved = applyPositions(base, { [inside.id]: [group.x + group.width + 400, group.y + 300] });
    const box = moved.boxes.get(inside.id)!;
    const grown = moved.boxes.get("node:docker")!;
    expect(box.x).toBeGreaterThan(group.x + group.width);
    expect(grown.x + grown.width).toBeGreaterThanOrEqual(box.x + box.width + 20);          // the node holds its content
    expect(moved.boxes.get("node:host")!.width).toBeGreaterThanOrEqual(grown.width);       // and so does the node above
    expect(moved.width).toBeGreaterThan(base.width);
    expect(base.boxes.get(inside.id)!.x).not.toBe(box.x);                                   // the automatic layout is untouched
    const context = buildView(MODEL, "context", "ski");
    const plain = layout(context);
    const shifted = applyPositions(plain, { client: [900, 700] });
    const edge = shifted.edges.find((item) => item.relation.from === "client")!;
    expect(edge.points).toHaveLength(3);
    const client = shifted.boxes.get("client")!;
    expect(edge.points[0].x).toBeGreaterThanOrEqual(client.x - 0.5);
    expect(edge.points[0].x).toBeLessThanOrEqual(client.x + client.width + 0.5);
  });

  it("adds and removes elements with their relations and positions", () => {
    const added = addElement(MODEL, "systems", { name: "Нова система" });
    expect(added.id).toMatch(/^system\d+$/);
    expect(added.model.systems.at(-1)).toMatchObject({ id: added.id, name: "Нова система" });
    const model = { ...added.model, relations: [...(MODEL as any).relations, { from: "client", to: added.id }], layout: { "context::TB": { [added.id]: [1, 2], client: [3, 4] } } };
    const removed = removeElement(model, "systems", added.id);
    expect(removed.systems.some((item: any) => item.id === added.id)).toBe(false);
    expect(removed.relations.some((item: any) => item.to === added.id)).toBe(false);
    expect(removed.layout["context::TB"]).toEqual({ client: [3, 4] });
    const withoutSki = removeElement(MODEL, "systems", "ski");
    expect(withoutSki.containers.some((item: any) => item.system === "ski")).toBe(false);   // a system goes with its containers
    const withoutHost = removeElement(MODEL, "nodes", "host");
    expect(withoutHost.nodes.find((item: any) => item.id === "docker").parent).toBeUndefined();
  });
});

// 1.81.0: blocks sized by hand, the frame of a deployment node
describe("sizes set by hand", () => {
  it("resizes a block and keeps a frame of a node at least as large as set", () => {
    const view = buildView(MODEL, "deployment", "ski");
    const base = layout(view);
    const inside = view.elements.find((item) => item.parent === "node:docker")!;
    const box = base.boxes.get(inside.id)!;
    const sized = applyPositions(base, { [inside.id]: [box.x, box.y, 400, 260] });
    expect(sized.boxes.get(inside.id)).toMatchObject({ width: 400, height: 260 });
    const node = sized.boxes.get("node:docker")!;
    expect(node.x + node.width).toBeGreaterThanOrEqual(box.x + 400 + 20);
    expect(applyPositions(base, { [inside.id]: [box.x, box.y, 10, 10] }).boxes.get(inside.id)).toMatchObject({ width: 80, height: 50 });   // never smaller than a block
    const frame = base.boxes.get("node:docker")!;
    const framed = applyPositions(base, { "node:docker": [frame.x, frame.y, frame.width + 300, frame.height + 200] });
    expect(framed.boxes.get("node:docker")!.width).toBeGreaterThanOrEqual(frame.width + 300);
    expect(framed.boxes.get("node:docker")!.height).toBeGreaterThanOrEqual(frame.height + 200);
    expect(framed.boxes.get("node:host")!.width).toBeGreaterThanOrEqual(frame.width + 300);       // the node above grows too
    const tiny = applyPositions(base, { "node:docker": [frame.x, frame.y, 90, 60] });
    const outer = tiny.boxes.get("node:docker")!, child = tiny.boxes.get(inside.id)!;                  // the content still fits
    expect(child.x).toBeGreaterThanOrEqual(outer.x);
    expect(child.x + child.width).toBeLessThanOrEqual(outer.x + outer.width);
    expect(child.y + child.height).toBeLessThanOrEqual(outer.y + outer.height);
  });
});

// 1.83.0: an empty deployment node moves as its frame (its placeholder does not stretch it back)
describe("an empty node", () => {
  it("is drawn where its frame was put", () => {
    const view = buildView(MODEL, "deployment", "ski");
    expect(view.groups.some((group) => group.id === "node:empty")).toBe(true);
    const base = layout(view);
    const box = base.boxes.get("node:empty")!;
    const moved = applyPositions(base, { "node:empty": [box.x + 500, box.y + 300, box.width, box.height] });
    const after = moved.boxes.get("node:empty")!;
    expect(after.width).toBe(box.width);
    expect(after.height).toBe(box.height);
  });
});

// 1.90.0: every block with documents shows them: people, systems, containers, folded and open nodes, the system boundary
describe("documentation of blocks", () => {
  it("counts the documents of every kind of block", () => {
    const docs = [{ title: "Інструкція", target: "Architecture/x/a.pdf" }, { title: "", target: " " }];
    const model = { ...MODEL, people: MODEL.people.map((item: any) => (item.id === "client" ? { ...item, docs } : item)),
      systems: MODEL.systems.map((item: any) => (item.id === "ski" ? { ...item, docs } : item)),
      nodes: MODEL.nodes.map((item: any) => (item.id === "host" || item.id === "empty" ? { ...item, docs } : item)) };
    const context = buildView(model, "context", "ski");
    expect(context.elements.find((item) => item.id === "client")!.docs).toBe(1);   // the empty target is not a document
    expect(context.elements.find((item) => item.id === "ski")!.docs).toBe(1);
    expect(buildView(model, "container", "ski").groups.find((group) => group.id === "boundary:ski")!.docs).toBe(1);
    const deployment = buildView(model, "deployment", "ski");
    expect(deployment.groups.find((group) => group.id === "node:host")!.docs).toBe(1);
    expect(deployment.groups.find((group) => group.id === "node:empty")!.docs).toBe(1);
  });
});

// 1.91.0: the host of an integration on its block
describe("host of an integration", () => {
  it("is the first address among the parameters", () => {
    expect(hostOf({ params: { provider: "GMS", gateway_url: "https://api.hyber.im", other: "https://x.ua" } })).toBe("api.hyber.im");
    expect(hostOf({ params: { server: "http://turbosms.in.ua:80/api" } })).toBe("turbosms.in.ua");
    expect(hostOf({ params: { provider: "GMS", sender: "Bukovel" } })).toBeUndefined();
    expect(hostOf({})).toBeUndefined();
    const model = { ...MODEL, systems: MODEL.systems.map((item: any) => (item.id === "crm" ? { ...item, params: { server: "https://event-store.bukovel.dev" } } : item)) };
    expect(buildView(model, "context", "ski").elements.find((item) => item.id === "crm")!.host).toBe("event-store.bukovel.dev");
  });
});
