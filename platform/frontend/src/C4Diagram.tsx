import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { centreOn, fit, fitWidth, keepVisible, visibleArea, zoomAt, type Size, type View as Viewport } from "./diagramViewport";
import { applyPositions, layout, MIN_BLOCK, SIZE, wrap, type Box, type C4Element, type C4Group, type C4Kind, type C4Relation, type C4View, type Positions } from "./c4";

/** Colours of the C4 notation (c4model.com, C4-PlantUML): people dark blue, systems blue, containers light blue, external grey. */
const FILL = {
  person: "#08427b", personExternal: "#686868",
  system: "#1168bd", systemExternal: "#999999",
  container: "#438dd5", containerExternal: "#b3b3b3",
  // 1.54.0: a folded deployment node (a zone or a hall: one box) and an infrastructure node (equipment, dashed border)
  node: "#3b4a45", infra: "#5c6b66",
  // 1.57.0: a nested block of the System Context (stacked sheets: there is a diagram inside)
  place: "#2f6f5e",
};

type Props = { view: C4View; selected?: string | null; onSelect?: (id: string, kind: string, additive?: boolean) => void; aside?: ReactNode;
  /** 1.57.0: double click (or Enter) on a nested block opens it */ onOpen?: (id: string, kind: string) => void;
  /** 1.58.0: buttons on a node with remote access; `control` false - view only; `canControl` - show «керування» */
  onRemote?: (node: string, control: boolean) => void; canControl?: boolean;
  /** 1.59.0: «⊞ структура» on a folded node, «⊟ згорнути» on an open one */ onToggle?: (node: string) => void;
  /** 1.73.0: controls of the page (level, system, import) in the one toolbar of the diagram - no second row */ tools?: ReactNode;
  /** 1.88.0: «📄 Документація» on a block with documents - opens them */ onDocs?: (id: string) => void;
  /** 1.100.0: «{ } API» on a block with APIs (Swagger) - opens them */ onApis?: (id: string) => void;
  /** 1.78.0: the edit mode on the diagram itself (move blocks, add blocks, draw relations) */ edit?: DiagramEdit };

/** 1.78.0: what the page lets the diagram change; every change goes to the draft of the contour («Зберегти» keeps it). */
export type DiagramEdit = {
  on: boolean; onToggle: (on: boolean) => void;
  /** hand-made positions by key (`keyBase:TB|LR`); the diagram adds the direction itself */ layouts?: Record<string, Positions>; keyBase: string;
  /** blocks moved (null - this view back to the automatic layout) */ onMove: (key: string, moved: Positions | null) => void;
  onConnect: (from: string, to: string) => void;
  /** «＋ …» buttons of this level; `at` - the top-left corner in the middle of what the person sees */
  creatable: { kind: string; label: string; shape: C4Kind }[]; onCreate: (kind: string, key: string, at: [number, number]) => void;
  onPickRelation?: (relation: C4Relation) => void;
  /** 1.81.0: blocks dropped onto another block go into it (view ids: `node:<id>` for a deployment node, `container@node`, ...) */
  onReparent?: (ids: string[], target: string) => void;
  /** 1.83.0: whether these blocks may go into that block (the diagram outlines every such block while dragging) */
  canDrop?: (ids: string[], target: string) => boolean;
  /** 1.81.0: the Delete key in edit mode */ onDelete?: () => void;
};

function fillOf(element: C4Element): string {
  if (element.kind === "person") return element.external ? FILL.personExternal : FILL.person;
  if (element.kind === "system") return element.external ? FILL.systemExternal : FILL.system;
  if (element.kind === "node") return FILL.node;
  if (element.kind === "infra") return FILL.infra;
  if (element.kind === "place") return FILL.place;
  return element.external ? FILL.containerExternal : FILL.container;
}

function ElementShape({ element, box, selected, target, candidate, onSelect, onOpen, onRemote, canControl, onToggle, onDocs, onApis }: { element: C4Element; box: Box; selected: boolean; target?: boolean; candidate?: boolean; onSelect?: Props["onSelect"]; onOpen?: Props["onOpen"];
  onRemote?: Props["onRemote"]; canControl?: boolean; onToggle?: Props["onToggle"]; onDocs?: Props["onDocs"]; onApis?: Props["onApis"] }) {
  const place = element.kind === "place";
  const fill = fillOf(element);
  const text = element.external && element.kind === "container" ? "#0b1a14" : "#ffffff";
  const head = element.kind === "person" ? 34 : 0;
  const top = box.y + head;
  // 1.81.0: a block sized by hand wraps its text to its width
  const name = wrap(element.name, Math.max(10, Math.floor(box.width / 9.2)), 2);
  const description = wrap(element.description, Math.max(12, Math.floor(box.width / 7)), Math.max(1, Math.min(element.kind === "person" ? 2 : 4, Math.floor((box.height - head - 70) / 14) + 1)));
  const cx = box.x + box.width / 2;
  // 1.72.0: a double click on a folded deployment node opens its structure (the same as «⊞»)
  const unfold = element.kind === "node" && onToggle && element.node ? () => onToggle(element.node!) : null;
  return <g className={`c4-element ${selected ? "selected" : ""}`} role="button" tabIndex={0} aria-label={`${element.type}: ${element.name}`} data-c4-id={element.id}
    onClick={(event) => onSelect?.(element.id, element.kind, event.shiftKey || event.ctrlKey || event.metaKey)} onDoubleClick={() => (unfold ? unfold() : onOpen?.(element.id, element.kind))}
    onKeyDown={(event) => { if (event.key === "Enter") (place && onOpen ? onOpen : onSelect)?.(element.id, element.kind); }}>
    <title>{`${element.name}\n[${element.type}]\n${element.description}${place ? "\nПодвійний клік - відкрити блок" : unfold ? "\nПодвійний клік - розгорнути" : ""}`}</title>
    {place && <>
      <rect x={box.x + 12} y={box.y - 12} width={box.width} height={box.height} rx={8} fill={fill} opacity={0.35} stroke="#9fd8c6" strokeWidth={1} />
      <rect x={box.x + 6} y={box.y - 6} width={box.width} height={box.height} rx={8} fill={fill} opacity={0.6} stroke="#9fd8c6" strokeWidth={1} />
    </>}
    {element.kind === "person" && <circle cx={cx} cy={box.y + head / 2 + 4} r={head / 2 + 4} fill={fill} stroke="#ffffff33" />}
    <rect x={box.x} y={top} width={box.width} height={box.height - head} rx={element.kind === "person" ? 28 : element.kind === "node" ? 10 : 6} fill={fill}
      stroke={target ? "#6fcf97" : selected ? "#f0c27a" : element.kind === "node" ? "#9aa9a3" : "#ffffff33"} strokeWidth={target ? 4 : selected ? 3 : element.kind === "node" ? 1.5 : 1}
      strokeDasharray={element.kind === "infra" && !selected && !target ? "5 3" : undefined} />
    {candidate && !target && <rect x={box.x - 5} y={top - 5} width={box.width + 10} height={box.height - head + 10} rx={10} fill="none" stroke="#6fcf97" strokeWidth={2} strokeDasharray="6 4" pointerEvents="none" />}
    {element.remote && onRemote && element.node && <RemoteButtons node={element.node} right={box.x + box.width - 4} top={box.y + box.height - 26} onRemote={onRemote} canControl={!!canControl} />}
    {element.kind === "node" && onToggle && element.node && <Pill x={box.x + 6} y={box.y + box.height - 26} label={element.remote && onRemote ? "⊞" : "⊞ структура"}
      hint={`Показати внутрішню структуру «${element.name.replace(/ ⊞$/, "")}»`} onClick={() => onToggle(element.node!)} />}
    {/* 1.88.0: the documentation of the block (instruction, notes, files) - a window over the diagram */}
    {element.docs && onDocs ? (element.kind === "node" || element.kind === "infra"
      ? <Pill x={box.x + box.width - 34} y={box.y + 6} label="📄" hint={`Документація «${element.name.replace(/ ⊞$/, "")}»: відкрити`} onClick={() => onDocs(element.id)} />
      : <Pill x={box.x + 6} y={box.y + box.height - 26} label={`📄 Документація${element.docs > 1 ? ` (${element.docs})` : ""}`}
        hint={`Документація «${element.name}»: відкрити`} onClick={() => onDocs(element.id)} />) : null}
    {/* 1.100.0: the APIs of the block (Swagger): documented methods, calls with the key of the secret store */}
    {element.apis && onApis ? (element.kind === "node" || element.kind === "infra"
      ? <Pill x={box.x + box.width - (element.docs && onDocs ? 92 : 58)} y={box.y + 6} label="{ } API" hint={`API «${element.name.replace(/ ⊞$/, "")}» (Swagger): відкрити`} onClick={() => onApis(element.id)} />
      : <Pill x={box.x + 6 + (element.docs && onDocs ? (`📄 Документація${element.docs > 1 ? ` (${element.docs})` : ""}`).length * 6.4 + 20 : 0)} y={box.y + box.height - 26}
        label={`{ } API${element.apis > 1 ? ` (${element.apis})` : ""}`} hint={`API «${element.name}» (Swagger): методи, виклик з ключем зі сховища секретів`} onClick={() => onApis(element.id)} />) : null}
    {place && <text x={box.x + box.width - 10} y={box.y + box.height - 10} textAnchor="end" fill="#d8f3ea" fontSize={11} fontWeight={600}>вкладений блок · відкрити ⤢</text>}
    {name.map((line, index) => <text key={`n${index}`} x={cx} y={top + 24 + index * 17} textAnchor="middle" fill={text} fontWeight={700} fontSize={14}>{line}</text>)}
    <text x={cx} y={top + 26 + name.length * 17} textAnchor="middle" fill={text} fontSize={11} opacity={0.85}>[{wrap(element.type, 40, 1)[0]}]</text>
    {/* 1.91.0: the host the integration talks to (the first address among the parameters of the block) */}
    {element.host && <text x={cx} y={top + 42 + name.length * 17} textAnchor="middle" fill={text} fontSize={11} fontWeight={600}>
      <title>{`Хост інтеграції: ${element.host}`}</title>🌐 {wrap(element.host, Math.max(12, Math.floor(box.width / 7)), 1)[0]}</text>}
    {description.map((line, index) => <text key={`d${index}`} x={cx} y={top + (element.host ? 62 : 50) + name.length * 17 + index * 14} textAnchor="middle" fill={text} fontSize={11}>{line}</text>)}
  </g>;
}

/** 1.58.0: «🖱 керування» / «👁 перегляд» in the top right corner of a node with remote access. */
function RemoteButtons({ node, right, top, onRemote, canControl }: { node: string; right: number; top: number; onRemote: NonNullable<Props["onRemote"]>; canControl: boolean }) {
  const buttons: [string, string, boolean][] = [...(canControl ? [["🖱 керування", "Віддалене керування: клавіатура й миша", true] as [string, string, boolean]] : []),
    ["👁 перегляд", "Лише перегляд екрана", false]];
  let x = right;
  return <g className="c4-remote">
    {buttons.map(([label, hint, control]) => {
      const width = label.length * 6.4 + 14;
      x -= width + 6;
      const left = x;
      return <g key={label} role="button" tabIndex={0} aria-label={`${hint}: ${node}`} style={{ cursor: "pointer" }}
        onClick={(event) => { event.stopPropagation(); onRemote(node, control); }}
        onKeyDown={(event) => { if (event.key === "Enter") { event.stopPropagation(); onRemote(node, control); } }}>
        <title>{hint}</title>
        <rect x={left} y={top} width={width} height={20} rx={10} fill={control ? "#c9842b" : "#2f6f5e"} stroke="#ffffff55" />
        <text x={left + width / 2} y={top + 14} textAnchor="middle" fill="#ffffff" fontSize={11} fontWeight={600}>{label}</text>
      </g>;
    })}
  </g>;
}

/** 1.59.0: a small pill button on a node (fold / show the structure). */
function Pill({ x, y, label, hint, onClick }: { x: number; y: number; label: string; hint: string; onClick: () => void }) {
  const width = label.length * 6.4 + 14;
  return <g className="c4-remote" role="button" tabIndex={0} aria-label={hint} style={{ cursor: "pointer" }}
    onClick={(event) => { event.stopPropagation(); onClick(); }} onKeyDown={(event) => { if (event.key === "Enter") { event.stopPropagation(); onClick(); } }}>
    <title>{hint}</title>
    <rect x={x} y={y} width={width} height={20} rx={10} fill="#3b4a45" stroke="#9aa9a3" />
    <text x={x + width / 2} y={y + 14} textAnchor="middle" fill="#ffffff" fontSize={11} fontWeight={600}>{label}</text>
  </g>;
}

function GroupShape({ group, box, selected, target, candidate, onSelect, onRemote, canControl, onToggle, onDocs }: { group: C4Group; box: Box; selected: boolean; target?: boolean; candidate?: boolean; onSelect?: Props["onSelect"];
  onRemote?: Props["onRemote"]; canControl?: boolean; onToggle?: Props["onToggle"]; onDocs?: Props["onDocs"] }) {
  const node = group.kind === "node";
  // 1.72.0: a double click on an open deployment node folds it (the same as «⊟ згорнути»), not the zoom of the window
  const fold = group.foldable && onToggle ? () => onToggle(group.id.replace(/^node:/, "")) : null;
  return <g className="c4-group" data-c4-group={group.id} onClick={(event) => { event.stopPropagation(); onSelect?.(group.id.replace(/^(node|boundary):/, ""), node ? "node" : "system", event.shiftKey || event.ctrlKey || event.metaKey); }}
    onDoubleClick={fold ? (event) => { event.stopPropagation(); fold(); } : undefined}>
    {fold && <title>{`${group.name}\nПодвійний клік - згорнути`}</title>}
    <rect x={box.x} y={box.y} width={box.width} height={box.height} rx={node ? 8 : 2} fill={target ? "#6fcf9718" : node ? "#ffffff08" : "none"}
      stroke={target || candidate ? "#6fcf97" : selected ? "#f0c27a" : node ? "#9aa9a3" : "#c4d3cd"} strokeDasharray={target ? undefined : candidate ? "8 5" : node ? undefined : "8 5"} strokeWidth={target ? 3.5 : candidate ? 2 : selected ? 2.5 : 1.3} />
    <text x={box.x + 10} y={box.y + 18} fill="#e6efea" fontWeight={700} fontSize={13}>{group.name}</text>
    <text x={box.x + 10} y={box.y + 33} fill="#b7c6c0" fontSize={11}>[{group.type}]{group.lines.length ? `  ${group.lines.join(" · ")}` : ""}</text>
    {group.remote && onRemote && <RemoteButtons node={group.id.replace(/^node:/, "")} right={box.x + box.width - 4} top={box.y + 5} onRemote={onRemote} canControl={!!canControl} />}
    {/* 1.90.0: the documentation of an open deployment node (a hall, a zone) */}
    {group.docs && onDocs ? <Pill x={box.x + 6} y={box.y + box.height - 26} label={`📄 Документація${group.docs > 1 ? ` (${group.docs})` : ""}`}
      hint={`Документація «${group.name}»: відкрити`} onClick={() => onDocs(group.id)} /> : null}
    {group.foldable && onToggle && <Pill x={box.x + box.width - 96} y={box.y + box.height - 26} label="⊟ згорнути" hint={`Згорнути «${group.name}»: без внутрішньої структури`}
      onClick={() => onToggle(group.id.replace(/^node:/, ""))} />}
  </g>;
}

/** One C4 diagram of a contour: pan and zoom like a diagram editor, minimap, full screen, legend, SVG for the documentation. */
export function C4Diagram({ view, selected, onSelect, aside, onOpen, onRemote, canControl, onToggle, tools, edit, onDocs, onApis }: Props) {
  const [direction, setDirection] = useState<"TB" | "LR">("TB");
  const [viewport, setViewport] = useState<Viewport>({ scale: 1, x: 0, y: 0 });
  const [windowSize, setWindowSize] = useState<Size>({ width: 800, height: 500 });
  const [dragging, setDragging] = useState(false);
  const [full, setFull] = useState(false);
  const [minimap, setMinimap] = useState(true);
  const frameRef = useRef<HTMLDivElement>(null);
  const windowRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef<SVGGElement>(null);
  const drag = useRef<{ x: number; y: number; view: Viewport; moved: boolean; pointer: number } | null>(null);
  // 1.78.0: edit mode - blocks dragged by hand (live while dragging, then to the draft), relations by two clicks
  const editOn = !!edit?.on;
  const key = edit ? `${edit.keyBase}:${direction}` : "";
  const [live, setLive] = useState<Positions | null>(null);
  const liveRef = useRef<Positions | null>(null);
  const [connecting, setConnecting] = useState(false);
  const [connectFrom, setConnectFrom] = useState<string | null>(null);
  const blockDrag = useRef<{ ids: string[]; origin: Positions; subjects: string[]; exclude: Set<string>; x: number; y: number; moved: boolean; pointer: number } | null>(null);
  // 1.81.0: several blocks (Shift/Ctrl + click), the deployment node a dragged block would go into, resize by handles
  const [multi, setMulti] = useState<Set<string>>(new Set());
  const [dropTarget, setDropTarget] = useState<string | null>(null);
  const [candidates, setCandidates] = useState<Set<string>>(new Set());   // 1.83.0: every block the dragged ones may go into
  const dropRef = useRef<string | null>(null);
  const resizeDrag = useRef<{ id: string; dir: string; origin: Box; size: boolean; x: number; y: number; moved: boolean; pointer: number } | null>(null);
  // 1.81.0: the panel of properties folds to a tab at the edge (remembered in this browser)
  const [asideOpen, setAsideOpenState] = useState(() => { try { return localStorage.getItem("aftertime.c4.aside") !== "0"; } catch { return true; } });
  const setAsideOpen = (open: boolean) => { setAsideOpenState(open); try { localStorage.setItem("aftertime.c4.aside", open ? "1" : "0"); } catch { /* private mode */ } };
  useEffect(() => { if (!editOn) { setConnecting(false); setConnectFrom(null); setMulti(new Set()); } }, [editOn]);
  const base = useMemo(() => layout(view, direction), [view, direction]);
  const saved = edit?.layouts?.[key];
  const placed = useMemo(() => applyPositions(base, live ? { ...(saved || {}), ...live } : saved), [base, saved, live]);
  const headerHeight = 40;
  const legendHeight = 46;
  const kinds = useMemo(() => new Map(view.elements.map((item) => [item.id, item.kind])), [view]);
  const parents = useMemo(() => new Map<string, string | undefined>([...view.elements.map((item) => [item.id, item.parent] as const), ...view.groups.map((item) => [item.id, item.parent] as const)]), [view]);
  const within = (id: string, group: string) => { for (let parent = parents.get(id); parent; parent = parents.get(parent)) if (parent === group) return true; return false; };
  // the view id of what the page calls selected: the element itself or its deployment node (`node:<id>`)
  const viewId = (id: string | null | undefined): string | null => (!id ? null : kinds.has(id) ? id : view.groups.some((group) => group.id === `node:${id}`) ? `node:${id}` : null);
  const selectedView = viewId(selected);
  const width = Math.max(placed.width, 760);
  const height = placed.height + headerHeight + legendHeight;
  const content = useMemo(() => ({ width, height }), [width, height]);

  const set = useCallback((next: Viewport) => setViewport(keepVisible(next, content, windowSize)), [content, windowSize]);
  // the size of the window follows the page (and full screen)
  useLayoutEffect(() => {
    const box = windowRef.current;
    if (!box) return;
    const measure = () => setWindowSize({ width: box.clientWidth, height: box.clientHeight });
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(box);
    return () => observer.disconnect();
  }, []);
  // 1.73.0: the window reaches the bottom of the screen and no further - the page needs no scroll bar. Measured from where
  // the window really starts (the toolbars above may wrap, a bar of unsaved changes may appear); full screen keeps its CSS.
  useLayoutEffect(() => {
    const box = windowRef.current;
    if (!box) return;
    const fitHeight = () => {
      if (document.fullscreenElement) { box.style.height = ""; return; }
      const top = box.getBoundingClientRect().top;
      box.style.height = `${Math.max(320, Math.floor(window.innerHeight - top - 12))}px`;
    };
    fitHeight();
    const page = box.closest(".ux") || document.body;
    const observer = new ResizeObserver(fitHeight);
    observer.observe(page);
    if (page.parentElement) observer.observe(page.parentElement);      // the section of the page follows the screen height
    if (box.parentElement?.previousElementSibling) observer.observe(box.parentElement.previousElementSibling);
    window.addEventListener("resize", fitHeight);
    return () => { observer.disconnect(); window.removeEventListener("resize", fitHeight); };
  }, [full]);
  // a new view (level, system, contour, direction) opens whole
  useLayoutEffect(() => {
    const box = windowRef.current;
    setViewport(fit(content, box ? { width: box.clientWidth, height: box.clientHeight } : windowSize));
  }, [view.level, view.title, direction, base.width, base.height]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const onChange = () => setFull(document.fullscreenElement === frameRef.current);
    document.addEventListener("fullscreenchange", onChange);
    return () => document.removeEventListener("fullscreenchange", onChange);
  }, []);
  useEffect(() => { if (windowRef.current) setViewport((current) => keepVisible(current, content, windowSize)); }, [windowSize, content]);
  // the wheel moves the canvas; Ctrl/⌘ + wheel (and a pinch on a touchpad) zooms at the pointer
  useEffect(() => {
    const box = windowRef.current;
    if (!box) return;
    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      const rect = box.getBoundingClientRect();
      setViewport((current) => {
        if (event.ctrlKey || event.metaKey) {
          const factor = Math.exp(-event.deltaY * (event.deltaMode === 1 ? 0.05 : 0.0015));
          return keepVisible(zoomAt(current, factor, { x: event.clientX - rect.left, y: event.clientY - rect.top }), content, { width: rect.width, height: rect.height });
        }
        const dx = event.shiftKey && !event.deltaX ? event.deltaY : event.deltaX;
        const dy = event.shiftKey && !event.deltaX ? 0 : event.deltaY;
        return keepVisible({ ...current, x: current.x - dx, y: current.y - dy }, content, { width: rect.width, height: rect.height });
      });
    };
    box.addEventListener("wheel", onWheel, { passive: false });
    return () => box.removeEventListener("wheel", onWheel);
  }, [content]);

  const centre = () => ({ x: windowSize.width / 2, y: windowSize.height / 2 });
  const zoomBy = (factor: number) => set(zoomAt(viewport, factor, centre()));
  const onKey = (event: React.KeyboardEvent) => {
    const step = event.shiftKey ? 200 : 60;
    const actions: Record<string, () => void> = {
      "+": () => zoomBy(1.2), "=": () => zoomBy(1.2), "-": () => zoomBy(1 / 1.2), "0": () => set(fit(content, windowSize)),
      "1": () => set(zoomAt(viewport, 1 / viewport.scale, centre())), f: () => toggleFull(), F: () => toggleFull(),
      ArrowLeft: () => set({ ...viewport, x: viewport.x + step }), ArrowRight: () => set({ ...viewport, x: viewport.x - step }),
      ArrowUp: () => set({ ...viewport, y: viewport.y + step }), ArrowDown: () => set({ ...viewport, y: viewport.y - step }),
    };
    if (event.key === "Escape" && connecting) { setConnecting(false); setConnectFrom(null); return; }
    if (event.key === "Escape" && multi.size) { setMulti(new Set()); return; }
    if (editOn && (event.key === "Delete" || event.key === "Backspace") && edit?.onDelete && !(event.target as HTMLElement).closest("input, textarea, select")) { event.preventDefault(); edit.onDelete(); return; }
    if (actions[event.key] && !(event.target as HTMLElement).closest("input, textarea, select")) { event.preventDefault(); actions[event.key](); }
  };
  const toggleFull = () => {
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    else frameRef.current?.requestFullscreen().catch(() => {});
  };
  // drag the canvas anywhere; a press that did not move is a click (on an element - it opens its form)
  const onPointerDown = (event: React.PointerEvent) => {
    if (event.button !== 0 && event.button !== 1) return;
    if ((event.target as HTMLElement).closest(".c4-aside, .c4-minimap, .c4-remote, button, input, select, textarea")) return;
    // 1.81.0: a handle of the selected block resizes it (the opposite side stays)
    const handle = editOn && event.button === 0 ? (event.target as Element).closest("[data-handle]") : null;
    if (handle) {
      const id = handle.getAttribute("data-target")!;
      const box = placed.boxes.get(id);
      if (box) { resizeDrag.current = { id, dir: handle.getAttribute("data-handle")!, origin: { ...box }, size: true, x: event.clientX, y: event.clientY, moved: false, pointer: event.pointerId }; return; }
    }
    // 1.78.0: in edit mode a press on a block drags the block (a deployment node - with everything inside it);
    // 1.81.0: all the chosen blocks go together, and a block dropped onto a deployment node goes into it
    const target = editOn && !connecting && event.button === 0 ? (event.target as Element).closest("[data-c4-id], [data-c4-group]") : null;
    if (target && !target.getAttribute("data-c4-group")?.startsWith("boundary:")) {
      const pressed = target.getAttribute("data-c4-id") || target.getAttribute("data-c4-group")!;
      const subjects = multi.has(pressed) && multi.size > 1 ? [...multi] : [pressed];
      const groups = subjects.filter((id) => id.startsWith("node:"));
      const ids = new Set(subjects.filter((id) => kinds.has(id)));
      for (const group of groups) for (const item of view.elements) if (within(item.id, group)) ids.add(item.id);
      const frames = new Set(groups);
      for (const group of view.groups) if (groups.some((outer) => within(group.id, outer))) frames.add(group.id);
      const origin: Positions = {};
      for (const id of ids) { const box = placed.boxes.get(id); if (box) origin[id] = (saved?.[id]?.length === 4 ? [box.x, box.y, box.width, box.height] : [box.x, box.y]); }
      for (const id of frames) if (saved?.[id]?.length === 4) origin[id] = [...saved[id]];
      // 1.83.0: an empty deployment node (just created) moves as its frame
      for (const group of groups) if (!origin[group] && !view.elements.some((item) => within(item.id, group))) {
        const box = placed.boxes.get(group);
        if (box) origin[group] = [box.x, box.y, box.width, box.height];
      }
      if (Object.keys(origin).length) {
        const exclude = new Set([...subjects, ...ids, ...frames]);
        blockDrag.current = { ids: Object.keys(origin), origin, subjects, exclude, x: event.clientX, y: event.clientY, moved: false, pointer: event.pointerId };
        const all = [...view.groups.map((item) => item.id).filter((id) => id.startsWith("node:")), ...view.elements.map((item) => item.id)];
        setCandidates(new Set(edit?.canDrop ? all.filter((id) => !exclude.has(id) && !subjects.some((subject) => subject.startsWith("node:") && within(id, subject)) && edit.canDrop!(subjects, id)) : []));
        return;
      }
    }
    drag.current = { x: event.clientX, y: event.clientY, view: viewport, moved: false, pointer: event.pointerId };
  };
  const onPointerMove = (event: React.PointerEvent) => {
    const sizing = resizeDrag.current;
    if (sizing) {
      const dx = (event.clientX - sizing.x) / viewport.scale, dy = (event.clientY - sizing.y) / viewport.scale;
      if (!sizing.moved && Math.hypot(dx * viewport.scale, dy * viewport.scale) < 3) return;
      if (!sizing.moved) { sizing.moved = true; setDragging(true); windowRef.current?.setPointerCapture(sizing.pointer); }
      const box = sizing.origin;
      let left = box.x, top = box.y, right = box.x + box.width, bottom = box.y + box.height;
      if (sizing.dir.includes("w")) left = Math.min(left + dx, right - MIN_BLOCK.width);
      if (sizing.dir.includes("e")) right = Math.max(right + dx, left + MIN_BLOCK.width);
      if (sizing.dir.includes("n")) top = Math.min(top + dy, bottom - MIN_BLOCK.height);
      if (sizing.dir.includes("s")) bottom = Math.max(bottom + dy, top + MIN_BLOCK.height);
      const next: Positions = { [sizing.id]: [Math.max(0, Math.round(left)), Math.max(0, Math.round(top)), Math.round(right - Math.max(0, left)), Math.round(bottom - Math.max(0, top))] };
      liveRef.current = next;
      setLive(next);
      return;
    }
    const block = blockDrag.current;
    if (block) {
      const dx = (event.clientX - block.x) / viewport.scale, dy = (event.clientY - block.y) / viewport.scale;
      if (!block.moved && Math.hypot(dx * viewport.scale, dy * viewport.scale) < 4) return;
      if (!block.moved) { block.moved = true; setDragging(true); windowRef.current?.setPointerCapture(block.pointer); }
      const next: Positions = {};
      for (const id of block.ids) {
        const [x, y, ...size] = block.origin[id];
        next[id] = [Math.max(0, Math.round(x + dx)), Math.max(0, Math.round(y + dy)), ...size];
      }
      liveRef.current = next;
      setLive(next);
      // the deployment node under the pointer (not one being dragged, not inside a dragged one) - where the blocks would go
      let found: string | null = null;
      if (edit?.onReparent && candidates.size) {
        for (const item of document.elementsFromPoint(event.clientX, event.clientY)) {
          const hit = item.closest("[data-c4-id], [data-c4-group]");
          if (!hit) continue;
          const id = hit.getAttribute("data-c4-id") || hit.getAttribute("data-c4-group")!;
          if (block.exclude.has(id) || block.subjects.some((subject) => subject.startsWith("node:") && within(id, subject))) continue;
          if (block.subjects.every((subject) => parents.get(subject) === id)) break;   // still in its own node: nothing to do
          if (candidates.has(id)) { found = id; break; }
        }
      }
      if (found !== dropRef.current) { dropRef.current = found; setDropTarget(found); }
      return;
    }
    const start = drag.current;
    if (!start) return;
    const dx = event.clientX - start.x, dy = event.clientY - start.y;
    if (!start.moved && Math.hypot(dx, dy) < 4) return;
    if (!start.moved) { start.moved = true; setDragging(true); windowRef.current?.setPointerCapture(start.pointer); }
    set({ ...start.view, x: start.view.x + dx, y: start.view.y + dy });
  };
  const onPointerUp = () => {
    if (candidates.size && !blockDrag.current?.moved) setCandidates(new Set());   // a press without a drag
    const block = blockDrag.current;
    const sizing = resizeDrag.current;
    blockDrag.current = null;
    resizeDrag.current = null;
    if (block?.moved || sizing?.moved) {
      if (liveRef.current && edit) edit.onMove(key, liveRef.current);
      const into = dropRef.current;
      if (block && into && edit?.onReparent) edit.onReparent(block.subjects, into);
      dropRef.current = null;
      setDropTarget(null);
      setCandidates(new Set());
      liveRef.current = null;
      setLive(null);
      setDragging(false);
      const swallow = (event: MouseEvent) => { event.stopPropagation(); event.preventDefault(); };
      window.addEventListener("click", swallow, { capture: true, once: true });
      window.setTimeout(() => window.removeEventListener("click", swallow, { capture: true }), 0);
      return;
    }
    const start = drag.current;
    drag.current = null;
    if (start?.moved) {
      setDragging(false);
      // the click that ends a drag must not select the element under the pointer
      const swallow = (event: MouseEvent) => { event.stopPropagation(); event.preventDefault(); };
      window.addEventListener("click", swallow, { capture: true, once: true });
      window.setTimeout(() => window.removeEventListener("click", swallow, { capture: true }), 0);
    }
  };

  // 1.78.0: «⤳ Зв'язок»: the first click picks where the relation starts, the second - where it goes
  const pick = (id: string, kind: string, additive?: boolean) => {
    if (connecting && edit) {
      if (!connectFrom) setConnectFrom(id);
      else if (connectFrom !== id) { edit.onConnect(connectFrom, id); setConnectFrom(null); setConnecting(false); }
      return;
    }
    // 1.81.0: Shift/Ctrl + click adds a block to the chosen ones (they move and go into a node together)
    const own = viewId(id);
    if (editOn && additive && own) {
      setMulti((old) => {
        const next = new Set(old);
        if (!next.size && selectedView && selectedView !== own) next.add(selectedView);
        if (next.has(own)) next.delete(own); else next.add(own);
        return next;
      });
      return;
    }
    if (multi.size) setMulti(new Set());
    onSelect?.(id, kind);
  };
  // 1.81.0: eight handles on the one selected block (corners and sides), as in diagram editors
  const handles = (() => {
    if (!editOn || connecting || multi.size > 1 || !selectedView) return null;
    const box = placed.boxes.get(selectedView);
    if (!box) return null;
    const size = 9 / Math.max(viewport.scale, 0.35);
    const spots: [string, number, number][] = [["nw", box.x, box.y], ["n", box.x + box.width / 2, box.y], ["ne", box.x + box.width, box.y], ["e", box.x + box.width, box.y + box.height / 2],
      ["se", box.x + box.width, box.y + box.height], ["s", box.x + box.width / 2, box.y + box.height], ["sw", box.x, box.y + box.height], ["w", box.x, box.y + box.height / 2]];
    return <g className="c4-handles">
      <rect x={box.x} y={box.y} width={box.width} height={box.height} fill="none" stroke="#f0c27a" strokeDasharray="4 3" strokeWidth={1} pointerEvents="none" />
      {spots.map(([dir, x, y]) => <rect key={dir} data-handle={dir} data-target={selectedView} className={`c4-handle c4-handle-${dir}`}
        x={x - size / 2} y={y - size / 2} width={size} height={size} rx={2} fill="#f0c27a" stroke="#0b1714" strokeWidth={1}><title>Тягніть, щоб змінити розмір</title></rect>)}
    </g>;
  })();
  const create = (kind: string, shape: C4Kind) => {
    if (!edit) return;
    const size = SIZE[shape];
    const x = (windowSize.width / 2 - viewport.x) / viewport.scale - size.width / 2;
    const y = (windowSize.height / 2 - viewport.y) / viewport.scale - headerHeight - size.height / 2;
    edit.onCreate(kind, key, [Math.max(0, Math.round(x)), Math.max(0, Math.round(y))]);
  };

  const download = () => {
    const inner = contentRef.current;
    if (!inner) return;
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" font-family="Segoe UI, Arial, sans-serif">${inner.innerHTML}</svg>`;
    const text = `<?xml version="1.0" encoding="UTF-8"?>\n${svg}`;
    const link = document.createElement("a");
    link.href = URL.createObjectURL(new Blob([text], { type: "image/svg+xml" }));
    link.download = `${view.title.replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-|-$/g, "")}.svg`;
    link.click();
    URL.revokeObjectURL(link.href);
  };

  const legend = [
    ["Person", FILL.person], ["Software System", FILL.system], ["Container", FILL.container], ["External", FILL.systemExternal],
    ...(view.elements.some((item) => item.kind === "node") ? [["Вузол згорнуто", FILL.node]] : []),
    ...(view.elements.some((item) => item.kind === "infra") ? [["Infrastructure Node", FILL.infra]] : []),
    ...(view.elements.some((item) => item.kind === "place") ? [["Вкладений блок", FILL.place]] : []),
  ];
  const drawing = <>
    <defs>
      <marker id="c4-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="8" markerHeight="8" orient="auto-start-reverse">
        <path d="M0,0 L10,5 L0,10 z" fill="#c4d3cd" />
      </marker>
    </defs>
    <rect width={width} height={height} fill="#0b1714" />
    <text x={20} y={26} fill="#e6efea" fontSize={17} fontWeight={700}>{view.title}</text>
    <g transform={`translate(0 ${headerHeight})`}>
      {[...view.groups].sort((a, b) => depth(view, a) - depth(view, b)).map((group) => {
        const box = placed.boxes.get(group.id);
        return box ? <GroupShape key={group.id} group={group} box={box} selected={selected === group.id.replace(/^(node|boundary):/, "") || connectFrom === group.id.replace(/^(node|boundary):/, "") || multi.has(group.id)} target={dropTarget === group.id} candidate={dragging && candidates.has(group.id)} onSelect={pick} onRemote={onRemote} canControl={canControl} onToggle={onToggle} onDocs={onDocs} /> : null;
      })}
      {placed.edges.map(({ relation, points }, index) => {
        if (points.length < 2) return null;
        const path = points.map((point, position) => `${position ? "L" : "M"}${point.x.toFixed(1)},${point.y.toFixed(1)}`).join(" ");
        const middle = points[Math.floor(points.length / 2)];
        const label = wrap(relation.description, 28, 2);
        // 1.78.0: in edit mode a click on a relation opens its form (description, technology)
        const pickRelation = editOn && edit?.onPickRelation ? () => edit.onPickRelation!(relation) : undefined;
        return <g key={index} className={`c4-relation ${pickRelation ? "editable" : ""}`} onClick={pickRelation ? (event) => { event.stopPropagation(); pickRelation(); } : undefined}>
          {pickRelation && <path d={path} fill="none" stroke="transparent" strokeWidth={12}><title>Зв'язок: клік - редагувати</title></path>}
          <path d={path} fill="none" stroke="#c4d3cd" strokeWidth={1.4} strokeDasharray="6 4" markerEnd="url(#c4-arrow)" />
          {label.map((line, position) => <text key={position} x={middle.x} y={middle.y - 4 + position * 13} textAnchor="middle" fill="#e6efea" fontSize={11}
            paintOrder="stroke" stroke="#0b1714" strokeWidth={4}>{line}</text>)}
          {relation.technology && <text x={middle.x} y={middle.y - 4 + label.length * 13} textAnchor="middle" fill="#b7c6c0" fontSize={10}
            paintOrder="stroke" stroke="#0b1714" strokeWidth={4}>[{wrap(relation.technology, 34, 1)[0]}]</text>}
        </g>;
      })}
      {view.elements.map((element) => {
        const box = placed.boxes.get(element.id);
        return box ? <ElementShape key={element.id} element={element} box={box} selected={selected === element.id || connectFrom === element.id || multi.has(element.id)} target={dropTarget === element.id} candidate={dragging && candidates.has(element.id)} onSelect={pick} onOpen={onOpen} onRemote={onRemote} canControl={canControl} onToggle={onToggle} onDocs={onDocs} onApis={onApis} /> : null;
      })}
      {handles}
    </g>
    <g transform={`translate(20 ${height - legendHeight + 14})`}>
      <text x={0} y={12} fill="#b7c6c0" fontSize={11}>Легенда:</text>
      {legend.map(([label, color], index) => <g key={label} transform={`translate(${70 + index * 150} 0)`}>
        <rect width={18} height={14} rx={3} fill={color} /><text x={24} y={12} fill="#e6efea" fontSize={11}>{label}</text>
      </g>)}
      <g transform={`translate(${70 + legend.length * 150} 0)`}>
        <path d="M0,7 L30,7" stroke="#c4d3cd" strokeDasharray="6 4" markerEnd="url(#c4-arrow)" /><text x={38} y={12} fill="#e6efea" fontSize={11}>Зв'язок [технологія]</text>
      </g>
    </g>
  </>;

  const area = visibleArea(viewport, windowSize);
  const mapScale = Math.min(180 / width, 120 / height);
  const moveMap = (event: React.PointerEvent<SVGSVGElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    set(centreOn(viewport, { x: (event.clientX - rect.left) / mapScale, y: (event.clientY - rect.top) / mapScale }, windowSize));
  };
  const empty = !view.elements.length && !view.groups.length;
  return <div className={`c4-diagram ${full ? "full" : ""} ${editOn ? "editing" : ""} ${connecting ? "connecting" : ""}`} ref={frameRef}>
    <div className="ux-toolbar c4-tools">
      {tools}
      {edit && <button className={editOn ? "on" : ""} aria-pressed={editOn} onClick={() => edit.onToggle(!editOn)}
        title="Режим редагування: тягнути блоки, додавати блоки й зв'язки; зміни - у чернетку, зберігає «Зберегти»">{editOn ? "✓ Готово" : "✎ Редагувати"}</button>}
      {editOn && edit && <span className="c4-edit-tools" role="group" aria-label="Редагування діаграми">
        {edit.creatable.map((item) => <button key={item.kind} onClick={() => create(item.kind, item.shape)} title={`Додати: ${item.label} (посередині огляду; далі - форма праворуч)`}>＋ {item.label}</button>)}
        <button className={connecting ? "on" : ""} aria-pressed={connecting} onClick={() => { setConnecting(!connecting); setConnectFrom(null); }}
          title="Новий зв'язок: клік по блоку-джерелу, потім по блоку-цілі (Esc - скасувати)">⤳ Зв'язок</button>
        <button disabled={!saved || !Object.keys(saved).length} onClick={() => window.confirm("Розкласти подання автоматично (ручні позиції й розміри блоків зникнуть)?") && edit.onMove(key, null)}
          title="Автоматична розкладка: прибрати ручні позиції й розміри блоків цього подання">⊞ Авторозкладка</button>
        {multi.size > 0 && <span className="c4-multi" role="status">Вибрано: {multi.size}
          <button className="link" onClick={() => setMulti(new Set())} title="Зняти вибір (Esc)">✕</button></span>}
      </span>}
      <span className="ux-spacer" />
      <span className="muted" title="Елементів і зв'язків у цьому поданні">{view.elements.length} ел. · {view.relations.length} зв.</span>
      <button onClick={() => setDirection(direction === "TB" ? "LR" : "TB")} title="Напрямок розкладки">{direction === "TB" ? "↓ зверху вниз" : "→ зліва направо"}</button>
      <span className="c4-zoom" role="group" aria-label="Масштаб">
        <button onClick={() => zoomBy(1 / 1.2)} aria-label="Зменшити" title="Зменшити (−, Ctrl + коліщатко)">−</button>
        <button className="c4-zoom-value" onClick={() => set(zoomAt(viewport, 1 / viewport.scale, centre()))} title="100% (1)">{Math.round(viewport.scale * 100)}%</button>
        <button onClick={() => zoomBy(1.2)} aria-label="Збільшити" title="Збільшити (+, Ctrl + коліщатко)">＋</button>
      </span>
      <button onClick={() => set(fit(content, windowSize))} title="Уся діаграма у вікні (0)">Вмістити</button>
      <button onClick={() => set(fitWidth(content, windowSize))} title="Діаграма на всю ширину вікна">По ширині</button>
      <button className={minimap ? "on" : ""} aria-pressed={minimap} onClick={() => setMinimap(!minimap)} title="Мінікарта: де ви на діаграмі">Мінікарта</button>
      <button onClick={toggleFull} title="Повний екран (F, Esc - вийти)">{full ? "Вийти з повного екрана" : "⛶ Повний екран"}</button>
      <button onClick={download} title="Зберегти діаграму як SVG (для документації)">SVG</button>
    </div>
    <div ref={windowRef} className={`c4-window ${dragging ? "dragging" : ""}`} tabIndex={0} aria-label="Діаграма: тягніть фон, щоб пересунути; Ctrl + коліщатко - масштаб"
      onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={onPointerUp} onPointerCancel={onPointerUp} onKeyDown={onKey}
      onDoubleClick={(event) => { if (!(event.target as HTMLElement).closest(".c4-element, .c4-aside, .c4-minimap")) { const rect = windowRef.current!.getBoundingClientRect(); set(zoomAt(viewport, 1.5, { x: event.clientX - rect.left, y: event.clientY - rect.top })); } }}>
      {empty ? <p className="muted c4-empty">Для цього подання в моделі немає елементів.</p> :
      <svg className="c4-svg" width="100%" height="100%" fontFamily="Segoe UI, Arial, sans-serif">
        <g ref={contentRef} transform={`translate(${viewport.x} ${viewport.y}) scale(${viewport.scale})`}>{drawing}</g>
      </svg>}
      {!empty && minimap && <svg className="c4-minimap" width={width * mapScale} height={height * mapScale} viewBox={`0 0 ${width} ${height}`}
        onPointerDown={(event) => { event.currentTarget.setPointerCapture(event.pointerId); moveMap(event); }}
        onPointerMove={(event) => { if (event.buttons & 1) moveMap(event); }} aria-label="Мінікарта: клік або перетягування переносить огляд">
        <rect width={width} height={height} fill="#0b1714" />
        {view.groups.map((group) => { const box = placed.boxes.get(group.id); return box ? <rect key={group.id} x={box.x} y={box.y + headerHeight} width={box.width} height={box.height} fill="none" stroke="#9aa9a3" strokeWidth={4} /> : null; })}
        {view.elements.map((element) => { const box = placed.boxes.get(element.id); return box ? <rect key={element.id} x={box.x} y={box.y + headerHeight} width={box.width} height={box.height} fill={fillOf(element)} /> : null; })}
        <rect className="c4-minimap-frame" x={area.x} y={area.y} width={area.width} height={area.height} fill="#9ec9ff22" stroke="#9ec9ff" strokeWidth={Math.max(4, 2 / mapScale)} />
      </svg>}
      {aside && (asideOpen
        ? <><button className="c4-aside-toggle" onClick={() => setAsideOpen(false)} title="Згорнути панель властивостей (діаграма - на всю ширину)" aria-label="Згорнути панель властивостей">⟩</button>
          <div className="c4-aside" role="dialog" aria-label="Елемент діаграми">{aside}</div></>
        : <button className="c4-aside-tab" onClick={() => setAsideOpen(true)} title="Розгорнути панель властивостей вибраного елемента">◀ Властивості</button>)}
      {editOn ? <div className="c4-hint c4-hint-edit">{connecting
        ? (connectFrom ? `Зв'язок від «${connectFrom}»: клікніть блок-ціль · Esc - скасувати` : "Зв'язок: клікніть блок-джерело · Esc - скасувати")
        : dropTarget ? `Відпустіть - ${multi.size > 1 ? "блоки перейдуть" : "блок перейде"} у «${(view.groups.find((group) => group.id === dropTarget)?.name || view.elements.find((item) => item.id === dropTarget)?.name || dropTarget).replace(/ ⊞$/, "")}»`
        : dragging && candidates.size ? "Перенесення: блоки, куди можна покласти, обведено зеленим пунктиром · відпустіть над одним із них - блок стане його частиною; деінде - лише нова позиція"
        : "Редагування: тягніть блок (вузол - із вмістом); киньте на інший блок - стане його частиною · ручки - розмір · Shift+клік - кілька · Delete - видалити · клік по зв'язку - його форма · «Зберегти» - нова версія"}</div>
        : <div className="c4-hint muted">Тягніть фон, щоб пересунути · коліщатко - прокрутка · Ctrl + коліщатко - масштаб · подвійний клік - наблизити · 0 - вмістити · F - повний екран</div>}
    </div>
  </div>;
}

function depth(view: C4View, group: C4Group): number {
  let level = 0, current = group;
  while (current.parent) {
    const next = view.groups.find((item) => item.id === current.parent);
    if (!next) break;
    current = next; level += 1;
  }
  return level;
}
