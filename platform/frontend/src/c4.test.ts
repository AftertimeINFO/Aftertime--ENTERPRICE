import { describe, expect, it } from "vitest";
import { buildView, focusSystem, layout, wrap } from "./c4";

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

  it("wraps text", () => {
    expect(wrap("один два три чотири пять", 9, 2)).toEqual(["один два", "три…"]);
  });
});
