import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { centreOn, fit, fitWidth, keepVisible, visibleArea, zoomAt, type Size, type View as Viewport } from "./diagramViewport";
import { layout, wrap, type Box, type C4Element, type C4Group, type C4View } from "./c4";

/** Colours of the C4 notation (c4model.com, C4-PlantUML): people dark blue, systems blue, containers light blue, external grey. */
const FILL = {
  person: "#08427b", personExternal: "#686868",
  system: "#1168bd", systemExternal: "#999999",
  container: "#438dd5", containerExternal: "#b3b3b3",
};

type Props = { view: C4View; selected?: string | null; onSelect?: (id: string, kind: string) => void; aside?: ReactNode };

function fillOf(element: C4Element): string {
  if (element.kind === "person") return element.external ? FILL.personExternal : FILL.person;
  if (element.kind === "system") return element.external ? FILL.systemExternal : FILL.system;
  return element.external ? FILL.containerExternal : FILL.container;
}

function ElementShape({ element, box, selected, onSelect }: { element: C4Element; box: Box; selected: boolean; onSelect?: Props["onSelect"] }) {
  const fill = fillOf(element);
  const text = element.external && element.kind === "container" ? "#0b1a14" : "#ffffff";
  const head = element.kind === "person" ? 34 : 0;
  const top = box.y + head;
  const name = wrap(element.name, 26, 2);
  const description = wrap(element.description, 34, element.kind === "person" ? 2 : 3);
  const cx = box.x + box.width / 2;
  return <g className={`c4-element ${selected ? "selected" : ""}`} role="button" tabIndex={0} aria-label={`${element.type}: ${element.name}`}
    onClick={() => onSelect?.(element.id, element.kind)} onKeyDown={(event) => { if (event.key === "Enter") onSelect?.(element.id, element.kind); }}>
    <title>{`${element.name}\n[${element.type}]\n${element.description}`}</title>
    {element.kind === "person" && <circle cx={cx} cy={box.y + head / 2 + 4} r={head / 2 + 4} fill={fill} stroke="#ffffff33" />}
    <rect x={box.x} y={top} width={box.width} height={box.height - head} rx={element.kind === "person" ? 28 : 6} fill={fill}
      stroke={selected ? "#f0c27a" : "#ffffff33"} strokeWidth={selected ? 3 : 1} />
    {name.map((line, index) => <text key={`n${index}`} x={cx} y={top + 24 + index * 17} textAnchor="middle" fill={text} fontWeight={700} fontSize={14}>{line}</text>)}
    <text x={cx} y={top + 26 + name.length * 17} textAnchor="middle" fill={text} fontSize={11} opacity={0.85}>[{wrap(element.type, 40, 1)[0]}]</text>
    {description.map((line, index) => <text key={`d${index}`} x={cx} y={top + 50 + name.length * 17 + index * 14} textAnchor="middle" fill={text} fontSize={11}>{line}</text>)}
  </g>;
}

function GroupShape({ group, box, selected, onSelect }: { group: C4Group; box: Box; selected: boolean; onSelect?: Props["onSelect"] }) {
  const node = group.kind === "node";
  return <g className="c4-group" onClick={(event) => { event.stopPropagation(); onSelect?.(group.id.replace(/^(node|boundary):/, ""), node ? "node" : "system"); }}>
    <rect x={box.x} y={box.y} width={box.width} height={box.height} rx={node ? 8 : 2} fill={node ? "#ffffff08" : "none"}
      stroke={selected ? "#f0c27a" : node ? "#9aa9a3" : "#c4d3cd"} strokeDasharray={node ? undefined : "8 5"} strokeWidth={selected ? 2.5 : 1.3} />
    <text x={box.x + 10} y={box.y + 18} fill="#e6efea" fontWeight={700} fontSize={13}>{group.name}</text>
    <text x={box.x + 10} y={box.y + 33} fill="#b7c6c0" fontSize={11}>[{group.type}]{group.lines.length ? `  ${group.lines.join(" · ")}` : ""}</text>
  </g>;
}

/** One C4 diagram of a contour: pan and zoom like a diagram editor, minimap, full screen, legend, SVG for the documentation. */
export function C4Diagram({ view, selected, onSelect, aside }: Props) {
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
  const placed = useMemo(() => layout(view, direction), [view, direction]);
  const headerHeight = 40;
  const legendHeight = 46;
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
  // a new view (level, system, contour, direction) opens whole
  useLayoutEffect(() => {
    const box = windowRef.current;
    setViewport(fit(content, box ? { width: box.clientWidth, height: box.clientHeight } : windowSize));
  }, [view.level, view.title, direction, content.width, content.height]); // eslint-disable-line react-hooks/exhaustive-deps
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
    if (actions[event.key] && !(event.target as HTMLElement).closest("input, textarea, select")) { event.preventDefault(); actions[event.key](); }
  };
  const toggleFull = () => {
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    else frameRef.current?.requestFullscreen().catch(() => {});
  };
  // drag the canvas anywhere; a press that did not move is a click (on an element - it opens its form)
  const onPointerDown = (event: React.PointerEvent) => {
    if (event.button !== 0 && event.button !== 1) return;
    if ((event.target as HTMLElement).closest(".c4-aside, .c4-minimap, button, input, select, textarea")) return;
    drag.current = { x: event.clientX, y: event.clientY, view: viewport, moved: false, pointer: event.pointerId };
  };
  const onPointerMove = (event: React.PointerEvent) => {
    const start = drag.current;
    if (!start) return;
    const dx = event.clientX - start.x, dy = event.clientY - start.y;
    if (!start.moved && Math.hypot(dx, dy) < 4) return;
    if (!start.moved) { start.moved = true; setDragging(true); windowRef.current?.setPointerCapture(start.pointer); }
    set({ ...start.view, x: start.view.x + dx, y: start.view.y + dy });
  };
  const onPointerUp = () => {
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
        return box ? <GroupShape key={group.id} group={group} box={box} selected={selected === group.id.replace(/^(node|boundary):/, "")} onSelect={onSelect} /> : null;
      })}
      {placed.edges.map(({ relation, points }, index) => {
        if (points.length < 2) return null;
        const path = points.map((point, position) => `${position ? "L" : "M"}${point.x.toFixed(1)},${point.y.toFixed(1)}`).join(" ");
        const middle = points[Math.floor(points.length / 2)];
        const label = wrap(relation.description, 28, 2);
        return <g key={index} className="c4-relation">
          <path d={path} fill="none" stroke="#c4d3cd" strokeWidth={1.4} strokeDasharray="6 4" markerEnd="url(#c4-arrow)" />
          {label.map((line, position) => <text key={position} x={middle.x} y={middle.y - 4 + position * 13} textAnchor="middle" fill="#e6efea" fontSize={11}
            paintOrder="stroke" stroke="#0b1714" strokeWidth={4}>{line}</text>)}
          {relation.technology && <text x={middle.x} y={middle.y - 4 + label.length * 13} textAnchor="middle" fill="#b7c6c0" fontSize={10}
            paintOrder="stroke" stroke="#0b1714" strokeWidth={4}>[{wrap(relation.technology, 34, 1)[0]}]</text>}
        </g>;
      })}
      {view.elements.map((element) => {
        const box = placed.boxes.get(element.id);
        return box ? <ElementShape key={element.id} element={element} box={box} selected={selected === element.id} onSelect={onSelect} /> : null;
      })}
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
  return <div className={`c4-diagram ${full ? "full" : ""}`} ref={frameRef}>
    <div className="ux-toolbar c4-tools">
      <span className="muted">{view.elements.length} елементів · {view.relations.length} зв'язків</span>
      <span className="ux-spacer" />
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
      {aside && <div className="c4-aside" role="dialog" aria-label="Елемент діаграми">{aside}</div>}
      <div className="c4-hint muted">Тягніть фон, щоб пересунути · коліщатко - прокрутка · Ctrl + коліщатко - масштаб · подвійний клік - наблизити · 0 - вмістити · F - повний екран</div>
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
